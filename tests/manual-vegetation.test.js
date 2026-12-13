import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Tree, TreeOptions } from 'ez-environment';
import {
  botany,
  plantRecipe,
  treeRecipe,
} from '../src/app/generators/botany.js';
import {
  place,
  emptyGarden,
  definition,
  revise,
  validateGarden,
  scatter,
} from '../src/app/studio/placement-data.js';
import { createTreeLODAsset } from '../src/app/generators/tree-lods.js';
import {
  triangleCount,
  triangleSimplifierReady,
} from '../src/app/generators/triangle-targets.js';
import { growTree, treeHeight } from '../src/app/generators/tree-height.js';
import { disposeObject } from '../src/app/environment/assets.js';
import { MEADOW_ASSET_PRESETS } from '../src/app/generators/catalog.js';
import { PLANT_ARCHETYPES } from '../src/app/generators/plants.js';
import { hash } from '../src/app/environment/random.js';
import { exportManual } from '../src/app/studio/manual-assets.js';

const row = (name) => botany.find((r) => r.name === name);
const tree = definition('tree', treeRecipe(row('Red Mangrove')));
const plant = definition('plant', plantRecipe(row('Common Poppy')));
const stroke = Array.from({ length: 10 }, (_, i) => ({
  x: i,
  z: 3 - i,
  scale: 1 + i * 0.01,
  yaw: i * 0.2,
}));
const low = [4000, 1200, 300],
  high = [12000, 4000, 800];

test('library and native matches do not expand the automatic Meadow mix', () => {
  assert.equal(botany.length, 896);
  assert.equal(new Set(botany.map((r) => r.id)).size, 896);
  assert.equal(botany.filter((r) => r.kind === 'tree').length, 500);
  assert.equal(botany.filter((r) => r.native).length, 13);
  assert.equal(
    MEADOW_ASSET_PRESETS.filter((p) =>
      PLANT_ARCHETYPES.includes(p.definition.archetype),
    ).length,
    10,
  );
  for (const r of botany) {
    if (r.kind === 'tree')
      assert.doesNotThrow(() => definition('tree', treeRecipe(r)), r.name);
    else
      assert.deepEqual(
        definition('plant', plantRecipe(r)).settings,
        plantRecipe(r),
        r.name,
      );
  }
});
test('stable point IDs and definition sharing survive mixed overrides, removal and JSON', () => {
  const one = place(emptyGarden(), tree, stroke).next;
  const two = place(
    one,
    tree,
    stroke.map((p) => ({ ...p, z: p.z + 50 })),
  ).next;
  const group = revise(two, 3, true, low),
    override = revise(group, 4, false, high);
  const restored = validateGarden(JSON.parse(JSON.stringify(override)));
  assert.deepEqual(restored, override);
  assert.equal(two.definitions.length, 1);
  assert.equal(group.definitions.length, 2);
  assert.equal(restored.definitions.length, 3);
  for (const [i, p] of restored.points.entries()) {
    assert.deepEqual({ ...p, asset: 0 }, two.points[i]);
    const settings = restored.definitions[p.asset].settings;
    assert.equal(settings.seed, tree.settings.seed);
    assert.deepEqual(
      settings.triangleTargets,
      p.id === 4 ? high : p.group === 1 ? low : undefined,
    );
  }
  assert.deepEqual(revise(restored, 8, true, undefined), two);
  const removed = revise(restored, 8, true, null, true);
  assert.equal(removed.definitions.length, 1);
  assert.equal(removed.points.length, 10);
  assert.equal(removed.points[0].id, 11);
  assert.throws(() => revise(restored, 2, true, [30, null, 50]), /earlier/);
});
test('legacy scenes, invalid records and unsupported overrides', () => {
  assert.deepEqual(validateGarden(), emptyGarden());
  const garden = place(emptyGarden(), plant, stroke).next;
  assert.throws(() => revise(garden, 1, true, low), /tree/);
  for (const bad of [
    { id: 2 },
    { group: -1 },
    { scale: 0 },
    { yaw: NaN },
    { z: Infinity },
    { asset: 7 },
  ]) {
    const data = structuredClone(garden);
    Object.assign(data.points[0], bad);
    assert.throws(() => validateGarden(data));
  }
  assert.throws(() =>
    definition('tree', { ...tree.settings, crown: { roots: 100 } }),
  );
  assert.throws(() =>
    definition('tree', { ...tree.settings, crown: { fronds: 1.5 } }),
  );
});
test('brush checks spacing against previous samples, exports every point once with seed-independent XZ', () => {
  const center = { x: 4, z: 7 };
  const a = scatter(center, 8, 1, [center]),
    b = scatter({ x: 8, z: 9 }, 8, 1, [center, ...a]);
  const all = [center, ...a, ...b];
  for (const [i, p] of all.entries())
    for (const q of all.slice(i + 1))
      assert(Math.hypot(p.x - q.x, p.z - q.z) >= 1);
  const state = place(emptyGarden(), plant, all).next;
  function run(seed) {
    const registry = new Map(),
      chunks = new Map();
    exportManual(
      state,
      [{ definition: plant.settings }],
      {
        seed,
        composition: 'biome',
        radius: 100,
        chunkSize: 16,
        terrain: { amplitude: 2, scale: 42 },
      },
      registry,
      chunks,
      hash,
    );
    assert.equal(registry.size, 1);
    return [...chunks.values()]
      .flatMap((c) => c.layers.flowers.records)
      .sort((a, b) => a.placementId - b.placementId);
  }
  const records = run(12),
    other = run(18);
  assert.equal(records.length, all.length);
  assert(records.some((r, i) => r.position[1] !== other[i].position[1]));
  for (const [i, r] of records.entries()) {
    assert.deepEqual({ ...r, position: null }, { ...other[i], position: null });
    assert.equal(r.position[0], all[i].x);
    assert.equal(r.position[2], all[i].z);
  }
});
test('prop roots and fronds grow on the same skeleton, accept mixed ceilings and retain height', async () => {
  await triangleSimplifierReady;
  for (const name of ['Red Mangrove', 'Coconut Palm', 'Italian Stone Pine']) {
    const d = treeRecipe(row(name)),
      t = new Tree();
    t.options.copy(d);
    t.targetHeight = d.targetHeight;
    growTree(t, d.targetHeight);
    if (name === 'Red Mangrove')
      assert(
        t.skeleton.branches
          .slice(-17)
          .every((b) => b.sections.at(-1).origin.y === 0),
      );
    if (name === 'Coconut Palm')
      assert(t.skeleton.leaves.some((l) => l.aspect < 0.5));
    t.triangleTargets = [4000, null, 400];
    const asset = createTreeLODAsset(t);
    const counts = asset.lods.map(triangleCount);
    assert(
      counts[0] <= 4000 &&
        counts[1] <= counts[0] &&
        counts[2] <= Math.min(400, counts[1]),
    );
    assert(
      Math.abs(
        treeHeight(...asset.lods[0].children.map((m) => m.geometry)) -
          d.targetHeight,
      ) < 0.001,
    );
    t.triangleTargets = [null, null, 1];
    assert.throws(() => createTreeLODAsset(t), /LOD 2 needs at least/);
    asset.dispose();
    disposeObject(t);
  }
  assert.equal(new TreeOptions().crown.enabled, false);
});
