import { Vector3 } from 'three';

/** Solano: racer with a needle cockpit pod slung between two huge engines and a bridge tail. */
export function solano(f) {
  const ex = 2.35;
  f.body([
    { z: -7.0, y: -0.1, w: 0.02 },
    { z: -6.7, y: -0.1, w: 0.08, t: 0.06, b: 0.07 },
    { z: -5.6, y: -0.06, w: 0.25, t: 0.18, b: 0.22, nt: 2, nb: 1.7 },
    { z: -4.0, y: 0, w: 0.44, t: 0.34, b: 0.4, nt: 2.2, nb: 1.7 },
    { z: -2.2, y: 0.04, w: 0.58, t: 0.44, b: 0.5, nt: 2.4, nb: 1.8 },
    { z: 0, y: 0.06, w: 0.62, t: 0.5, b: 0.5, nt: 2.2, nb: 1.9 },
    { z: 2.2, y: 0.08, w: 0.46, t: 0.46, b: 0.4 },
    { z: 4.2, y: 0.12, w: 0.22, t: 0.24, b: 0.22 },
    { z: 5.4, y: 0.14, w: 0.03 },
  ]);
  f.cockpit([
    { z: -4.1, y: 0.24, w: 0.05, t: 0.03, b: 0.05 },
    { z: -3.4, y: 0.33, w: 0.29, t: 0.3, b: 0.05 },
    { z: -2.4, y: 0.44, w: 0.41, t: 0.54, b: 0.05 },
    { z: -1.4, y: 0.49, w: 0.41, t: 0.56, b: 0.05 },
    { z: -0.2, y: 0.52, w: 0.3, t: 0.4, b: 0.05 },
    { z: 1.2, y: 0.52, w: 0.08, t: 0.1, b: 0.05 },
  ], { seats: [{ z: -1.9, helmet: 0xe0352c }], frames: [-2.75, -0.95], tint: 0x5b3a14 });

  // Engines: round intake with a spike, long polished barrel, huge exhaust.
  f.duct([
    { z: -2.9, x: ex, y: -0.05, w: 0.56 },
    { z: -2.6, x: ex, y: -0.05, w: 0.63 },
    { z: -1.0, x: ex, y: -0.05, w: 0.74 },
    { z: 1.4, x: ex, y: -0.03, w: 0.78 },
    { z: 3.6, x: ex, y: 0, w: 0.74 },
    { z: 5.0, x: ex, y: 0, w: 0.68 },
  ], { depth: 2.0, lip: 0.92, shrink: 0.6, seg: 32 });
  f.body([
    { z: -3.9, x: ex, y: -0.05, w: 0.01 },
    { z: -3.3, x: ex, y: -0.05, w: 0.13 },
    { z: -2.7, x: ex, y: -0.05, w: 0.27 },
    { z: -2.0, x: ex, y: -0.05, w: 0.34 },
    { z: -1.2, x: ex, y: -0.05, w: 0.33 },
  ], { seg: 22, mirror: true, lines: false });
  f.nozzle({ x: ex, y: 0, z: 4.95, r: 0.68, len: 1.0, exit: 0.86, petals: 20, tone: 0x8a7a6c });

  // Bridge wing between pod and engines, thin blades outside.
  f.wing([
    { x: 0.3, y: 0.06, z: -2.0, c: 5.0, t: 0.055 },
    { x: 1.0, y: 0.06, z: -0.7, c: 3.6, t: 0.06 },
    { x: 1.9, y: 0.02, z: -0.3, c: 3.4, t: 0.07 },
  ], { role: 'glove', tip: false });
  f.wing([
    { x: 2.85, y: -0.02, z: -0.9, c: 4.3, t: 0.045 },
    { x: 3.35, y: -0.05, z: 0.3, c: 3.1, t: 0.05 },
    { x: 4.95, y: -0.32, z: 2.6, c: 1.1, t: 0.05 },
  ], { controls: [{ name: 'elevon', from: 0.2, to: 0.9, hinge: 0.74 }] });
  // Tip blades pointing down.
  f.wing([
    { x: 4.95, y: -0.02, z: 2.5, c: 1.3, t: 0.05 },
    { x: 5.0, y: -0.85, z: 3.2, c: 0.7, t: 0.05 },
  ], { kind: 'side', role: 'strake' });
  // Fins lean inwards and carry the bridge tailplane.
  f.wing([
    { x: 2.3, y: 0.6, z: 2.0, c: 3.1, t: 0.045 },
    { x: 1.75, y: 2.55, z: 4.5, c: 1.45, t: 0.05 },
  ], { kind: 'side', role: 'fin', controls: [{ name: 'rudder', from: 0.12, to: 0.82, hinge: 0.72 }] });
  f.wing([
    { x: 0, y: 2.55, z: 4.2, c: 1.35, t: 0.07 },
    { x: 1.76, y: 2.55, z: 4.5, c: 1.45, t: 0.065 },
    { x: 2.35, y: 2.5, z: 4.95, c: 0.9, t: 0.06 },
  ], { role: 'bridge', controls: [{ name: 'elevator', from: 0.02, to: 0.7, hinge: 0.68 }] });
  f.wing([
    { x: 0, y: -0.2, z: 1.6, c: 2.2, t: 0.05 },
    { x: 0, y: -1.05, z: 3.0, c: 0.9, t: 0.05 },
  ], { kind: 'side', role: 'strake', single: true });

  f.probe([[0, -0.1, -6.9], [0, -0.1, -7.6]], [0.022, 0.01]);
  f.tipLights(5.02, -0.3, 2.8).light(0, 2.6, 5.55, 'white').light(0, 0.14, 5.4, 'beacon');
  Object.assign(f.plan.extra, {
    belt: -0.02, stripe: 0.16, soot: 4.3, sootWidth: [[-3.1, -1.6], [1.6, 3.1]], band: 2.6,
    number: { z: 1.6, y: 0, size: 0.72 }, fin: { z: 4.6, y: 1.55, size: 0.5, slant: 0.5 },
    intake: { z: -2.2, y: 0, s: 0.17 }, mouth: { z: -5.6, y: -0.1, w: 0.9, h: 0.26 }, chevron: -1.2, wingMark: { s: 0.4, c: 0.44, size: 0.5 },
  });
  return { wingtips: [new Vector3(-5.02, -0.35, 3.7), new Vector3(5.02, -0.35, 3.7)], belly: -0.75, finTop: 2.55 };
}
