import { preview } from 'vite';
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
const server = await preview({
  configFile: false,
  preview: { host: '127.0.0.1', port: 5317 },
});
const browser = await chromium.launch({ channel: 'msedge', headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 900 },
  });
  page.on('pageerror', (err) => console.error(err));
  const start = Date.now();
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__?.ready, null, {
    timeout: 120000,
  });
  const startup = Date.now() - start;
  const data = await page.evaluate(async () => {
    const { studio, environment, renderer } = window.__EZ_ENVIRONMENT__;
    const frame = () =>
      new Promise((resolve) => requestAnimationFrame(resolve));
    for (let i = 0; i < 30; i++) await frame();
    let t = performance.now();
    const frames = [];
    for (let i = 0; i < 90; i++) {
      await frame();
      frames.push(performance.now() - t);
      t = performance.now();
    }
    return {
      placement: environment.placement.hash,
      projectBytes: JSON.stringify(studio.project()).length,
      memory: renderer.info.memory,
      draws: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      p95: frames.sort((a, b) => a - b)[85],
    };
  });
  const label = process.argv[2] || 'current';
  await mkdir('artifacts/vegetation', { recursive: true });
  await writeFile(
    'artifacts/vegetation/' + label + '.json',
    JSON.stringify({ startup, ...data }, null, 2),
  );
  console.log(startup, data);
} finally {
  await browser.close();
  await server.close();
}
