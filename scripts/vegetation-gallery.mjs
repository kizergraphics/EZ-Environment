import { preview } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const dir = process.env.EZ_BOTANICAL
  ? 'artifacts/botanical/'
  : 'artifacts/vegetation/';
await mkdir(dir, { recursive: true });
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 5332 },
});
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1200, height: 860 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__?.ready, null, {
    timeout: 120000,
  });
  const plants = process.argv.includes('--plants');
  const seeds = process.argv.includes('--seeds');
  const rows = plants
    ? [
        'Common Poppy',
        'Moso Bamboo',
        'Bread Wheat',
        'English Ivy',
        'White Water Lily',
        'Western Sword Fern',
        'White Moth Orchid',
        'Jade Plant',
        process.env.EZ_BOTANICAL ? 'Satsuki Azalea' : 'Common Box',
      ]
    : [
        'Red Mangrove',
        'Italian Stone Pine',
        'Coconut Palm',
        'American Elm',
        'African Baobab',
        'Japanese Maple',
        'Italian Cypress',
        ...(process.env.EZ_BOTANICAL
          ? ['Jacaranda', 'Cherry Bloom']
          : ['Blue Spruce', 'Weeping Willow']),
      ];
  await page.evaluate((plants) => {
    window.gallery = document.createElement('canvas');
    gallery.width = 3 * 350;
    gallery.height = 9 * 245;
    return window.__EZ_ENVIRONMENT__.studio.setMode(plants ? 'plant' : 'tree');
  }, plants);
  for (const [i, name] of rows.entries()) {
    await page
      .locator(
        plants
          ? 'select[aria-label="Plant library"]'
          : 'select[aria-label="Tree library"]',
      )
      .selectOption({ label: name }, { timeout: 5000 });
    await page.waitForTimeout(600);
    await page.evaluate(
      async ({ i, name, plants, seeds }) => {
        const {
          tree,
          studio: s,
          renderer,
          camera,
          controls,
          render,
          environment,
        } = window.__EZ_ENVIRONMENT__;
        const ctx = gallery.getContext('2d');
        if (
          !['Common Box', 'Blue Spruce', 'Weeping Willow'].includes(name) &&
          (plants ? s.definitions.plant.species : tree.options.species) !== name
        )
          throw new Error(name + ' failed to open');
        for (const j of [0, 1, 2]) {
          if (seeds) {
            const input = document.querySelector(
              '#ui-container .panel-section input[type="range"]',
            );
            input.value = [42, 240, 551][j];
            input.dispatchEvent(new Event('input'));
            if (tree.options.seed !== Number(input.value))
              throw new Error('Seed was not applied');
          } else
            document
              .querySelectorAll(
                (plants ? '#studio-panel' : '#ui-container') +
                  ' .triangle-controls button',
              )
              [j].click();
          s.fit();
          const distance = camera.position.distanceTo(controls.target);
          camera.position.copy(controls.target);
          camera.position.x += distance * 0.12;
          camera.position.y += distance * (plants ? 0.52 : 0.035);
          camera.position.z += distance * (plants ? 0.78 : 0.75);
          controls.update();
          const hidden = environment.children.filter(
            (o) =>
              o.visible && !o.isLight && !o.children.some((x) => x.isLight),
          );
          for (const o of hidden) o.visible = false;
          renderer.setClearColor(0xc2d3ce);
          render();
          const c = renderer.domElement,
            w = Math.min(c.width, (c.height * 350) / 245),
            h = c.height;
          ctx.drawImage(
            c,
            (c.width - w) / 2,
            0,
            w,
            h,
            j * 350,
            i * 245,
            350,
            245,
          );
          for (const o of hidden) o.visible = true;
          ctx.fillStyle = '#1b2b25';
          ctx.fillRect(j * 350, i * 245 + 223, 350, 22);
          ctx.fillStyle = 'white';
          ctx.font = '13px Segoe UI';
          ctx.fillText(
            name +
              (seeds ? '   /   seed ' + tree.options.seed : '   /   LOD ' + j),
            j * 350 + 14,
            i * 245 + 238,
          );
        }
        if (!plants)
          document
            .querySelector('#ui-container .triangle-controls button')
            .click();
      },
      { i, name, plants, seeds },
    );
    const img = await page.evaluate(
      () => gallery.toDataURL('image/jpeg', 0.93).split(',')[1],
    );
    await writeFile(
      dir + (seeds ? 'seeds.jpg' : plants ? 'plants.jpg' : 'gallery.jpg'),
      Buffer.from(img, 'base64'),
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
