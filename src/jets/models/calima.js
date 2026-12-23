import { Vector3 } from 'three';
import { prism } from '../geo.js';

/** Calima: faceted stealth jet with a W trailing edge and butterfly tail. */
export function calima(f) {
  // Half profiles: top centre, shoulder, flank, sharp edge, belly corner, belly centre.
  f.facets([
    { z: -6.3, pts: [[0, 0.005], [0.01, 0.004], [0.015, 0.002], [0.02, 0], [0.01, -0.004], [0, -0.005]] },
    { z: -4.5, pts: [[0, 0.36], [0.2, 0.33], [0.55, 0.17], [1.02, 0], [0.5, -0.24], [0, -0.26]] },
    { z: -3.3, pts: [[0, 0.62], [0.4, 0.58], [0.95, 0.3], [1.66, 0], [0.9, -0.36], [0, -0.38]] },
    { z: -1.0, pts: [[0, 1.0], [0.5, 0.92], [1.42, 0.42], [2.5, 0], [1.4, -0.42], [0, -0.44]] },
    { z: 1.6, pts: [[0, 0.92], [0.62, 0.84], [1.6, 0.4], [2.6, 0], [1.5, -0.4], [0, -0.42]] },
    { z: 3.75, pts: [[0, 0.62], [1.02, 0.56], [1.4, 0.28], [1.8, 0.02], [1.25, -0.24], [0, -0.28]] },
    // Step down to the beaver tail: the exhaust slots open in this wall.
    { z: 3.8, pts: [[0, 0.13], [1.02, 0.12], [1.36, 0.1], [1.78, 0.02], [1.25, -0.24], [0, -0.28]] },
    { z: 5.5, pts: [[0, 0.05], [0.4, 0.05], [0.6, 0.04], [0.85, 0.02], [0.5, -0.03], [0, -0.04]] },
  ]);
  f.plan.bodies.push({ at: (z) => ({ z, x: 0, y: 0, w: Math.min(1.5, Math.max(0.2, (z + 6.3) * 0.3)), t: 0.6, b: 0.4 }), z0: -5.6, z1: 4.6, twin: false, lines: true, soft: true });
  f.cockpit([
    { z: -4.35, y: 0.36, w: 0.05, t: 0.03, b: 0.05, n: 1.3 },
    { z: -3.7, y: 0.48, w: 0.36, t: 0.42, b: 0.05, n: 1.4 },
    { z: -2.7, y: 0.66, w: 0.5, t: 0.56, b: 0.05, n: 1.5 },
    { z: -1.7, y: 0.84, w: 0.44, t: 0.42, b: 0.05, n: 1.4 },
    { z: -0.6, y: 0.96, w: 0.12, t: 0.06, b: 0.05, n: 1.4 },
  ], { seats: [{ z: -2.7, helmet: 0x23272c, scale: 0.92 }], frames: [-3.2, -2.05], tint: 0x8a5f1c });

  f.wing([
    { x: 1.0, y: 0, z: -4.4, c: 7.3, t: 0.05 },
    { x: 2.3, y: 0, z: -1.45, c: 4.2, t: 0.075 },
    { x: 5.45, y: -0.02, z: 2.35, c: 1.15, t: 0.055 },
  ], { facet: true, controls: [{ name: 'elevon', from: 0.36, to: 0.64, hinge: 0.78 }, { name: 'elevon', from: 0.67, to: 0.93, hinge: 0.72 }] });
  // Butterfly tail.
  f.wing([
    { x: 1.05, y: 0.15, z: 2.7, c: 2.5, t: 0.06 },
    { x: 2.5, y: 1.95, z: 4.95, c: 1.05, t: 0.05 },
  ], { kind: 'side', role: 'fin', facet: true, controls: [{ name: 'ruddervator', from: 0.24, to: 0.92, hinge: 0.7 }] });

  // Grid intakes: dark panels with slats on the shoulders.
  const slope = (x, z) => 0.92 - ((x - 0.5) / 0.92) * 0.5 + (z + 1) * -0.02;
  for (let i = 0; i < 7; i++) {
    const x = 0.68 + i * 0.09;
    f.add(prism([[x, -1.42 + i * 0.07], [x + 0.03, -1.42 + i * 0.07], [x + 0.03, -0.35], [x, -0.35]], slope(x, -0.9) - 0.12, slope(x, -0.9) + 0.03), { mirror: true });
  }
  const grille = [0.64, 1.34];
  const at = (x, z) => [x, slope(x, z) + 0.006, z];
  const quad = [at(grille[0], -1.5), at(grille[0], -0.3), at(grille[1], -0.3), at(grille[1], -0.95)];
  for (const s of [1, -1]) {
    const q = quad.map(([x, y, z]) => [x * s, y, z]);
    f.dark.push({ soup: [...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]], crease: 10, color: [0.006, 0.006, 0.007] });
  }
  f.slot({ x: 0.52, y: 0.345, z: 3.95, w: 0.43, h: 0.14, depth: 0.12, lip: 0.045 });

  f.light(5.5, 0, 2.7, 'green').light(-5.5, 0, 2.7, 'red').light(0, 0.1, 5.35, 'white').light(0, -0.46, 0.5, 'beacon');
  Object.assign(f.plan.extra, {
    belt: 0, stripe: 0.2, soot: 3.6, sootWidth: [[-1.1, 1.1]],
    number: { z: -2.6, y: 0.24, size: 0.2 }, fin: { z: 4.7, y: 1.15, size: 0.42, slant: 0.7 },
    intake: null, mouth: { z: -5.3, y: -0.05, w: 0.9, h: 0.3 }, chevron: -2.0, wingMark: { s: 0.42, c: 0.5, size: 0.7 },
  });
  return { wingtips: [new Vector3(-5.48, 0, 3.3), new Vector3(5.48, 0, 3.3)], belly: -0.44, finTop: 1.7 };
}
