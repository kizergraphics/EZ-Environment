import { preview } from 'vite';
import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { writeFile, mkdir, readFile } from 'node:fs/promises';
import { unzipSync } from 'three/addons/libs/fflate.module.js';

const drag = !!process.env.EZ_DRAG;
import { assertBotanicalGLB } from './assert-botanical-glb.mjs';
const dir = process.env.EZ_BOTANICAL
  ? 'artifacts/botanical/'
  : drag
    ? 'artifacts/vegetation/drag/'
    : process.env.EZ_SMALL_PACK
      ? 'artifacts/vegetation/unity/'
      : 'artifacts/vegetation/';
await mkdir(dir, { recursive: true });
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 5326 },
});
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({
  viewport: { width: 1600, height: 900 },
  acceptDownloads: true,
});
const errors = [];
page.on('pageerror', (e) => {
  errors.push(e.message);
  console.error(e.message);
});
page.on('console', (msg) => {
  if (msg.type() === 'error') console.log(msg.text().slice(0, 300));
});
const read = () =>
  page.evaluate(() => {
    const s = window.__EZ_ENVIRONMENT__.studio;
    return {
      mode: s.mode,
      status: s.statusNode.textContent,
      selected: s.garden.selected,
      points: s.garden.state.points.length,
      assets: s.garden.assets.map((a) => [a.definition.species, a.counts]),
      busy: !!s.garden.busy,
      tree: s.tree.options.species,
    };
  });
const idle = () =>
  page.waitForFunction(
    () => {
      const s = window.__EZ_ENVIRONMENT__.studio;
      return !s.garden.busy && !s.environment.loading && !s.pending;
    },
    null,
    { timeout: 40000 },
  );
const button = (label) =>
  page
    .getByRole('button', { name: label, exact: true })
    .click({ timeout: 8000 });
const mode = (mode) =>
  page.evaluate((v) => window.__EZ_ENVIRONMENT__.studio.setMode(v), mode);
const state = () =>
  page.evaluate(() => window.__EZ_ENVIRONMENT__.studio.project().manual);
const select = async (label, name) =>
  page
    .locator('select[aria-label="' + label + '"]')
    .selectOption({ label: name }, { timeout: 8000 });
const shot = (label) =>
  page.screenshot({ path: dir + label + '.jpg', quality: 85 });
const edit = async (budgets) => {
  for (const [i, v] of budgets.entries())
    await page
      .locator('.manual-budgets input')
      .nth(i)
      .fill(v === null ? '' : String(v), { timeout: 5000 });
  await button('Generate LODs');
  await idle();
};
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__?.ready, null, {
    timeout: 90000,
  });
  await mode('tree');
  await page.locator('[aria-label="Search tree library"]').fill('Rhizophora');
  await select('Tree library', 'Red Mangrove');
  await page.waitForTimeout(1100);
  await idle();
  console.log(await read());
  await shot('tree');
  assert.equal((await read()).tree, 'Red Mangrove');
  await button('Place in environment');
  await idle();
  await page.evaluate(() =>
    window.__EZ_ENVIRONMENT__.studio.cameraPreset('top'),
  );
  await page.waitForTimeout(500);
  await shot('placement');
  await page.mouse.click(690, 400);
  await idle();
  console.log(await read());
  assert.equal((await read()).points, 1);
  await button('Scatter');
  await page.mouse.click(540, 470);
  await idle();
  const group = await state();
  assert.equal(group.points.length, 11);
  await page.mouse.click(905, 430);
  await idle();
  const both = await state();
  assert.equal(both.points.length, 21);
  await page.evaluate(async () => {
    const s = window.__EZ_ENVIRONMENT__.studio;
    await s.undo();
    await s.redo();
  });
  assert.deepEqual(await state(), both);
  await button('Select');
  async function pick(id) {
    const point = await page.evaluate((id) => {
      const s = window.__EZ_ENVIRONMENT__.studio;
      const p = s.garden.state.points.find((p) => p.id === id),
        mesh = s.garden.view.root.children.find((m) =>
          m.userData.ids.includes(id),
        ),
        matrix = mesh.matrix.clone();
      mesh.getMatrixAt(mesh.userData.ids.indexOf(id), matrix);
      const center = s.garden.assets[p.asset].box
        .getCenter(s.camera.position.clone())
        .applyMatrix4(matrix)
        .project(s.camera);
      const rect = s.renderer.domElement.getBoundingClientRect();
      return [
        rect.left + (rect.width * (center.x + 1)) / 2,
        rect.top + (rect.height * (1 - center.y)) / 2,
      ];
    }, id);
    await page.mouse.click(...point);
  }
  for (let i = 2; i <= 11; i++) {
    await pick(i);
    if ((await read()).selected >= 2) break;
  }
  const id = (await read()).selected;
  assert(id >= 2 && id <= 11);
  await select('Edit scope', 'Entire stroke (10)');
  const low = [4000, 1200, 300],
    high = [12000, 4000, 800];
  await edit(low);
  console.log(await read());
  const result = await state();
  const targets = (data, p) =>
    data.definitions[p.asset].settings.triangleTargets;
  for (const p of result.points)
    assert.deepEqual(targets(result, p), p.group === 2 ? low : undefined);
  await select('Edit scope', 'This item');
  await edit(high);
  const edited = await state();
  for (const p of edited.points)
    assert.deepEqual(
      targets(edited, p),
      p.id === id ? high : p.group === 2 ? low : undefined,
    );
  await select('Edit scope', 'Entire stroke (10)');
  assert.match(
    await page.locator('.manual-caption.manual-danger').textContent(),
    /Mixed/,
  );
  await edit([null, 800, 1]);
  assert.deepEqual(await state(), edited);
  assert.match((await read()).status, /LOD 2 needs/);
  await edit([null, 1100, 400]);
  await page.evaluate(() => window.__EZ_ENVIRONMENT__.studio.undo());
  assert.deepEqual(await state(), edited);
  await page.locator('.manual-budgets').scrollIntoViewIfNeeded();
  await shot('budgets');
  await page.evaluate(async () => {
    const s = window.__EZ_ENVIRONMENT__.studio;
    await s.envChange({ seed: 7412 });
    const point = s.garden.state.points.find((p) => p.id === s.garden.selected);
    for (const [level, height] of [20, 72, 175].entries()) {
      s.camera.position.set(point.x, height, point.z + 0.01);
      s.garden.update();
      const batch = s.garden.view.batches.find((b) => b.ids.includes(point.id));
      if (batch?.level !== level)
        throw new Error('Selection lost while switching LOD ' + level);
    }
  });
  assert.deepEqual(await state(), edited);
  await mode('plant');
  await select('Plant library', 'Common Poppy');
  await idle();
  await shot('poppy');
  await button('Place in environment');
  await idle();
  await button('Scatter');
  if (drag) {
    await page.mouse.move(580, 570);
    await page.mouse.down();
    await page.mouse.move(790, 535, { steps: 16 });
    await page.mouse.up();
  } else await page.mouse.click(690, 570);
  await idle();
  console.log(await read());
  const complete = await state();
  assert(complete.points.length > 21);
  if (drag) {
    assert(complete.points.length > 31);
    assert.equal(
      new Set(complete.points.slice(21).map((p) => p.group)).size,
      1,
    );
    await page.evaluate(() => window.__EZ_ENVIRONMENT__.studio.undo());
    assert.deepEqual(await state(), edited);
    await page.evaluate(() => window.__EZ_ENVIRONMENT__.studio.redo());
    assert.deepEqual(await state(), complete);
  }
  const check = await page.evaluate(async () => {
    const s = window.__EZ_ENVIRONMENT__.studio,
      data = JSON.parse(JSON.stringify(s.project()));
    const saved = JSON.parse(localStorage.getItem('ez-environment-project-v2'));
    const bad = structuredClone(data);
    bad.manual.points[1].id = bad.manual.points[0].id;
    try {
      await s.loadProject(bad);
      throw new Error('Invalid data accepted');
    } catch (e) {
      if (!e.message.includes('duplicate')) throw e;
    }
    if (JSON.stringify(s.garden.state) !== JSON.stringify(data.manual))
      throw new Error('Invalid load affected scene');
    await s.loadProject({ ...data, manual: undefined });
    if (s.garden.state.points.length)
      throw new Error('Legacy restore retained manual vegetation');
    await s.loadProject(saved);
    return {
      project: s.project(),
      counts: s.garden.assets.map((a) => a.counts),
    };
  });
  assert.deepEqual(await state(), complete);
  if (process.env.EZ_SMALL_PACK) {
    await page.evaluate(() => {
      const s = window.__EZ_ENVIRONMENT__.studio;
      const layers = structuredClone(s.environment.options.layers);
      for (const layer of Object.values(layers)) layer.enabled = false;
      return s.envChange({ layers });
    });
  }
  await writeFile(dir + 'pilot.json', JSON.stringify(check.project));
  console.log('restored', await read());
  await page
    .locator('summary')
    .filter({ hasText: /^Output$/ })
    .click();
  await select('Texture resolution', '512 px · compact');
  const start = Date.now();
  const downloaded = page.waitForEvent('download', { timeout: 180000 });
  await button('Export environment pack');
  await page.waitForFunction(
    () => !window.__EZ_ENVIRONMENT__.studio.exportController,
    null,
    { timeout: 180000 },
  );
  console.log('export', await read());
  const download = await downloaded;
  await download.saveAs(dir + 'pilot.zip');
  const elapsed = Date.now() - start;
  const files = unzipSync(await readFile(dir + 'pilot.zip'));
  const json = (file) => JSON.parse(new TextDecoder().decode(files[file]));
  const manifest = json('manifest.json');
  const placements = manifest.chunks
    .flatMap((c) => json(c.file).layers.flatMap((l) => l.instances))
    .filter((p) => p.asset.startsWith('manual-'));
  assert.equal(placements.length, complete.points.length);
  const assets = manifest.assets.filter((a) => a.id.startsWith('manual-'));
  assert.equal(assets.length, complete.definitions.length);
  for (const p of complete.points) {
    const matches = placements.filter(
      (i) =>
        Math.abs(i.position[0] - p.x) < 0.0001 &&
        Math.abs(i.position[2] - p.z) < 0.0001,
    );
    assert.equal(matches.length, 1);
    const i = matches[0];
    assert(
      Math.abs(i.scale[0] - p.scale) < 0.0001 &&
        Math.abs(i.rotation[1] - Math.sin(p.yaw / 2)) < 0.0001,
    );
    const asset = assets.find((a) => a.id === i.asset);
    assert.deepEqual(
      asset.lods.map((l) => l.triangles),
      check.counts[p.asset],
    );
  }
  for (const asset of assets)
    for (const lod of asset.lods) {
      const glb = Buffer.from(files[lod.file]);
      const node = assertBotanicalGLB(glb);
      if (node.materials.length === 2)
        assert.ok(node.materials.some((m) => m.alphaMode === 'MASK'));
      const count = node.nodes
        .filter((n) => n.mesh !== undefined)
        .reduce(
          (total, n) =>
            total +
            node.meshes[n.mesh].primitives.reduce(
              (sum, p) =>
                sum +
                node.accessors[p.indices ?? p.attributes.POSITION].count / 3,
              0,
            ),
          0,
        );
      assert.equal(count, lod.triangles);
    }
  assert.deepEqual(errors, []);
  const report = {
    placements: placements.length,
    assets: assets.length,
    counts: check.counts,
    exportMs: elapsed,
    bytes: JSON.stringify(check.project).length,
  };
  await writeFile(dir + 'pilot-report.json', JSON.stringify(report, null, 2));
  console.log(report);
} catch (error) {
  console.log(await read().catch(() => null));
  await shot('failure');
  throw error;
} finally {
  await browser.close();
  await server.close();
}
