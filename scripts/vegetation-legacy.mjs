import { build } from 'vite';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as current from 'ez-environment';
import { disposeObject } from '../src/app/environment/assets.js';

// Extract the baseline src/lib from git into artifacts/vegetation/legacy first.
const dir = 'artifacts/vegetation/';
await build({
  configFile: false,
  logLevel: 'error',
  build: {
    lib: {
      entry: dir + 'legacy/src/lib/index.js',
      formats: ['es'],
      fileName: () => 'previous.mjs',
    },
    rollupOptions: { external: ['three'] },
    outDir: dir + 'legacy-build',
    emptyOutDir: false,
  },
});
const previous =
  await import('../artifacts/vegetation/legacy-build/previous.mjs');
function fingerprint(api, name) {
  const tree = new api.Tree();
  tree.options.copy(structuredClone(api.TreePreset[name]));
  tree.generate();
  const digest = createHash('sha256'),
    triangles = [];
  for (const { detail } of api.Tree.defaultLODLevels) {
    const { branches, leaves } = tree.createGeometry(detail);
    triangles.push((branches.index.count + leaves.index.count) / 3);
    for (const mesh of [branches, leaves]) {
      for (const a of [mesh.index, ...Object.values(mesh.attributes)])
        digest.update(a.array);
      mesh.dispose();
    }
  }
  disposeObject(tree);
  return { hash: digest.digest('hex'), triangles };
}
const result = {};
for (const name of Object.keys(previous.TreePreset)) {
  const baseline = fingerprint(previous, name);
  assert.deepEqual(fingerprint(current, name), baseline, name);
  result[name] = baseline;
}
await writeFile(dir + 'legacy.json', JSON.stringify(result, null, 2));
console.log(
  'Identical mesh buffers across all three LODs for',
  Object.keys(result).length,
  'original presets.',
);
