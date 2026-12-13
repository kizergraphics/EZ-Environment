import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TreeOptions } from 'ez-environment';
import {
  botany,
  treeRecipe,
  plantRecipe,
  withLibraryTextures,
} from '../src/app/generators/botany.js';
import { createPlantDefinition } from '../src/app/generators/plants.js';
import {
  botanicalIDs,
  botanicalPaths,
  bladeSurfaces,
  barkSurfaces,
  petalSurfaces,
  crownSurfaces,
  pollenSurface,
} from '../src/app/generators/botanical-surfaces.js';
import { validateTreeProject } from '../src/app/studio/project-validation.js';

test('all expanded recipes use compatible botanical maps and each surface has a use', () => {
  const used = new Set();
  for (const row of botany.filter((r) => !r.native)) {
    const tree = row.kind === 'tree';
    const d = tree ? treeRecipe(row) : plantRecipe(row);
    assert.equal(withLibraryTextures(tree ? 'tree' : 'plant', d), d);
    const bark = tree ? d.bark.type : d.barkType;
    assert.ok(Object.hasOwn(barkSurfaces, bark), row.name);
    used.add(bark);
    if (tree) {
      assert.ok(Object.hasOwn(crownSurfaces, d.leaves.type), row.name);
      used.add(d.leaves.type);
    } else {
      assert.ok(
        bladeSurfaces[d.leafTexture][1].includes(d.leafDesign),
        row.name,
      );
      used.add(d.leafTexture);
      if (d.flowering) {
        assert.ok(Object.hasOwn(petalSurfaces, d.petalTexture));
        used.add(d.petalTexture).add(pollenSurface);
      }
    }
  }
  assert.deepEqual(used, botanicalIDs);
});

test('every set has four local maps, with alpha on crown cards', () => {
  for (const id of botanicalIDs) {
    const paths = botanicalPaths(id);
    assert.equal(new Set(paths).size, 4);
    for (const path of paths) {
      const bytes = readFileSync(
        new URL('../src/app/public' + path, import.meta.url),
      );
      if (path.endsWith('.png')) {
        assert.equal(bytes.toString('ascii', 1, 4), 'PNG');
        assert.equal(bytes.readUInt32BE(16), 512);
        assert.equal(bytes.readUInt32BE(20), 512);
        if (path === paths[0]) assert.equal(bytes[25], 6, path);
      } else assert.equal(bytes.readUInt16BE(), 0xffd8, path);
    }
  }
});

test('explicit upgrade keeps custom geometry, budgets and colors and leaves unrelated settings alone', () => {
  const old = {
    species: 'Red Mangrove',
    seed: 19,
    triangleTargets: [8200, 2100, 460],
    bark: { type: 'Bark001', tint: 123 },
    leaves: { type: 'oak', tint: 234 },
  };
  const upgraded = withLibraryTextures('tree', old);
  assert.deepEqual(upgraded, {
    ...old,
    bark: { ...old.bark, type: 'bio-mangrove' },
    leaves: { ...old.leaves, type: 'bio-wax' },
  });
  assert.equal(old.leaves.type, 'oak');
  const poppy = {
    species: 'Common Poppy',
    leafDesign: 'trifoliate',
    seed: 11,
    flowerColor: '#345623',
  };
  const next = withLibraryTextures('plant', poppy);
  assert.equal(next.petalTexture, 'bio-poppy');
  assert.ok(bladeSurfaces[next.leafTexture][1].includes(poppy.leafDesign));
  for (const [key, value] of Object.entries(poppy))
    assert.equal(next[key], value);
  const custom = { species: 'Custom tree' };
  assert.equal(withLibraryTextures('tree', custom), custom);
});

test('import does not accept unregistered paths or serialized occlusion maps', () => {
  assert.throws(() => botanicalPaths('../unknown'));
  assert.throws(
    () => createPlantDefinition('flower', { petalTexture: '../unknown' }),
    /petal texture/,
  );
  const result = validateTreeProject(
    { leaves: { aoMap: '../unknown' } },
    new TreeOptions(),
  );
  assert.ok(!Object.hasOwn(result.leaves, 'aoMap'));
});
