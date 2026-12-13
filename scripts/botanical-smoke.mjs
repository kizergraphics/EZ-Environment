import { createServer } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import {
  botany,
  plantRecipe,
  treeRecipe,
} from '../src/app/generators/botany.js';
import {
  botanicalIDs,
  pollenSurface,
} from '../src/app/generators/botanical-surfaces.js';

const dir = 'artifacts/botanical/';
await mkdir(dir, { recursive: true });
const samples = [],
  seen = new Set(),
  inventory = [];
for (const row of botany.filter((r) => !r.native)) {
  const tree = row.kind === 'tree';
  const d = tree ? treeRecipe(row) : plantRecipe(row);
  const ids = tree
    ? [d.bark.type, d.leaves.type]
    : [
        d.barkType,
        d.leafTexture,
        ...(d.flowering ? [d.petalTexture, pollenSurface] : []),
      ];
  inventory.push({ name: row.name, latin: row.latin, kind: row.kind, ids });
  if (ids.every((id) => seen.has(id))) continue;
  ids.forEach((id) => seen.add(id));
  samples.push({ kind: tree ? 'tree' : 'plant', settings: d });
}
await writeFile(dir + 'inventory.json', JSON.stringify(inventory, null, 2));
const server = await createServer({
  configFile: './vite.app.config.js',
  server: { host: '127.0.0.1', port: 5346 },
});
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1580, height: 940 },
  });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__?.ready);
  const results = await page.evaluate(async (definitions) => {
    const s = window.__EZ_ENVIRONMENT__.studio;
    const { prepareAssets } = await import('/studio/manual-assets.js');
    const counts = {},
      used = {};
    for (const definition of definitions) {
      const name = definition.settings.species;
      const tx = await prepareAssets(
        s,
        { definitions: [definition], points: [{ id: 1, asset: 0 }] },
        [],
      );
      try {
        const asset = tx.assets[0];
        counts[name] = asset.counts;
        for (const lod of asset.lods)
          lod.traverse((mesh) => {
            if (!mesh.isMesh || !mesh.geometry.attributes.position.count)
              return;
            const m = mesh.material;
            for (const key of ['map', 'normalMap', 'roughnessMap', 'aoMap']) {
              const t = m[key];
              if (
                t?.image?.width !== 512 ||
                t.image.height !== 512 ||
                t.colorSpace !== (key === 'map' ? 'srgb' : '') ||
                !mesh.geometry.attributes[t.channel ? 'uv' + t.channel : 'uv']
              )
                throw new Error(
                  [name, m.name, key, t?.name, t?.image?.width].join(' '),
                );
              const id = t.image.src
                .split('/')
                .pop()
                .replace(/(-(normal|roughness|ao))?\.(png|jpg)$/, '');
              (used[id] ??= {})[key] = name;
            }
          });
      } finally {
        tx.cancel();
      }
    }
    return { counts, used };
  }, samples);
  await writeFile(dir + 'coverage.json', JSON.stringify(results, null, 2));
  console.log(
    samples.length,
    'species',
    Object.keys(results.used).length,
    'material sets',
  );
  if (process.argv[2]) {
    const old = JSON.parse(await readFile(process.argv[2], 'utf8'));
    await page.evaluate(
      (data) => window.__EZ_ENVIRONMENT__.studio.loadProject(data),
      old,
    );
    const state = () =>
      page.evaluate(() => {
        const s = window.__EZ_ENVIRONMENT__.studio;
        return {
          manual: s.project().manual,
          counts: s.garden.assets.map((a) => a.counts),
        };
      });
    const initial = await state();
    assert.ok(!JSON.stringify(initial.manual).includes('bio-'));
    await page
      .locator('#studio-panel summary')
      .filter({ hasText: /^Library textures$/ })
      .click();
    await page
      .getByRole('button', { name: 'Apply to all placements', exact: true })
      .click();
    await page.waitForFunction(() => {
      const g = window.__EZ_ENVIRONMENT__.studio.garden;
      return !g.busy && JSON.stringify(g.state).includes('bio-');
    });
    const applied = await state();
    assert.deepEqual(applied.manual.points, initial.manual.points);
    assert.deepEqual(applied.counts, initial.counts);
    for (const { kind, settings } of applied.manual.definitions)
      assert.match(
        kind === 'tree' ? settings.leaves.type : settings.leafTexture,
        /^bio-/,
      );
    await page.evaluate(() => window.__EZ_ENVIRONMENT__.studio.undo());
    assert.deepEqual(await state(), initial);
    for (const mode of ['tree', 'plant']) {
      if (!inventory.some((row) => row.name === old[mode]?.species)) continue;
      await page.evaluate(
        (mode) => window.__EZ_ENVIRONMENT__.studio.setMode(mode),
        mode,
      );
      const panel = page.locator(
        mode === 'tree' ? '#ui-container' : '#studio-panel',
      );
      const apply = panel.getByRole('button', {
        name: 'Apply library textures',
        exact: true,
      });
      await apply.click({ timeout: 15000 });
      await page.waitForFunction(
        (mode) => {
          const d = window.__EZ_ENVIRONMENT__.studio.project()[mode];
          return (mode === 'tree' ? d.leaves.type : d.leafTexture).startsWith(
            'bio-',
          );
        },
        mode,
        { timeout: 15000 },
      );
      assert.deepEqual(await state(), initial);
      console.log('Updated ' + mode + ' editor material independently');
    }
    console.log(
      'Restored legacy project, upgraded and undid',
      initial.manual.points.length,
      'placements',
    );
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(new Set(Object.keys(results.used)), botanicalIDs);
  for (const slots of Object.values(results.used))
    assert.equal(Object.keys(slots).length, 4);
} finally {
  await browser.close();
  await server.close();
}
