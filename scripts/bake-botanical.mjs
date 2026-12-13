import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  botanicalIDs,
  botanicalPaths,
  barkSurfaces,
  crownSurfaces,
  bladeSurfaces,
  petalSurfaces,
} from '../src/app/generators/botanical-surfaces.js';
const require = createRequire(import.meta.url);
const sharp = require(process.env.EZ_SHARP_PATH || 'sharp');
const dir = 'src/app/public',
  qa = 'artifacts/botanical';
await mkdir(dir + '/textures/botanical', { recursive: true });
await mkdir(qa, { recursive: true });
const sheets = {
  trunks: 'birch plane diamond cork spruce ironbark smooth orchard rainbow',
  grove: 'willow olive palmate citrus',
  bark: 'mangrove stone-pine coconut gum oak baobab cedar cherry bamboo',
  leaf: 'woodland leather soft linear jade nettle poppy rose pollen',
  detail: 'cactus stalk moss lily banana pinna sun orchid iris',
  spray: 'pine-spray fir cypress fern',
  broad: 'maple wax acacia eucalyptus',
  woodland: 'lobed beech aspen ash',
  bloom: 'sakura jacaranda magnolia fire',
};
const size = 512,
  pixels = size * size;
const clamp = (v) => Math.round(Math.min(255, Math.max(0, v)));
const results = [],
  tiles = [];
const sharpRaw = (data, channels) =>
  sharp(data, { raw: { width: size, height: size, channels } });
// A symmetric edge blend keeps periodic stem UVs continuous. It also makes
// derivatives of adjacent tiles agree at the wrap boundary.
function wrapEdges(data) {
  const margin = 40;
  for (const [a, b] of [
    [1, size],
    [size, 1],
  ])
    for (let j = 0; j < size; j++)
      for (let k = 0; k < margin; k++) {
        const blend = 0.25 * (1 + Math.cos((Math.PI * k) / margin));
        const left = 4 * (a * k + b * j),
          right = 4 * (a * (size - 1 - k) + b * j);
        for (let c = 0; c < 3; c++) {
          const p = data[left + c],
            q = data[right + c];
          data[left + c] = clamp(p + (q - p) * blend);
          data[right + c] = clamp(q + (p - q) * blend);
        }
      }
}
async function bake(key, source) {
  const id = 'bio-' + key,
    paths = botanicalPaths(id).map((p) => dir + p);
  const card = Object.hasOwn(crownSurfaces, id),
    bark = Object.hasOwn(barkSurfaces, id),
    blade = Object.hasOwn(bladeSurfaces, id),
    petal = Object.hasOwn(petalSurfaces, id);
  const data = Buffer.from(source);
  const gray = Buffer.alloc(pixels);
  let sum = 0,
    count = 0;
  for (let i = 0; i < pixels; i++) {
    const j = 4 * i,
      x = ((i % size) + 0.5) / size,
      y = (Math.floor(i / size) + 0.5) / size;
    if (key === 'feather' || key === 'fan') {
      // The native palm builds individual leaflets on a curved rachis.
      const t = 1 - y,
        fan = key === 'fan';
      const w = fan
        ? 0.06 + 0.41 * t
        : 0.45 * Math.pow(Math.sin(Math.PI * t ** 0.7), 0.72);
      const centre = 0.5 + 0.045 * Math.sin(Math.PI * t * 1.8);
      const margin = fan
        ? Math.min(
            w - Math.abs(x - centre),
            y - 0.05 - 0.09 * Math.abs(Math.sin(28 * x)),
          )
        : w - Math.abs(x - centre);
      data[j + 3] = clamp(128 + margin * size * 180);
      if (
        fan &&
        t > 0.32 &&
        Math.abs(Math.sin(22 * Math.atan2(x - centre, t))) < 0.043
      )
        data[j + 3] = 0;
    } else if (card) {
      // Remove soft keying halos before mip generation and leave a clear guard band.
      data[j + 3] = clamp(
        (data[j + 3] - 67) *
          1.65 *
          Math.min(1, Math.min(x, y, 1 - x, 1 - y) * 150),
      );
    }
    if (data[j + 3] >= 110) {
      sum += 0.26 * data[j] + 0.64 * data[j + 1] + 0.1 * data[j + 2];
      count++;
    }
  }
  const average = sum / count;
  if (card) assert(count / pixels > 0.11 && count / pixels < 0.92, id);
  for (let i = 0; i < pixels; i++) {
    const j = i * 4;
    const lum = 0.26 * data[j] + 0.64 * data[j + 1] + 0.1 * data[j + 2];
    for (let c = 0; c < 3; c++) {
      const color = data[j + c];
      let v = color;
      if (key === 'ruby' || key === 'gold') {
        v =
          (key === 'ruby' ? [1.1, 0.29, 0.33] : [1.27, 0.83, 0.24])[c] *
          (lum * 1.05 + 28);
      } else if (blade || ['stalk', 'cactus'].includes(key)) {
        // Keep fine hue differences while allowing the editor tint to drive leaf colour.
        v = 178 + (lum - average) * 0.84 + (color - lum) * 0.38;
      } else if (petal) v = color + (lum - average) * 0.15;
      else if (
        card &&
        !['sakura', 'jacaranda', 'magnolia', 'fire'].includes(key)
      )
        v = color * 0.78 + lum * 0.22 + (151 - average) * 0.82;
      data[j + c] = clamp(v);
    }
  }
  if (bark || key === 'pollen') wrapEdges(data);
  for (let i = 0; i < pixels; i++) {
    const j = i * 4;
    gray[i] =
      data[j + 3] < 45
        ? clamp(average)
        : clamp(0.26 * data[j] + 0.64 * data[j + 1] + 0.1 * data[j + 2]);
  }
  // Height is estimated from the same tile as albedo. Short-range gradients
  // drive tangent normals, multi-scale concavities drive ambient occlusion.
  const blur = async (sigma) =>
    sharpRaw(gray, 1).greyscale().blur(sigma).raw().toBuffer();
  const [fine, mid, wide] = await Promise.all([blur(0.95), blur(4), blur(13)]);
  const normal = Buffer.alloc(3 * pixels),
    rough = Buffer.alloc(pixels),
    ao = Buffer.alloc(pixels);
  const strength = bark ? 0.026 : card ? 0.01 : petal ? 0.015 : 0.019;
  const matte = /wax|leather|lily|jade|bamboo/.test(key)
    ? 140
    : bark
      ? 213
      : petal
        ? 179
        : 192;
  for (let i = 0; i < pixels; i++) {
    const col = i % size,
      row = Math.floor(i / size),
      a = data[4 * i + 3] / 255;
    const dx =
      (fine[col === 0 ? i + size - 1 : i - 1] -
        fine[col === size - 1 ? i - size + 1 : i + 1]) *
      strength *
      a;
    const dy =
      (fine[row === size - 1 ? col : i + size] -
        fine[row === 0 ? i + pixels - size : i - size]) *
      strength *
      a;
    const length = Math.hypot(dx, dy, 1);
    normal[3 * i] = clamp(128 + (127 * dx) / length);
    normal[3 * i + 1] = clamp(128 + (127 * dy) / length);
    normal[3 * i + 2] = clamp(128 + 127 / length);
    rough[i] = clamp(
      matte + Math.abs(gray[i] - mid[i]) * 0.45 + (wide[i] - gray[i]) * 0.42,
    );
    ao[i] = clamp(
      255 -
        Math.min(
          115,
          Math.max(0, 0.52 * mid[i] + 0.48 * wide[i] - fine[i]) *
            (bark ? 1.85 : 1.1),
        ) *
          a,
    );
  }
  await Promise.all([
    (card
      ? sharpRaw(data, 4).png()
      : sharpRaw(data, 4)
          .removeAlpha()
          .jpeg({ quality: 94, chromaSubsampling: '4:4:4' })
    ).toFile(paths[0]),
    sharpRaw(normal, 3).png().toFile(paths[1]),
    ...[rough, ao].map((buffer, i) =>
      sharpRaw(buffer, 1)
        .toColourspace('b-w')
        .jpeg({ quality: 95 })
        .toFile(paths[i + 2]),
    ),
  ]);
  results.push({
    id,
    coverage: count / pixels,
    files: paths.map((p) => path.basename(p)),
  });
  for (const [j, file] of paths.entries()) {
    const index = results.length - 1;
    const thumb = await sharp(file)
      .flatten({ background: '#cfdbd2' })
      .resize(86, 86)
      .png()
      .toBuffer();
    tiles.push({
      input: thumb,
      left: (index % 3) * 366 + j * 87,
      top: Math.floor(index / 3) * 111,
    });
  }
  tiles.push({
    input: Buffer.from(
      '<svg width="346" height="20"><text x="2" y="15" font-family="Segoe UI" font-size="14" fill="white">' +
        key +
        '</text></svg>',
    ),
    left: ((results.length - 1) % 3) * 366,
    top: Math.floor((results.length - 1) / 3) * 111 + 86,
  });
}
for (const [sheet, ids] of Object.entries(sheets)) {
  const names = ids.split(' '),
    n = Math.sqrt(names.length);
  const file = 'assets/botanical/' + sheet + '.png';
  const { width, height } = await sharp(file).metadata();
  const edge = n === 3 ? 6 : 0;
  const mid = sheet === 'woodland' ? 607 : sheet === 'spray' ? 622 : height / 2;
  for (const [i, key] of names.entries()) {
    const x = i % n,
      y = Math.floor(i / n);
    const rect = {
      left: (x * width) / n + edge,
      top: (n === 2 ? y * mid : (y * height) / n) + edge,
      width: width / n - 2 * edge,
      height: n === 2 ? (y === 0 ? mid : height - mid) : height / n - 2 * edge,
    };
    if (sheet === 'woodland' && y === 1) {
      rect.left = x * 593;
      rect.width = x === 0 ? 593 : width - 593;
    }
    let tile = sharp(file).extract(rect);
    if (n === 2)
      tile = tile.resize(498, 498, { fit: 'fill' }).extend({
        top: 10,
        bottom: 4,
        left: 7,
        right: 7,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });
    else tile = tile.resize(size, size);
    const data = await tile.ensureAlpha().raw().toBuffer();
    await bake(key, data);
    if (key === 'linear') {
      await bake('feather', data);
      await bake('fan', data);
    }
    if (key === 'maple') await bake('ruby', data);
    if (key === 'fir') await bake('gold', data);
  }
}
assert.deepEqual(new Set(results.map((r) => r.id)), botanicalIDs);
await sharp({
  create: {
    width: 1080,
    height: Math.ceil(results.length / 3) * 111,
    channels: 3,
    background: '#192a26',
  },
})
  .composite(tiles)
  .jpeg({ quality: 94 })
  .toFile(qa + '/maps.jpg');
await writeFile(qa + '/bake.json', JSON.stringify(results, null, 2));
console.log(results.length, 'surface sets,', results.length * 4, 'maps');
