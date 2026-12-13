import { Vector3 } from 'three';

// Normalized structures feed the regular EZ stem, leaf, flower and LOD builders.
export function botanicalForm(
  d,
  { addStem, addLeaf, flower, range, radial, model },
) {
  const kind = d.botanicalKind,
    v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z);
  if (
    ![
      'bamboo',
      'climber',
      'tropical',
      'epiphyte',
      'marine',
      'carnivorous',
    ].includes(kind) &&
    !d.floating
  )
    return false;
  const n = d.stemCount,
    golden = 2.39996323;
  for (let i = 0; i < n; i++) {
    const a = i * golden,
      h = range(0.64, 1),
      root = radial(a, Math.sqrt(i / n) * 0.34);
    if (kind === 'bamboo') {
      const tilt = radial(a, h * d.curvature * 0.095, h);
      const point = (t) => root.clone().addScaledVector(tilt, t);
      const joints = 5 + d.branches;
      const stalk = Array.from({ length: joints + 1 }, (_, j) =>
        point(j / joints),
      );
      addStem(stalk, 0.018);
      model.stems.at(-1).taper = 0.35;
      for (let j = 1; j < joints; j++) {
        const p = point(j / joints);
        addStem([p, point((j + 0.09) / joints)], 0.021, 1);
        model.stems.at(-1).taper = 0.15;
        if (j < joints * 0.45) continue;
        const theta = a + golden * j,
          tip = p.clone().add(radial(theta, range(0.12, 0.23), 0.09));
        addStem([p, tip], 0.004, 1);
        for (let k = 0; k < Math.round(5 * d.density); k++)
          addLeaf(
            p.clone().lerp(tip, (k + 1) / Math.round(5 * d.density)),
            radial(theta + k * golden, 1, range(-0.45, 0.25)),
            d.leafSize,
            0.019,
          );
      }
    } else if (kind === 'climber' || kind === 'marine') {
      const points = Array.from({ length: 25 }, (_, j) => {
        const t = j / 24;
        return root.clone().add(radial(a + t * 9 * d.curvature, 0.13, h * t));
      });
      addStem(points, 0.012);
      for (let k = 2; k < 25; k += 2) {
        addLeaf(
          points[k],
          radial(a + k * golden, 0.7, kind === 'marine' ? 1.4 : -0.35),
          d.leafSize,
          d.leafSize * (kind === 'marine' ? 0.21 : 0.67),
          0.2,
          0.2,
        );
        if (d.flowering && k % 6 === 0) flower(points[k], 0.05, v(0.2, 0, 0.3));
      }
    } else {
      const floating = d.floating;
      const tip = root
        .clone()
        .add(radial(a, 0.16, floating ? 0.025 : h * 0.62));
      addStem(
        [root, root.clone().lerp(tip, 0.5).add(radial(a, 0.05)), tip],
        0.01,
      );
      const length = d.leafSize * range(0.8, 1.16);
      addLeaf(
        tip,
        radial(a, 1, floating ? 0.02 : range(0.14, 1.3)),
        length,
        length * (floating ? 0.93 : 0.5),
        0,
        floating ? 0.02 : 0.21,
      );
      if ((d.flowering || kind === 'carnivorous') && i % 2 === 0)
        flower(tip, 0.077, v(0.1, 0, 0.1));
    }
  }
  return true;
}
