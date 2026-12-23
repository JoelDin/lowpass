import { Vector3 } from 'three';
import { box, prism } from '../geo.js';

/** Galerna: swept-wing jet of the fifties breathing through its nose. */
export function galerna(f) {
  f.duct([
    { z: -5.5, w: 0.5, n: 2 },
    { z: -5.3, w: 0.57 },
    { z: -4.6, w: 0.67, t: 0.68, b: 0.67 },
    { z: -3.2, w: 0.76, t: 0.74, b: 0.78 },
    { z: -1.2, w: 0.83, t: 0.78, b: 0.84 },
    { z: 1.0, w: 0.84, t: 0.8, b: 0.82 },
    { z: 3.0, w: 0.74, t: 0.74, b: 0.7 },
    { z: 4.6, w: 0.6, t: 0.62, b: 0.56 },
    { z: 5.3, y: 0.02, w: 0.53, t: 0.54, b: 0.5 },
  ], { depth: 2.4, lip: 0.9, shrink: 0.6, mirror: false, seg: 36 });
  // Shock cone inside the intake, on a vertical splitter.
  f.body([
    { z: -5.75, w: 0.01 },
    { z: -5.2, w: 0.13 },
    { z: -4.6, w: 0.21 },
    { z: -3.8, w: 0.2 },
  ], { seg: 20, lines: false });
  f.add(box(0, 0, -4.55, 0.035, 0.98, 1.2));
  // Dorsal spine.
  f.body([
    { z: -0.7, y: 0.62, w: 0.33, t: 0.4, b: 0.2 },
    { z: 0.3, y: 0.62, w: 0.33, t: 0.46, b: 0.2 },
    { z: 2.0, y: 0.58, w: 0.22, t: 0.42, b: 0.2 },
    { z: 4.2, y: 0.46, w: 0.09, t: 0.3, b: 0.2 },
  ], { seg: 20, lines: false });
  f.cockpit([
    { z: -3.35, y: 0.7, w: 0.05, t: 0.02, b: 0.05 },
    { z: -2.95, y: 0.71, w: 0.28, t: 0.3, b: 0.05 },
    { z: -2.2, y: 0.74, w: 0.4, t: 0.6, b: 0.05 },
    { z: -1.3, y: 0.77, w: 0.41, t: 0.6, b: 0.05 },
    { z: -0.4, y: 0.79, w: 0.33, t: 0.36, b: 0.05 },
    { z: 0.1, y: 0.84, w: 0.2, t: 0.18, b: 0.05 },
  ], { seats: [{ z: -1.75, helmet: 0xd9b23a, visor: 0x241a10 }], frames: [-2.5, -0.95], tint: 0x33454a });

  f.wing([
    { x: 0.5, y: -0.3, z: -1.9, c: 3.5, t: 0.085 },
    { x: 1.0, y: -0.28, z: -1.4, c: 2.85, t: 0.085 },
    { x: 4.75, y: -0.1, z: 1.75, c: 1.6, t: 0.08 },
  ], { controls: [{ name: 'aileron', from: 0.56, to: 0.93, hinge: 0.74 }] });
  // Wing fences.
  for (const [x, z, l] of [[2.2, -0.45, 1.7], [3.5, 0.65, 1.5]]) f.add(prism([[x - 0.014, z], [x + 0.014, z], [x + 0.014, z + l], [x - 0.014, z + l]], -0.24, 0.04), { mirror: true, view: 'side' });
  // Drop tanks on pylons.
  f.body([
    { z: -2.1, x: 2.75, y: -0.8, w: 0.01 },
    { z: -1.75, x: 2.75, y: -0.8, w: 0.16 },
    { z: -0.8, x: 2.75, y: -0.8, w: 0.29 },
    { z: 0.6, x: 2.75, y: -0.8, w: 0.29 },
    { z: 1.7, x: 2.75, y: -0.78, w: 0.14 },
    { z: 2.2, x: 2.75, y: -0.76, w: 0.02 },
  ], { seg: 20, mirror: true });
  f.add(prism([[2.71, -0.6], [2.79, -0.6], [2.79, 1.0], [2.71, 1.0]], -0.7, -0.2), { mirror: true, view: 'side' });
  f.add(prism([[2.35, 1.45], [3.15, 1.45], [3.1, 2.0], [2.4, 2.0]], -0.79, -0.765), { mirror: true });

  f.wing([
    { x: 0, y: 0.5, z: 1.7, c: 3.6, t: 0.06 },
    { x: 0, y: 1.0, z: 2.75, c: 2.45, t: 0.08 },
    { x: 0, y: 2.8, z: 4.4, c: 1.35, t: 0.075 },
  ], { kind: 'side', role: 'fin', single: true, controls: [{ name: 'rudder', from: 0.22, to: 0.94, hinge: 0.72 }] });
  f.wing([
    { x: 0.05, y: 1.18, z: 3.75, c: 1.6, t: 0.08 },
    { x: 2.0, y: 1.24, z: 5.0, c: 0.85, t: 0.075 },
  ], { role: 'tail', controls: [{ name: 'elevator', from: 0.1, to: 0.95, hinge: 0.66 }] });
  f.nozzle({ y: 0.02, z: 5.25, r: 0.52, len: 0.42, exit: 0.9, petals: 8, tone: 0x9a9288 });

  // Gun ports and pitot boom.
  for (const y of [-0.32, -0.46]) f.probe([[0.46, y, -4.6], [0.42, y * 1.02, -5.2]], [0.045, 0.045], 0x23262a).probe([[-0.46, y, -4.6], [-0.42, y * 1.02, -5.2]], [0.045, 0.045], 0x23262a);
  f.probe([[4.3, -0.12, 1.6], [4.3, -0.12, 0.35]], [0.02, 0.012]);
  f.tipLights(4.8, -0.1, 2.2).light(0, 2.75, 5.8, 'white').light(0, -0.9, 0, 'beacon');
  Object.assign(f.plan.extra, {
    belt: 0, stripe: 0.2, soot: 4.4, sootWidth: [[-0.55, 0.55]], band: 2.1, noseBand: 0.28,
    number: { z: -4.05, y: 0.02, size: 0.62 }, fin: { z: 4.55, y: 1.9, size: 0.5, slant: 0.45 },
    intake: null, mouth: { z: -4.75, y: -0.24, w: 1.15, h: 0.62, eye: [0.35, 1.0] }, chevron: -2.6, wingMark: { s: 0.62, c: 0.42, size: 0.62 },
  });
  return { wingtips: [new Vector3(-4.82, -0.1, 3.3), new Vector3(4.82, -0.1, 3.3)], belly: -0.95, finTop: 2.6 };
}
