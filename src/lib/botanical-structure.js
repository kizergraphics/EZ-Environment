import { Vector3, Euler, Quaternion } from 'three';

const up = new Vector3(0, 1, 0);
const radial = (angle, r, y) =>
  new Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r);
const orient = (direction) =>
  new Euler().setFromQuaternion(
    new Quaternion().setFromUnitVectors(up, direction.normalize()),
  );

// Reach sampled at five heights, adapted from ProcThreeTree's woodland crown
// profiles (MIT, SamG-Coder and contributors). Legacy trees keep their old taper.
export function crownReach(profile, t) {
  const x = Math.max(0, Math.min(1, t)) * 4,
    i = Math.min(3, Math.floor(x));
  return (
    profile['w' + i] + (x - i) * (profile['w' + (i + 1)] - profile['w' + i])
  );
}

export function addBotanicalStructure({ skeleton, options, rng }) {
  const p = options.crown;
  const trunk = skeleton.branches[0];
  const rings = trunk.sections,
    h = options.branch.length[0],
    r = trunk.baseRadius;
  const stemPoint = (t) => {
    const f = t * (rings.length - 1),
      i = Math.min(rings.length - 2, Math.floor(f));
    return rings[i].origin.clone().lerp(rings[i + 1].origin, f - i);
  };
  // Shape the crown around the first branch ring, before adding exposed
  // roots. Keep the same mapping for every attached leaf and branch joint.
  if (p.depth !== 1 && options.branch.levels > 0) {
    const first = Math.floor(options.branch.start[1] * (rings.length - 1));
    const pivot = rings[first].origin.y;
    const drop = Math.max(0.001, pivot * 0.42);
    const shape = (point) => {
      const offset = (point.y - pivot) * p.depth;
      point.y = pivot + (offset < 0 ? drop * Math.tanh(offset / drop) : offset);
    };
    rings.slice(first).forEach((s) => shape(s.origin));
    for (const branch of skeleton.branches.slice(1)) {
      for (const section of branch.sections) shape(section.origin);
    }
    for (const leaf of skeleton.leaves) shape(leaf.origin);
  }
  // Append to the same skeleton used for mesh generation, wind, height fits
  // and export. New parts consume the existing whole-tree triangle budget.
  function limb(points, radius, segments = 6) {
    const sections = points.map((origin, i) => ({
      origin,
      orientation: orient(
        points[Math.min(i + 1, points.length - 1)]
          .clone()
          .sub(points[Math.max(0, i - 1)]),
      ),
      radius: radius * (1 - (0.91 * i) / (points.length - 1)),
    }));
    skeleton.branches.push({
      sections,
      baseRadius: radius,
      segmentCount: segments,
    });
  }
  for (let i = 0; i < p.roots; i++) {
    const a = (2 * Math.PI * (i + rng.random(0.23, -0.23))) / p.roots;
    const origin = stemPoint(rng.random(0.42, 0.18)),
      radius = rng.random(0.34, 0.19) * h;
    const foot = radial(a, radius, 0);
    const arch = (end, from) =>
      Array.from({ length: 9 }, (_, k) => {
        const t = k / 8;
        const v = from.clone().lerp(end, Math.sin(t * Math.PI * 0.5));
        v.y = from.y * (1 - t * t);
        return v;
      });
    const points = arch(foot, origin);
    limb(points, r * 0.44, 7);
    if (i % 2 === 0)
      limb(arch(radial(a + 0.24, radius * 0.84, 0), points[3]), r * 0.23, 5);
  }
  if (!p.fronds) return;
  skeleton.leaves.length = 0;
  for (let i = 0; i < options.leaves.count; i++) {
    const a = i * 2.39996323 + rng.random(0.09, -0.09),
      tier = (i + 0.5) / options.leaves.count;
    const base = stemPoint(1 - 0.06 * tier);
    const length = options.leaves.size * rng.random(1.1, 0.88);
    const points = Array.from({ length: 13 }, (_, j) => {
      const t = j / 12;
      return base
        .clone()
        .add(
          radial(
            a,
            length * (0.5 + 0.55 * tier) * t,
            length * t * (0.98 - 0.87 * tier - t * p.droop),
          ),
        );
    });
    limb(points, Math.max(0.002, r * 0.13), 5);
    // Interleave left/right positions so reduced LODs retain both sides.
    for (let j = 2; j <= 12; j++)
      for (const side of j % 2 ? [-1, 1] : [1, -1]) {
        const t = j / 12,
          fan = p.fronds === 2;
        const dir = radial(
          a + side * (fan ? t * 1.23 : 1.19 - t * 0.52),
          1,
          0.15 - 0.52 * t,
        );
        skeleton.leaves.push({
          origin: points[fan ? 8 : j],
          orientation: orient(dir),
          size: length * (fan ? 0.55 : 0.08 + 0.24 * Math.sin(t * Math.PI)),
          aspect: fan ? 0.34 : 0.23,
        });
      }
  }
}
