import { Vector3 } from 'three';
import { rail } from './levante.js';

/** Ostro: forward-swept experimental with big canards, one engine and fins on twin booms. */
export function ostro(f) {
  f.body([
    { z: -6.9, y: -0.16, w: 0.02 },
    { z: -6.65, y: -0.16, w: 0.09, t: 0.07, b: 0.08 },
    { z: -5.9, y: -0.12, w: 0.27, t: 0.2, b: 0.22, nt: 1.8, nb: 1.8 },
    { z: -4.8, y: -0.07, w: 0.47, t: 0.36, b: 0.38, nt: 1.9, nb: 1.9 },
    { z: -3.5, y: -0.02, w: 0.6, t: 0.46, b: 0.52, nt: 2.3, nb: 2.1 },
    { z: -1.6, y: 0.02, w: 0.72, t: 0.54, b: 0.6, nt: 2.4, nb: 2.8 },
    { z: 0.8, y: 0.04, w: 0.86, t: 0.56, b: 0.58, nt: 2.2, nb: 3 },
    { z: 3.2, y: 0.06, w: 0.8, t: 0.56, b: 0.54, nt: 2.1, nb: 2.4 },
    { z: 5.3, y: 0.08, w: 0.58, t: 0.57, b: 0.56 },
  ], { back: false });
  f.body([
    { z: -2.4, y: 0.4, w: 0.32, t: 0.34, b: 0.2 },
    { z: -1.0, y: 0.44, w: 0.34, t: 0.42, b: 0.2 },
    { z: 1.4, y: 0.44, w: 0.28, t: 0.34, b: 0.2 },
    { z: 4.6, y: 0.5, w: 0.1, t: 0.16, b: 0.2 },
  ], { seg: 22, lines: false });
  f.cockpit([
    { z: -5.2, y: 0.18, w: 0.05, t: 0.03, b: 0.05 },
    { z: -4.7, y: 0.27, w: 0.28, t: 0.25, b: 0.05 },
    { z: -3.8, y: 0.39, w: 0.42, t: 0.58, b: 0.05 },
    { z: -2.9, y: 0.45, w: 0.42, t: 0.6, b: 0.05 },
    { z: -2.1, y: 0.5, w: 0.33, t: 0.42, b: 0.05 },
    { z: -1.4, y: 0.6, w: 0.2, t: 0.22, b: 0.05 },
  ], { seats: [{ z: -3.3, helmet: 0x20242a }], frames: [-4.2], tint: 0x5a4320 });

  f.duct([
    { z: -1.9, x: 0.86, y: -0.12, w: 0.28, t: 0.4, b: 0.4, n: 4 },
    { z: -0.6, x: 0.84, y: -0.1, w: 0.36, t: 0.44, b: 0.46, n: 3.6 },
    { z: 1.6, x: 0.62, y: -0.02, w: 0.42, t: 0.44, b: 0.5, n: 3 },
    { z: 4.0, x: 0.3, y: 0.06, w: 0.38, t: 0.4, b: 0.48, n: 2.2 },
  ], { depth: 1.7, rake: ([x, y, z]) => [x, y, z < 0 ? z + (y + 0.1) * 0.6 * Math.min(1, -z / 1.9) : z], splitter: true });
  f.nozzle({ y: 0.08, z: 5.25, r: 0.565, len: 0.95, exit: 0.84, petals: 18 });

  // The forward-swept wing grows out of a long strake.
  f.wing([
    { x: 0.55, y: 0.12, z: -2.6, c: 6.9, t: 0.03 },
    { x: 1.25, y: 0.12, z: 0.35, c: 3.75, t: 0.045 },
    { x: 4.85, y: 0.26, z: -1.35, c: 1.35, t: 0.045 },
  ], { controls: [{ name: 'flaperon', from: 0.3, to: 0.6, hinge: 0.76 }, { name: 'aileron', from: 0.63, to: 0.92, hinge: 0.74 }] });
  rail(f, 4.94, 0.26, -2.15, 2.6);
  f.slab([
    { x: 0.6, y: 0.22, z: -4.0, c: 1.9, t: 0.05 },
    { x: 2.55, y: 0.36, z: -2.95, c: 0.8, t: 0.045 },
  ], 'canard', -2.9, { role: 'canard' });

  // Tail booms with outward fins and small tailplanes.
  f.body([
    { z: 1.8, x: 1.16, y: 0.08, w: 0.05, t: 0.04, b: 0.04 },
    { z: 3.0, x: 1.18, y: 0.08, w: 0.2, t: 0.17, b: 0.17, n: 2.6 },
    { z: 5.4, x: 1.2, y: 0.1, w: 0.18, t: 0.16, b: 0.16, n: 2.6 },
    { z: 6.9, x: 1.2, y: 0.12, w: 0.03 },
  ], { seg: 18, mirror: true });
  f.wing([
    { x: 0.5, y: 0.1, z: 2.6, c: 2.7, t: 0.04 },
    { x: 1.15, y: 0.09, z: 3.2, c: 2.4, t: 0.045 },
  ], { role: 'glove', tip: false });
  f.wing([
    { x: 1.2, y: 0.12, z: 3.5, c: 2.55, t: 0.05 },
    { x: 1.92, y: 2.3, z: 5.45, c: 1.0, t: 0.045 },
  ], { kind: 'side', role: 'fin', controls: [{ name: 'rudder', from: 0.12, to: 0.86, hinge: 0.7 }] });
  f.slab([
    { x: 1.32, y: 0.08, z: 4.9, c: 1.5, t: 0.05 },
    { x: 2.9, y: 0.0, z: 5.95, c: 0.7, t: 0.045 },
  ], 'taileron', 5.7);

  f.probe([[0, -0.16, -6.8], [0, -0.16, -7.7]], [0.024, 0.01], 0xc93a2c);
  f.tipLights(5.02, 0.26, -1.4).light(1.2, 0.12, 6.9, 'white').light(-1.2, 0.12, 6.9, 'white').light(0, 0.9, -0.6, 'beacon');
  Object.assign(f.plan.extra, {
    belt: -0.02, stripe: 0.19, soot: 4.6, sootWidth: [[-0.62, 0.62]],
    number: { z: -0.7, y: -0.1, size: 0.52 }, fin: { z: 5.05, y: 1.2, size: 0.46, slant: 0.5 },
    intake: { z: -1.5, y: -0.08, s: 0.14 }, mouth: { z: -5.7, y: -0.2, w: 1.0, h: 0.36 }, chevron: -2.4, wingMark: { s: 0.52, c: 0.42, size: 0.62 },
  });
  return { wingtips: [new Vector3(-5.02, 0.26, 0.2), new Vector3(5.02, 0.26, 0.2)], belly: -0.62, finTop: 2.1 };
}
