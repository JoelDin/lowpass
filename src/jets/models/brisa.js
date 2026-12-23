import { Vector3 } from 'three';

/** Brisa: light tandem trainer with straight wings and tip tanks. */
export function brisa(f) {
  f.body([
    { z: -5.35, y: -0.16, w: 0.02 },
    { z: -5.22, y: -0.16, w: 0.13 },
    { z: -4.85, y: -0.14, w: 0.26, t: 0.24, b: 0.26 },
    { z: -4.1, y: -0.1, w: 0.42, t: 0.38, b: 0.4 },
    { z: -3.2, y: -0.06, w: 0.54, t: 0.46, b: 0.52, nt: 2.5 },
    { z: -1.6, y: -0.04, w: 0.64, t: 0.5, b: 0.6, nt: 2.8, nb: 2.3 },
    { z: 0.2, y: 0, w: 0.68, t: 0.54, b: 0.62, nt: 2.4 },
    { z: 1.8, y: 0.03, w: 0.62, t: 0.54, b: 0.56 },
    { z: 3.4, y: 0.06, w: 0.49, t: 0.46, b: 0.46 },
    { z: 4.75, y: 0.08, w: 0.38, t: 0.38, b: 0.38 },
  ], { back: false });
  // Spine behind the canopy, running into the fin.
  f.body([
    { z: -0.6, y: 0.36, w: 0.3, t: 0.3, b: 0.2 },
    { z: 0.4, y: 0.4, w: 0.3, t: 0.38, b: 0.2 },
    { z: 1.8, y: 0.4, w: 0.2, t: 0.3, b: 0.2 },
    { z: 3.6, y: 0.4, w: 0.08, t: 0.16, b: 0.2 },
  ], { seg: 20, lines: false });
  f.cockpit([
    { z: -3.55, y: 0.36, w: 0.05, t: 0.02, b: 0.05 },
    { z: -3.2, y: 0.39, w: 0.27, t: 0.22, b: 0.05 },
    { z: -2.4, y: 0.44, w: 0.42, t: 0.56, b: 0.05 },
    { z: -1.3, y: 0.46, w: 0.44, t: 0.68, b: 0.05 },
    { z: -0.4, y: 0.48, w: 0.4, t: 0.58, b: 0.05 },
    { z: 0.45, y: 0.54, w: 0.24, t: 0.24, b: 0.05 },
  ], { seats: [{ z: -2.15, helmet: 0xf2efe6 }, { z: -0.95, helmet: 0xd8562c }], frames: [-1.55, -2.75], tint: 0x31424c });

  f.wing([
    { x: 0.45, y: -0.34, z: -1.1, c: 2.9, t: 0.09 },
    { x: 0.95, y: -0.32, z: -0.72, c: 2.35, t: 0.09 },
    { x: 4.3, y: -0.12, z: 0.18, c: 1.2, t: 0.085 },
  ], { controls: [{ name: 'aileron', from: 0.55, to: 0.93, hinge: 0.72 }] });
  // Tip tanks.
  f.body([
    { z: -1.35, x: 4.42, y: -0.12, w: 0.01 },
    { z: -1.15, x: 4.42, y: -0.12, w: 0.11 },
    { z: -0.5, x: 4.42, y: -0.12, w: 0.23 },
    { z: 0.6, x: 4.42, y: -0.12, w: 0.25 },
    { z: 1.6, x: 4.42, y: -0.1, w: 0.17 },
    { z: 2.35, x: 4.42, y: -0.08, w: 0.02 },
  ], { seg: 18, mirror: true });

  f.wing([
    { x: 0, y: 0.35, z: 2.0, c: 2.65, t: 0.05 },
    { x: 0, y: 0.72, z: 2.95, c: 1.85, t: 0.08 },
    { x: 0, y: 2.25, z: 4.05, c: 0.98, t: 0.075 },
  ], { kind: 'side', role: 'fin', single: true, controls: [{ name: 'rudder', from: 0.26, to: 0.93, hinge: 0.68 }] });
  f.wing([
    { x: 0.2, y: 0.24, z: 3.5, c: 1.5, t: 0.08 },
    { x: 1.95, y: 0.34, z: 4.15, c: 0.82, t: 0.075 },
  ], { role: 'tail', controls: [{ name: 'elevator', from: 0.12, to: 0.95, hinge: 0.64 }] });

  f.duct([
    { z: -1.15, x: 0.68, y: 0.02, w: 0.17, t: 0.3, b: 0.3, n: 3 },
    { z: -0.4, x: 0.66, y: 0.02, w: 0.2, t: 0.34, b: 0.34, n: 2.8 },
    { z: 0.9, x: 0.52, y: 0.02, w: 0.24, t: 0.32, b: 0.34, n: 2.4 },
    { z: 2.4, x: 0.36, y: 0.04, w: 0.16, t: 0.24, b: 0.24, n: 2 },
  ], { rake: ([x, y, z]) => [x, y, z - (y > 0 ? y : 0) * 0.5] });
  f.nozzle({ y: 0.08, z: 4.72, r: 0.375, len: 0.5, exit: 0.86, petals: 12 });

  f.probe([[0, -0.16, -5.3], [0, -0.16, -5.95]], [0.022, 0.012]);
  f.tipLights(4.68, -0.12, 0.4).light(0, 2.2, 5.05, 'white').light(0, -0.7, 0.4, 'beacon');
  Object.assign(f.plan.extra, {
    belt: -0.05, stripe: 0.17, soot: 4.2, sootWidth: [[-0.45, 0.45]],
    number: { z: -4.05, y: -0.08, size: 0.4 }, fin: { z: 4.05, y: 1.35, size: 0.42 },
    intake: { z: -0.45, y: 0.02, s: 0.13 }, mouth: { z: -4.4, y: -0.25, w: 0.8, h: 0.38 }, chevron: -1.7,
  });
  return { wingtips: [new Vector3(-4.62, -0.12, 1.6), new Vector3(4.62, -0.12, 1.6)], belly: -0.68, finTop: 2.1 };
}
