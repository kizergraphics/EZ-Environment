import {
  bladeSurfaces,
  treeSurfaces,
  plantSurfaces,
} from './botanical-surfaces.js';
import { TreeOptions, TreePreset } from 'ez-environment';
import { PLANT_PRESETS, createPlantDefinition } from './plants.js';
import records from './botany.json' with { type: 'json' };

export const botany = records;
const byName = new Map(
  records.filter((row) => !row.native).map((row) => [row.name, row]),
);

// Projects explicitly store their materials. Only switch older or customized
// assets when the author asks, without reapplying a preset's geometry or seed.
export function withLibraryTextures(kind, settings) {
  const row = byName.get(settings.species);
  if (!row || (row.kind === 'tree') !== (kind === 'tree')) return settings;
  if (kind === 'tree') {
    const { leaf, bark } = treeSurfaces(row);
    if (settings.bark.type === bark && settings.leaves.type === leaf)
      return settings;
    return {
      ...settings,
      bark: { ...settings.bark, type: bark },
      leaves: { ...settings.leaves, type: leaf },
    };
  }
  const maps = plantSurfaces(row, settings.leafDesign);
  if (!bladeSurfaces[maps.leafTexture]?.[1].includes(settings.leafDesign)) {
    maps.leafTexture = Object.keys(bladeSurfaces).find((id) =>
      bladeSurfaces[id][1].includes(settings.leafDesign),
    );
  }
  if (Object.entries(maps).every(([k, v]) => settings[k] === v))
    return settings;
  return { ...settings, ...maps };
}
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const integer = (value, min, max) => Math.round(clamp(value, min, max));
const tint = (hex) =>
  parseInt(
    hex
      .slice(1)
      .match(/../g)
      .map((s) => Math.round(175 + parseInt(s, 16) * 0.31).toString(16))
      .join(''),
    16,
  );

export function treeRecipe(row) {
  if (row.native) return structuredClone(TreePreset[row.native]);
  const { height: h, name, tags, shape, spread, seed } = row;
  const conifer = row.type === 'Conifer',
    palm = row.type === 'Palm',
    fern = row.type === 'Fern',
    frond = palm || fern;
  const umbrella = tags.includes('umbrella'),
    column = tags.includes('columnar'),
    baobab = /Baobab|Boab/.test(name);
  const vase = tags.includes('vase');
  const mangrove = name.includes('Mangrove');
  const widths =
    row.widths ??
    (umbrella
      ? [0.88, 1, 0.95, 0.72, 0.29]
      : column
        ? [0.56, 0.88, 1, 0.74, 0.22]
        : conifer
          ? [1, 0.87, 0.64, 0.38, 0.09]
          : [0.7, 1, 0.94, 0.76, 0.37]);
  const { leaf, bark, tint: leafTint } = treeSurfaces(row);
  const t = new TreeOptions();
  const stem =
    umbrella || mangrove ? 1 : (row.stem ?? (conifer || frond ? 1 : 0.76));
  t.copy({
    species: name,
    seed,
    type: conifer ? 'evergreen' : 'deciduous',
    crown: {
      enabled: true,
      depth: umbrella
        ? 0.21
        : mangrove
          ? 0.68
          : conifer
            ? 0.96
            : vase
              ? 0.72
              : 0.8,
      roots: mangrove ? 11 : 0,
      swelling: baobab ? 0.83 : Math.max(0, row.flare - 0.7) * 0.3,
      fronds: frond
        ? shape === 'fan' || shape === 'palmate' || shape === 'pleated'
          ? 2
          : 1
        : 0,
      droop: row.droop,
      arch: row.arch ?? 0.08,
      ...Object.fromEntries(widths.map((v, i) => ['w' + i, clamp(v, 0.03, 2)])),
    },
    bark: { type: bark, tint: tint(row.bark), textureScale: { x: 1, y: 3 } },
    branch: {
      levels: frond ? 0 : 2,
      children: {
        0: integer(row.branches, 5, 60),
        1: integer(row.forks, 3, 9),
      },
      angle: {
        1: column
          ? 18
          : umbrella
            ? 76
            : clamp(94 - row.lift * 58 + row.droop * 30, 19, 112),
        2: 36 + row.droop * 45,
      },
      length: {
        0: h * stem,
        1: h * spread * (umbrella ? 0.93 : conifer ? 1.12 : 0.78),
        2: h * spread * (umbrella ? 0.28 : conifer ? 0.4 : 0.39),
      },
      radius: {
        0: clamp(row.radius * (baobab ? 1.5 : 1), 0.1, 5),
        1: conifer ? 0.25 : baobab ? 0.19 : 0.43,
        2: 0.41,
      },
      sections: { 0: 18, 1: 9, 2: 6 },
      segments: { 0: 12, 1: 7, 2: 4 },
      start: {
        1: umbrella
          ? 0.69
          : mangrove
            ? 0.64
            : vase
              ? 0.45
              : clamp(row.start, conifer ? 0.06 : 0.31, 0.86),
        2: umbrella ? 0.52 : 0.18,
      },
      taper: { 0: frond ? 0.23 : 0.61, 1: 0.67 },
      gnarliness: {
        0: 0.004 + row.bend * (frond ? 0.063 : 0.037),
        1: 0.025 + row.irregular * 0.095,
        2: 0.08 + row.bend * 0.08,
      },
      force: {
        strength: clamp(0.018 * row.lift - row.droop * 0.021, 0.0008, 0.015),
      },
    },
    leaves: {
      type: leaf,
      tint: tint(leafTint),
      billboard: frond ? 'single' : 'double',
      start: frond ? 0.95 : umbrella ? 0.45 : 0.14,
      size: frond
        ? clamp(h * spread * 0.8, 0.45, 9.5)
        : clamp(h * 0.069 + row.leafSize * 1.65, 0.34, 3.8),
      count: frond
        ? integer(row.branches, 9, 32)
        : integer(row.density * (conifer ? 11 : 19), 8, 35),
      angle: 55,
      sizeVariance: 0.32,
      alphaTest: 0.42,
    },
  });
  return { ...JSON.parse(JSON.stringify(t)), targetHeight: h };
}

export function plantRecipe(row) {
  if (row.native)
    return structuredClone(
      PLANT_PRESETS.find((x) => x.id === row.native).definition,
    );
  const { kind, name, seed, form, tags } = row;
  const rosette = /cabbage|lettuce|beet|carrot|radish|onion|leek/.test(form);
  const grain =
    kind === 'crop' &&
    /wheat|barley|oats|rice|sorghum|maize|millet|rye/.test(form);
  const shrub = ['shrub', 'berry', 'scrub', 'plantation'].includes(kind);
  const floating = kind === 'aquatic' && !/Cattail|Bulrush|Hornwort/.test(name);
  const archetype = shrub
    ? form === 'prostrate'
      ? 'bush'
      : 'shrub'
    : grain || kind === 'grass' || kind === 'marsh'
      ? 'grass'
      : kind === 'flower' || kind === 'ornamental'
        ? 'flower'
        : kind === 'fern'
          ? 'fern'
          : kind === 'cactus'
            ? 'cactus'
            : kind === 'succulent' || rosette
              ? 'succulent'
              : kind === 'moss' || kind === 'liverwort'
                ? 'cushion'
                : kind === 'bamboo'
                  ? 'sapling'
                  : floating
                    ? 'groundCover'
                    : 'weed';
  const wide = kind === 'tropical' || kind === 'carnivorous' || floating;
  const spire = /spire|raceme|spike|tier|whorl|lupine/i.test(form + ' ' + name);
  const leafDesign =
    {
      grass: 'grassBlade',
      fern: 'fernPinna',
      succulent: 'succulent',
      cushion: 'cushionScale',
    }[archetype] ??
    (wide
      ? 'heart'
      : shrub
        ? /needle|spray/.test(row.shape)
          ? 'coniferNeedle'
          : /lance/.test(row.shape)
            ? 'lanceolate'
            : 'oval'
        : kind === 'climber'
          ? 'lobed'
          : 'lanceolate');
  const flowering =
    archetype === 'flower' ||
    Boolean(row.bloom) ||
    /flower|bloom|ornamental/.test(tags) ||
    kind === 'epiphyte' ||
    /Lily|Lotus|Rose|Wisteria/.test(name);
  const width =
    kind === 'bamboo'
      ? row.height * 0.27
      : kind === 'climber'
        ? row.height * 0.35
        : floating
          ? Math.max(0.62, row.height * 2)
          : shrub
            ? row.height * (row.spread || 0.5) * 2
            : row.spread || 0.6;
  return createPlantDefinition(archetype, {
    ...plantSurfaces(row, leafDesign),
    species: name,
    botanicalKind: kind,
    habit: form || '',
    spire,
    floating,
    height: clamp(row.height, 0.05, kind === 'bamboo' ? 32 : 8),
    width: clamp(width, 0.08, 8),
    seed,
    density: clamp(row.density ?? 1, 0.3, 2),
    stemCount: integer(
      kind === 'bamboo'
        ? row.count
        : kind === 'grass'
          ? row.count / 2
          : 3 + (seed % 6),
      2,
      16,
    ),
    branches: integer(shrub ? row.count : 5 + (seed % 8), 3, 15),
    curvature: form === 'columnar' ? 0.14 : 0.24 + (seed % 71) / 70,
    leafColor: row.leaf,
    flowerColor: row.tips,
    leafDesign,
    leafSize: wide
      ? 0.41
      : clamp((row.leafSize ?? row.size ?? 0.17) * 0.8, 0.045, 0.39),
    flowerCount: 2 + (seed % 6),
    flowering,
    petalCount: integer(row.count ?? 6, 4, 16),
    ...(archetype === 'grass'
      ? {
          grassRepresentation: 'blades',
          bladeWidth: clamp(row.size || 0.023, 0.008, 0.072),
          seedHeads: grain || /plume|seed|tuft|reed|spike/.test(tags),
        }
      : {}),
    ...(archetype === 'cactus'
      ? {
          armCount: /Barrel|Cushion|Ball/.test(name) ? 0 : 1 + (seed % 4),
          stemColor: row.leaf,
        }
      : {}),
    ...(kind === 'bamboo' ? { stemColor: row.leaf } : {}),
  });
}
