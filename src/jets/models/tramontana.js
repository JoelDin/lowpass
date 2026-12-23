import { Vector3 } from 'three';
import { rail } from './levante.js';

/** Tramontana: canard delta with a single tall fin and two engines side by side. */
export function tramontana(f) {
  f.body([
    { z: -6.7, y: -0.18, w: 0.02 },
    { z: -6.5, y: -0.17, w: 0.09 },
    { z: -5.9, y: -0.14, w: 0.23 },
    { z: -5.0, y: -0.09, w: 0.4, t: 0.38, b: 0.4 },
    { z: -3.9, y: -0.04, w: 0.53, t: 0.46, b: 0.54, nt: 2.6 },
    { z: -2.4, y: 0, w: 0.64, t: 0.52, b: 0.62, nt: 2.6 },
    { z: -0.4, y: 0.02, w: 0.86, t: 0.58, b: 0.62, nt: 2, nb: 2.8 },
    { z: 2.0, y: 0.03, w: 1.0, t: 0.55, b: 0.58, nt: 2, nb: 3.2 },
    { z: 4.2, y: 0.03, w: 0.96, t: 0.48, b: 0.48, nt: 2.2, nb: 3 },
    { z: 5.35, y: 0.03, w: 0.82, t: 0.4, b: 0.4, nt: 2.8, nb: 2.8 },
  ]);
  f.body([
    { z: -2.4, y: 0.4, w: 0.34, t: 0.34, b: 0.2 },
    { z: -1.2, y: 0.42, w: 0.36, t: 0.46, b: 0.2 },
    { z: 1.0, y: 0.42, w: 0.28, t: 0.4, b: 0.2 },
    { z: 4.6, y: 0.32, w: 0.1, t: 0.18, b: 0.2 },
  ], { seg: 22, lines: false });
  f.cockpit([
    { z: -5.05, y: 0.22, w: 0.05, t: 0.03, b: 0.05 },
    { z: -4.6, y: 0.31, w: 0.27, t: 0.26, b: 0.05 },
    { z: -3.8, y: 0.42, w: 0.41, t: 0.6, b: 0.05 },
    { z: -2.9, y: 0.47, w: 0.43, t: 0.62, b: 0.05 },
    { z: -2.1, y: 0.51, w: 0.35, t: 0.44, b: 0.05 },
    { z: -1.5, y: 0.58, w: 0.22, t: 0.27, b: 0.05 },
  ], { seats: [{ z: -3.3 }], frames: [-4.1], tint: 0x33404a });

  f.duct([
    { z: -2.15, x: 0.82, y: -0.1, w: 0.32, t: 0.42, b: 0.44, n: 2.3 },
    { z: -1.0, x: 0.82, y: -0.1, w: 0.4, t: 0.5, b: 0.5, n: 2.4 },
    { z: 0.8, x: 0.7, y: -0.06, w: 0.48, t: 0.5, b: 0.5, n: 2.8 },
    { z: 3.4, x: 0.5, y: 0, w: 0.5, t: 0.46, b: 0.46, n: 2.6 },
    { z: 5.3, x: 0.43, y: 0.03, w: 0.42, n: 2 },
  ], { depth: 1.8, rake: ([x, y, z]) => [x, y, z < 0 ? z - (y + 0.1) * 0.5 * Math.min(1, -z / 2) : z], splitter: true });
  // Half shock cones ahead of the intakes.
  f.body([
    { z: -2.75, x: 0.66, y: -0.1, w: 0.01 },
    { z: -2.1, x: 0.7, y: -0.1, w: 0.17 },
    { z: -1.3, x: 0.72, y: -0.1, w: 0.2 },
  ], { seg: 16, mirror: true, lines: false });
  f.nozzle({ x: 0.44, y: 0.03, z: 5.25, r: 0.41, len: 0.8, exit: 0.84, petals: 14 });

  f.wing([
    { x: 0.55, y: -0.18, z: -2.3, c: 6.95, t: 0.04 },
    { x: 1.2, y: -0.18, z: -1.05, c: 5.7, t: 0.04 },
    { x: 4.62, y: -0.26, z: 3.35, c: 1.0, t: 0.045 },
  ], { controls: [{ name: 'elevon', from: 0.14, to: 0.5, hinge: 0.84 }, { name: 'elevon', from: 0.53, to: 0.92, hinge: 0.78 }] });
  rail(f, 4.7, -0.26, 1.85, 2.7);
  f.slab([
    { x: 0.62, y: 0.3, z: -3.75, c: 1.55, t: 0.05 },
    { x: 2.25, y: 0.52, z: -2.25, c: 0.62, t: 0.045 },
  ], 'canard', -2.9, { role: 'canard' });
  f.wing([
    { x: 0, y: 0.45, z: 0.9, c: 4.5, t: 0.035 },
    { x: 0, y: 0.85, z: 2.1, c: 3.25, t: 0.05 },
    { x: 0, y: 3.05, z: 4.7, c: 1.1, t: 0.045 },
  ], { kind: 'side', role: 'fin', single: true, controls: [{ name: 'rudder', from: 0.2, to: 0.86, hinge: 0.72 }] });

  // Refuelling probe and pitot.
  f.probe([[0.2, 0.18, -4.9], [0.3, 0.44, -5.35], [0.31, 0.47, -5.95]], [0.05, 0.045, 0.03], 0x9a9da0);
  f.probe([[0, -0.18, -6.6], [0, -0.18, -7.15]], [0.022, 0.01]);
  f.tipLights(4.8, -0.26, 2.7).light(0, 3.0, 5.85, 'white').light(0, 0.9, 0.3, 'beacon');
  Object.assign(f.plan.extra, {
    belt: -0.04, stripe: 0.19, soot: 4.5, sootWidth: [[-0.9, 0.9]],
    number: { z: -4.35, y: -0.14, size: 0.42 }, fin: { z: 4.5, y: 1.6, size: 0.6, slant: 0.5 },
    intake: { z: -1.6, y: -0.06, s: 0.16 }, mouth: { z: -5.5, y: -0.24, w: 1.0, h: 0.4, eye: [0.5, 0.75] }, chevron: -1.6, wingMark: { s: 0.36, c: 0.56, size: 0.8 },
  });
  return { wingtips: [new Vector3(-4.78, -0.26, 4.3), new Vector3(4.78, -0.26, 4.3)], belly: -0.62, finTop: 2.8 };
}
