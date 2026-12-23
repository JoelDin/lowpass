import { Vector3 } from 'three';

/** Missile-shaped wing-tip pod. */
export const rail = (f, x, y, z, len = 2.9, r = 0.085) => f.body([
  { z, x, y, w: 0.01 },
  { z: z + 0.22, x, y, w: r * 0.8 },
  { z: z + 0.5, x, y, w: r },
  { z: z + len - 0.05, x, y, w: r },
  { z: z + len, x, y, w: r * 0.8 },
], { seg: 12, sub: 2, mirror: true, lines: false });

/** Levante: big twin-tail, twin-engine fighter. */
export function levante(f) {
  f.body([
    { z: -7.4, y: -0.1, w: 0.02 },
    { z: -7.2, y: -0.1, w: 0.1 },
    { z: -6.7, y: -0.09, w: 0.25 },
    { z: -5.9, y: -0.06, w: 0.43, t: 0.4, b: 0.42 },
    { z: -4.8, y: -0.02, w: 0.57, t: 0.48, b: 0.58, nt: 2.6 },
    { z: -3.4, y: 0, w: 0.64, t: 0.52, b: 0.7, nt: 2.8, nb: 2.4 },
    { z: -1.8, y: 0.02, w: 0.72, t: 0.58, b: 0.7, nt: 2.4, nb: 3 },
    { z: 0.4, y: 0.04, w: 0.95, t: 0.56, b: 0.6, nt: 2.2, nb: 4 },
    { z: 2.6, y: 0.06, w: 1.05, t: 0.46, b: 0.5, nt: 2.4, nb: 4 },
    { z: 4.6, y: 0.06, w: 0.9, t: 0.36, b: 0.36, nt: 2.6, nb: 3 },
    { z: 6.0, y: 0.06, w: 0.34, t: 0.18, b: 0.2 },
    { z: 6.9, y: 0.06, w: 0.16, t: 0.06, b: 0.08 },
  ]);
  f.body([
    { z: -2.6, y: 0.44, w: 0.34, t: 0.34, b: 0.2 },
    { z: -1.4, y: 0.48, w: 0.36, t: 0.44, b: 0.2 },
    { z: 0.6, y: 0.45, w: 0.32, t: 0.32, b: 0.2 },
    { z: 3.4, y: 0.4, w: 0.18, t: 0.14, b: 0.2 },
  ], { seg: 22, lines: false });
  f.cockpit([
    { z: -5.55, y: 0.32, w: 0.05, t: 0.03, b: 0.05 },
    { z: -5.1, y: 0.4, w: 0.3, t: 0.28, b: 0.05 },
    { z: -4.2, y: 0.5, w: 0.45, t: 0.66, b: 0.05 },
    { z: -3.2, y: 0.53, w: 0.46, t: 0.68, b: 0.05 },
    { z: -2.3, y: 0.57, w: 0.38, t: 0.46, b: 0.05 },
    { z: -1.7, y: 0.64, w: 0.22, t: 0.26, b: 0.05 },
  ], { seats: [{ z: -3.65 }], frames: [-4.55, -2.75], tint: 0x4a3f28 });

  // Intakes and engine tunnels.
  f.duct([
    { z: -2.3, x: 0.98, y: -0.16, w: 0.34, t: 0.46, b: 0.46, n: 6 },
    { z: -0.6, x: 0.94, y: -0.14, w: 0.42, t: 0.52, b: 0.5, n: 5 },
    { z: 2.0, x: 0.84, y: -0.06, w: 0.56, t: 0.54, b: 0.54, n: 3.4 },
    { z: 4.2, x: 0.8, y: 0, w: 0.6, t: 0.57, b: 0.57, n: 2.2 },
    { z: 5.6, x: 0.78, y: 0.02, w: 0.55, n: 2 },
  ], { depth: 2.2, rake: ([x, y, z]) => [x, y, z < 0 ? z - (y + 0.16) * 0.85 * Math.min(1, -z / 2.3) : z], splitter: true });
  f.nozzle({ x: 0.78, y: 0.02, z: 5.55, r: 0.55, len: 0.95, exit: 0.84, petals: 18 });

  f.wing([
    { x: 0.5, y: 0.2, z: -4.1, c: 7.4, t: 0.03 },
    { x: 0.92, y: 0.2, z: -2.7, c: 6.0, t: 0.032 },
    { x: 1.4, y: 0.19, z: -0.95, c: 4.35, t: 0.042 },
    { x: 4.95, y: 0.08, z: 2.05, c: 1.45, t: 0.045 },
  ], { controls: [{ name: 'flaperon', from: 0.27, to: 0.6, hinge: 0.76 }, { name: 'aileron', from: 0.63, to: 0.94, hinge: 0.72 }] });
  rail(f, 5.06, 0.08, 1.15, 3.0);

  f.wing([
    { x: 0.98, y: 0.3, z: 2.7, c: 3.1, t: 0.045 },
    { x: 1.12, y: 0.72, z: 3.1, c: 2.6, t: 0.045 },
    { x: 1.78, y: 2.75, z: 4.75, c: 1.2, t: 0.042 },
  ], { kind: 'side', role: 'fin', controls: [{ name: 'rudder', from: 0.18, to: 0.8, hinge: 0.7 }] });
  f.slab([
    { x: 1.2, y: 0, z: 4.45, c: 2.35, t: 0.045 },
    { x: 3.35, y: -0.06, z: 6.0, c: 1.05, t: 0.04 },
  ], 'taileron', 5.7);

  f.probe([[0, -0.1, -7.35], [0, -0.1, -8.0]], [0.025, 0.012]);
  f.tipLights(5.12, 0.08, 1.9).light(0, 0.1, 6.95, 'white').light(0, 0.98, -0.6, 'beacon');
  Object.assign(f.plan.extra, {
    belt: 0, stripe: 0.22, soot: 4.9, sootWidth: [[-1.4, 1.4]],
    number: { z: -5.0, y: -0.06, size: 0.5 }, fin: { z: 5.0, y: 1.55, size: 0.52, slant: 0.45 },
    intake: { z: -1.75, y: -0.1, s: 0.17 }, mouth: { z: -6.05, y: -0.2, w: 1.15, h: 0.5, eye: [0.72, 0.62] }, chevron: -2.2,
  });
  return { wingtips: [new Vector3(-5.14, 0.08, 3.6), new Vector3(5.14, 0.08, 3.6)], belly: -0.7, finTop: 2.4 };
}
