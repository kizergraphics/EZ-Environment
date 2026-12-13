// Offline build-time converter. Run on a trusted checkout of ProcThreeTree at
// e460832d74cbdedc6fceb0bc0d0bb25e31c115d1. Only the resulting data ships.
import { writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = resolve(process.argv[2]);
const load = (file) =>
  import(pathToFileURL(resolve(root, 'src', file + '.js')));
const { speciesCatalog } = await load('catalog');
const { rules } = await load('rules');
const { woodlandCrowns } = await load('plants/woodlands');
const { cover, shrubs } = await load('plants/catalog');
const { nature } = await load('nature/catalog');
const index = Object.keys(
  JSON.parse(
    await readFile(resolve(root, 'editor/library-stats.json'), 'utf8'),
  ),
);
const equivalent = new Map(
  [
    'Paper Birch',
    'Weeping Willow',
    'Sugar Maple',
    'Ginkgo',
    'Blue Spruce',
    'Coast Redwood',
  ].map((name) => [name, name]),
);
equivalent.set('Cedar of Lebanon', 'Lebanon Cedar');
for (const pair of [
  ['Common Box', 'boxwood'],
  ['Common Heather', 'heather-cushion'],
  ['Big Sagebrush', 'sagebrush'],
  ['Bracken', 'bracken'],
  ['Saguaro', 'saguaro-cactus'],
  ['White Clover', 'clover-groundcover'],
])
  equivalent.set(...pair);
const groups = new Set(
  'Quercus Pinus Acer Fraxinus Populus Betula Cedrus Picea Sequoia Salix Ginkgo'.split(
    ' ',
  ),
);
const rows = speciesCatalog.map((x) => {
  const { id, name, botanicalName: latin, kind, type } = x;
  assert.equal(index[id], name);
  const p = rules({ species: name }),
    native = equivalent.get(name);
  const c = woodlandCrowns[name],
    plant = cover[name] || shrubs[name] || nature[name] || {};
  const genus = latin.split(' ')[0];
  const status = native
    ? 'existing'
    : kind === 'tree' && (groups.has(genus) || type === 'Palm')
      ? 'variant'
      : 'candidate';
  const data =
    kind === 'tree'
      ? {
          branches: p.branches,
          forks: p.forks,
          radius: p.radius,
          lift: p.lift,
          bend: p.bend,
          start: p.start,
          droop: p.droop,
          flare: p.flare,
          irregular: p.irregularity,
          widths: c?.widths,
          stem: c?.stem,
          arch: c?.arch,
          barkType: p.barkType,
        }
      : {
          form: plant.form || plant.architecture || p.shape,
          bloom: plant.bloom,
          count: plant.count || plant.branches,
          size: plant.size,
          width: plant.width,
        };
  return {
    id,
    name,
    latin,
    kind,
    type,
    status,
    native,
    tags: [...x.traits, ...x.habitats, ...x.regions].join(' '),
    seed: p.seed,
    height: p.height,
    spread: p.spread,
    density: p.density,
    leafSize: p.leafSize,
    leaf: p.leaf,
    tips: p.tips,
    bark: p.bark,
    shape: p.shape,
    ...data,
  };
});
assert.equal(rows.length, 896);
assert.equal(new Set(rows.map((x) => x.id)).size, 896);
const encode = (row) =>
  JSON.stringify(row, (_, v) => (typeof v === 'number' ? +v.toFixed(5) : v));
await writeFile(
  'src/app/generators/botany.json',
  '[\n' + rows.map(encode).join(',\n') + '\n]\n',
);
console.log(
  'Compiled',
  rows.length,
  'records;',
  rows.filter((r) => r.native).length,
  'existing equivalents.',
);
