import { Tree, TreeOptions } from 'ez-environment';
import assert from 'node:assert/strict';
import {
  botany,
  treeRecipe,
  plantRecipe,
} from '../src/app/generators/botany.js';
import { validateTreeProject } from '../src/app/studio/project-validation.js';
import { generatePlant } from '../src/app/generators/plants.js';
import { growTree } from '../src/app/generators/tree-height.js';
import { createTreeLODAsset } from '../src/app/generators/tree-lods.js';
import {
  triangleCount,
  triangleSimplifierReady,
} from '../src/app/generators/triangle-targets.js';
import { disposeObject } from '../src/app/environment/assets.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { MeshBasicMaterial } from 'three';
import {
  emptyGarden,
  place,
  validateGarden,
  definition,
} from '../src/app/studio/placement-data.js';
await triangleSimplifierReady;
// Structural export for all entries. The browser pilot checks textured GLBs.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const exporter = new GLTFExporter(),
  neutral = new MeshBasicMaterial();
async function verifyLOD(lod, expected) {
  const clone = lod.clone(true);
  clone.traverse((o) => {
    if (o.isMesh) o.material = neutral;
  });
  const glb = Buffer.from(await exporter.parseAsync(clone, { binary: true }));
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  const count = doc.nodes
    .filter((o) => o.mesh !== undefined)
    .reduce(
      (sum, o) =>
        sum +
        doc.meshes[o.mesh].primitives.reduce(
          (s, p) =>
            s + doc.accessors[p.indices ?? p.attributes.POSITION].count / 3,
          0,
        ),
      0,
    );
  assert.equal(count, expected);
}
const results = [],
  errors = [];
for (const row of botany) {
  let asset, t;
  try {
    const tree = row.kind === 'tree';
    const source = definition(
      tree ? 'tree' : 'plant',
      tree ? treeRecipe(row) : plantRecipe(row),
    );
    const state = place(emptyGarden(), source, [{ x: 0, z: 0 }]).next;
    const restored = validateGarden(JSON.parse(JSON.stringify(state)));
    assert.deepEqual(restored, state);
    const def = restored.definitions[0].settings;
    if (tree) {
      const options = validateTreeProject(def, new TreeOptions());
      t = new Tree();
      t.options.copy(options);
      t.targetHeight = def.targetHeight;
      growTree(t, def.targetHeight);
      asset = createTreeLODAsset(t);
    } else asset = generatePlant(def);
    const counts = asset.lods.map(triangleCount);
    assert(
      counts.every((n, i) => n > 0 && (!i || n <= counts[i - 1])),
      counts.join('/'),
    );
    for (const lod of asset.lods)
      lod.traverse((o) => {
        if (o.geometry)
          for (const a of Object.values(o.geometry.attributes))
            assert(a.array.every(Number.isFinite));
      });
    if (!process.env.EZ_SKIP_BINARY)
      for (const [i, lod] of asset.lods.entries())
        await verifyLOD(lod, counts[i]);
    results.push({ id: row.id, name: row.name, status: row.status, counts });
  } catch (e) {
    errors.push([row.name, e.message.slice(0, 200)]);
    if (errors.length === 10) break;
  } finally {
    asset?.dispose();
    if (t) disposeObject(t);
  }
}
await mkdir('artifacts/vegetation', { recursive: true });
await writeFile(
  'artifacts/vegetation/catalog-check.json',
  JSON.stringify({ results, errors }),
);
console.log(
  'Validated',
  results.length,
  'of',
  botany.length,
  'entries',
  errors.slice(0, 12),
);
assert.equal(errors.length, 0);
