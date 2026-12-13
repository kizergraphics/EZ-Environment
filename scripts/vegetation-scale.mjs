import { preview } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  botany,
  plantRecipe,
  treeRecipe,
} from '../src/app/generators/botany.js';
import assert from 'node:assert/strict';
import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { readFile } from 'node:fs/promises';
const dir = 'artifacts/vegetation/';
await mkdir(dir, { recursive: true });
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 5351 },
});
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({
  viewport: { width: 1600, height: 900 },
  acceptDownloads: true,
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const row = (name) => botany.find((r) => r.name === name);
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__?.ready, null, {
    timeout: 120000,
  });
  const data = await page.evaluate(
    async ({ tree, plant }) => {
      const { studio: s, renderer } = window.__EZ_ENVIRONMENT__,
        g = s.garden;
      const frame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));
      const data = s.project();
      data.lastAuthoredMode = null;
      const points = Array.from({ length: 2000 }, (_, i) => ({
        id: i + 1,
        group: 1,
        x: ((i % 50) - 25) * 3,
        z: (Math.floor(i / 50) - 20) * 3,
        asset: 0,
        yaw: i % 6,
        scale: 0.95,
      }));
      const low = { ...tree, triangleTargets: [1800, 650, 250] };
      const scenes = [];
      for (const overrides of [false, true]) {
        const start = performance.now();
        const definitions = [
          { kind: 'plant', settings: plant },
          { kind: 'tree', settings: low },
        ];
        if (overrides)
          for (let i = 0; i < 20; i++)
            definitions.push({
              kind: 'tree',
              settings: {
                ...tree,
                triangleTargets: [3000 + 100 * i, 900 + i * 15, 300 + i * 4],
              },
            });
        const stand = Array.from({ length: 100 }, (_, i) => ({
          id: 2001 + i,
          group: 2001,
          x: ((i % 10) - 5) * 8,
          z: (Math.floor(i / 10) - 5) * 8,
          asset: overrides && i < 20 ? 2 + i : 1,
          yaw: i % 6,
          scale: 1,
        }));
        data.manual = { definitions, points: points.concat(stand) };
        await s.loadProject(data);
        const loadMs = Math.round(performance.now() - start);
        s.fit();
        s.persist();
        const stored = JSON.parse(
          localStorage.getItem('ez-environment-project-v2'),
        );
        if (stored.manual.points.length !== 2100)
          throw new Error('Dense scene storage failed');
        for (let i = 0; i < 25; i++) await frame();
        const times = [];
        for (let i = 0; i < 60; i++) {
          const t = performance.now();
          await frame();
          times.push(performance.now() - t);
        }
        const snapshot = () => ({
          ...renderer.info.memory,
          wind: s.environment.wind.materials.size,
        });
        const metrics = {
          overrides,
          loadMs,
          bytes: JSON.stringify(stored).length,
          draws: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          p95: times.sort((a, b) => a - b)[56],
          before: snapshot(),
        };
        const before = JSON.stringify(g.state);
        for (let i = 0; i < 5; i++) {
          const modified = structuredClone(g.state);
          modified.definitions[1].settings.triangleTargets = [2000, 700, 275];
          await g.apply(modified, 2100, true);
          await frame();
          await s.undo();
          await frame();
        }
        metrics.after = snapshot();
        if (JSON.stringify(g.state) !== before)
          throw new Error('History drift');
        await s.loadProject(stored);
        if (JSON.stringify(g.state) !== before)
          throw new Error('Round trip drift');
        scenes.push(metrics);
      }
      return scenes;
    },
    {
      tree: treeRecipe(row('Italian Stone Pine')),
      plant: plantRecipe(row('Common Poppy')),
    },
  );
  const start = Date.now();
  await page
    .locator('summary')
    .filter({ hasText: /^Output$/ })
    .click();
  await page
    .getByLabel('Texture resolution', { exact: true })
    .selectOption('512');
  const download = page.waitForEvent('download', { timeout: 240000 });
  await page
    .getByRole('button', { name: 'Export environment pack', exact: true })
    .click();
  const file = await download;
  const exportMs = Date.now() - start;
  const files = unzipSync(await readFile(await file.path()));
  const json = (key) => JSON.parse(new TextDecoder().decode(files[key]));
  const manifest = json('manifest.json');
  const instances = manifest.chunks
    .flatMap((c) => json(c.file).layers.flatMap((l) => l.instances))
    .filter((i) => i.asset.startsWith('manual-'));
  assert.equal(instances.length, 2100);
  assert.equal(new Set(instances.map((p) => p.placementId)).size, 2100);
  assert.equal(new Set(instances.map((p) => p.asset)).size, 22);
  assert.deepEqual(errors, []);
  await writeFile(
    dir + 'scale.json',
    JSON.stringify({ data, exportMs, instances: instances.length }, null, 2),
  );
  console.log(data, exportMs);
} finally {
  await browser.close();
  await server.close();
}
