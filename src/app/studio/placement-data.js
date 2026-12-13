import { validateTriangleTargets } from '../generators/triangle-targets.js';
import { createPlantDefinition } from '../generators/plants.js';
import { TreeOptions } from 'ez-environment';
import { validateTreeProject } from './project-validation.js';
import { validateTreeHeight } from '../generators/tree-height.js';

export const emptyGarden = () => ({ definitions: [], points: [] });
const validId = (x) => Number.isSafeInteger(x) && x >= 1 && x <= 2147483647;
const check = (ok, msg) => {
  if (!ok) throw new Error('Manual placement: ' + msg);
};
export function definition(kind, input) {
  check(
    input && typeof input === 'object' && !Array.isArray(input),
    'missing definition',
  );
  if (kind === 'plant')
    return { kind, settings: createPlantDefinition(input.archetype, input) };
  check(kind === 'tree', 'unknown asset type');
  const tree = validateTreeProject(input, new TreeOptions());
  return {
    kind,
    settings: JSON.parse(
      JSON.stringify({
        ...tree,
        targetHeight: validateTreeHeight(input.targetHeight),
        triangleTargets: validateTriangleTargets(input.triangleTargets),
      }),
    ),
  };
}
function validTransform(x, z, scale, yaw) {
  return (
    [x, z, scale, yaw].every(Number.isFinite) &&
    Math.abs(x) <= 10000 &&
    Math.abs(z) <= 10000 &&
    scale >= 0.05 &&
    scale <= 10 &&
    Math.abs(yaw) <= 100
  );
}
export function validateGarden(garden = emptyGarden()) {
  check(
    garden && Array.isArray(garden.definitions) && Array.isArray(garden.points),
    'invalid collection',
  );
  check(
    garden.points.length <= 30000 && garden.definitions.length <= 1024,
    'scene exceeds supported size',
  );
  const defs = garden.definitions.map((d) => definition(d?.kind, d?.settings));
  const ids = new Set(),
    groups = new Map();
  const points = garden.points.map(({ id, group, asset, x, z, scale, yaw }) => {
    check(
      validId(id) && !ids.has(id) && validId(group),
      'duplicate or invalid ID',
    );
    ids.add(id);
    check(
      Number.isInteger(asset) && asset >= 0 && asset < defs.length,
      'missing asset',
    );
    check(validTransform(x, z, scale, yaw), 'invalid transform');
    const kind = defs[asset].kind;
    check(!groups.has(group) || groups.get(group) === kind, 'mixed stroke');
    groups.set(group, kind);
    return { id, group, asset, x, z, scale, yaw };
  });
  return compact({ definitions: defs, points });
}
// Rows are immutable. History can share the definitions and untouched points.
function compact({ definitions, points }) {
  const used = [],
    indices = new Map(),
    lookup = new Map();
  return {
    definitions: used,
    points: points.map((point) => {
      const d = definitions[point.asset];
      if (!lookup.has(d)) {
        const key = JSON.stringify(d);
        if (!indices.has(key)) {
          indices.set(key, used.length);
          used.push(d);
        }
        lookup.set(d, indices.get(key));
      }
      const asset = lookup.get(d);
      return asset === point.asset ? point : { ...point, asset };
    }),
  };
}
export function place(garden, source, positions) {
  check(positions.length > 0, 'no space for this stroke');
  check(
    positions.length + garden.points.length <= 30000,
    'too many placements',
  );
  for (const { x, z, scale = 1, yaw = 0 } of positions)
    check(validTransform(x, z, scale, yaw), 'invalid transform');
  const defs = [...garden.definitions, source];
  let id = garden.points.reduce((m, p) => Math.max(m, p.id, p.group), 0) + 1;
  const group = id;
  const points = positions.map(({ x, z, scale = 1, yaw = 0 }) => ({
    id: id++,
    group,
    asset: defs.length - 1,
    x,
    z,
    scale,
    yaw,
  }));
  check(validId(id), 'ID limit reached');
  const next = compact({
    definitions: defs,
    points: garden.points.concat(points),
  });
  check(next.definitions.length <= 1024, 'too many distinct assets');
  return { next, selected: group };
}
export function selection(garden, id, whole) {
  const p = garden.points.find((x) => x.id === id);
  if (!p) return [];
  return whole ? garden.points.filter((x) => x.group === p.group) : [p];
}
export function revise(garden, id, whole, targets, remove = false) {
  const selected = selection(garden, id, whole);
  check(selected.length, 'select a placement first');
  const chosen = new Set(selected);
  if (remove)
    return compact({
      definitions: garden.definitions,
      points: garden.points.filter((p) => !chosen.has(p)),
    });
  const defs = garden.definitions.slice(),
    changed = new Map();
  const points = garden.points.map((p) => {
    if (!chosen.has(p)) return p;
    if (!changed.has(p.asset)) {
      const d = defs[p.asset];
      check(d.kind === 'tree', 'choose a tree to edit triangle targets');
      const next = definition('tree', {
        ...d.settings,
        triangleTargets: targets,
      });
      changed.set(p.asset, defs.push(next) - 1);
    }
    return { ...p, asset: changed.get(p.asset) };
  });
  const next = compact({ definitions: defs, points });
  check(next.definitions.length <= 1024, 'too many distinct assets');
  return next;
}

export function scatter(center, radius, spacing, points, random = Math.random) {
  const out = [],
    side = spacing,
    grid = new Map();
  const cell = (v) => Math.floor(v / side);
  function mark(p) {
    const key = cell(p.x) + ',' + cell(p.z);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(p);
  }
  for (const p of points)
    if (Math.hypot(p.x - center.x, p.z - center.z) < radius + spacing) mark(p);
  const count = Math.min(
    512,
    Math.max(1, Math.round(1.65 * (radius / spacing) ** 2)),
  );
  outer: for (let i = 0; i < 12 * count && out.length < count; i++) {
    const a = random() * Math.PI * 2,
      r = radius * Math.sqrt(random());
    const x = center.x + r * Math.cos(a),
      z = center.z + r * Math.sin(a);
    for (let u = cell(x) - 1; u <= cell(x) + 1; u++)
      for (let v = cell(z) - 1; v <= cell(z) + 1; v++) {
        for (const point of grid.get(u + ',' + v) || [])
          if ((point.x - x) ** 2 + (point.z - z) ** 2 < side * side)
            continue outer;
      }
    const p = {
      x,
      z,
      yaw: random() * Math.PI * 2,
      scale: 0.83 + random() * 0.34,
    };
    mark(p);
    out.push(p);
  }
  return out;
}
