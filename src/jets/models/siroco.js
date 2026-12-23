import { Vector3 } from 'three';

/** Siroco: heavy swing-wing striker with box intakes and one enormous fin. */
export function siroco(f) {
  f.body([
    { z: -7.2, y: -0.18, w: 0.02 },
    { z: -7.0, y: -0.18, w: 0.11 },
    { z: -6.4, y: -0.14, w: 0.3 },
    { z: -5.5, y: -0.08, w: 0.48, t: 0.44, b: 0.48 },
    { z: -4.4, y: -0.02, w: 0.62, t: 0.5, b: 0.62, nt: 2.8, nb: 2.4 },
    { z: -2.8, y: 0, w: 0.72, t: 0.56, b: 0.72, nt: 3, nb: 3 },
    { z: -0.8, y: 0.02, w: 1.0, t: 0.56, b: 0.68, nt: 3.4, nb: 5 },
    { z: 2.0, y: 0.03, w: 1.14, t: 0.54, b: 0.64, nt: 3.4, nb: 5 },
    { z: 4.2, y: 0.05, w: 1.08, t: 0.5, b: 0.54, nt: 3, nb: 4 },
    { z: 5.45, y: 0.05, w: 0.98, t: 0.44, b: 0.46, nt: 3, nb: 3 },
  ]);
  f.body([
    { z: -2.5, y: 0.45, w: 0.4, t: 0.42, b: 0.2 },
    { z: -1.0, y: 0.48, w: 0.42, t: 0.5, b: 0.2 },
    { z: 1.6, y: 0.48, w: 0.34, t: 0.42, b: 0.2 },
    { z: 4.8, y: 0.4, w: 0.16, t: 0.22, b: 0.2 },
  ], { seg: 22, lines: false });
  f.cockpit([
    { z: -5.75, y: 0.26, w: 0.05, t: 0.03, b: 0.05 },
    { z: -5.25, y: 0.35, w: 0.3, t: 0.28, b: 0.05 },
    { z: -4.4, y: 0.47, w: 0.46, t: 0.62, b: 0.05 },
    { z: -3.2, y: 0.55, w: 0.5, t: 0.66, b: 0.05 },
    { z: -2.2, y: 0.6, w: 0.42, t: 0.46, b: 0.05 },
    { z: -1.6, y: 0.66, w: 0.28, t: 0.3, b: 0.05 },
  ], { seats: [{ z: -4.2 }, { z: -3.0 }], frames: [-4.8, -3.55, -2.4], tint: 0x3a3c3a });

  f.duct([
    { z: -2.9, x: 1.06, y: -0.08, w: 0.34, t: 0.5, b: 0.5, n: 9 },
    { z: -1.2, x: 1.06, y: -0.08, w: 0.42, t: 0.54, b: 0.54, n: 7 },
    { z: 1.6, x: 0.86, y: -0.04, w: 0.52, t: 0.54, b: 0.54, n: 4 },
    { z: 4.2, x: 0.6, y: 0.02, w: 0.56, t: 0.54, b: 0.54, n: 2.6 },
    { z: 5.45, x: 0.52, y: 0.05, w: 0.5, n: 2 },
  ], { depth: 2.4, rake: ([x, y, z]) => [x, y, z < 0 ? z - (y + 0.1) * 0.75 * Math.min(1, -z / 2.9) : z], splitter: true });
  f.nozzle({ x: 0.52, y: 0.05, z: 5.4, r: 0.49, len: 0.8, exit: 0.86, petals: 14, tone: 0x7a7068 });

  // Fixed gloves that hide the roots of the moving wings.
  f.wing([
    { x: 0.6, y: 0.36, z: -3.4, c: 6.4, t: 0.045 },
    { x: 1.3, y: 0.36, z: -1.9, c: 4.5, t: 0.065 },
    { x: 2.15, y: 0.36, z: -0.25, c: 2.2, t: 0.11 },
  ], { role: 'glove' });
  const swing = f.swing([1.6, 0.36, 0.85], 0.72);
  f.wing([
    { x: 1.25, y: 0.36, z: -0.05, c: 1.95, t: 0.08 },
    { x: 2.1, y: 0.35, z: 0.1, c: 1.85, t: 0.08 },
    { x: 5.85, y: 0.22, z: 1.15, c: 0.92, t: 0.07 },
  ], { group: swing, controls: [{ name: 'flaperon', from: 0.27, to: 0.6, hinge: 0.74 }, { name: 'aileron', from: 0.63, to: 0.94, hinge: 0.74 }] });

  f.wing([
    { x: 0, y: 0.5, z: 1.3, c: 4.6, t: 0.035 },
    { x: 0, y: 1.05, z: 2.5, c: 3.45, t: 0.05 },
    { x: 0, y: 3.4, z: 5.15, c: 1.5, t: 0.045 },
  ], { kind: 'side', role: 'fin', single: true, controls: [{ name: 'rudder', from: 0.2, to: 0.76, hinge: 0.74 }] });
  f.slab([
    { x: 1.02, y: 0.02, z: 4.0, c: 2.45, t: 0.05 },
    { x: 3.2, y: -0.12, z: 5.9, c: 1.0, t: 0.045 },
  ], 'taileron', 5.2);
  // Ventral strakes.
  f.wing([
    { x: 0.8, y: -0.4, z: 3.4, c: 1.7, t: 0.04 },
    { x: 1.05, y: -0.95, z: 4.1, c: 0.9, t: 0.04 },
  ], { kind: 'side', role: 'strake' });

  f.probe([[0, -0.18, -7.1], [0, -0.18, -7.75]], [0.026, 0.012]);
  f.light(5.9, 0.22, 1.5, 'green', 1, 'swingR').light(-5.9, 0.22, 1.5, 'red', 1, 'swingL').light(0, 3.35, 6.7, 'white').light(0, 1.0, 0.5, 'beacon');
  f.light(1.42, 0.1, -2.2, 'strobe', 1.4).light(-1.42, 0.1, -2.2, 'strobe', 1.4);
  Object.assign(f.plan.extra, {
    belt: -0.02, stripe: 0.24, soot: 4.4, sootWidth: [[-1.1, 1.1]],
    number: { z: -0.4, y: -0.1, size: 0.62 }, fin: { z: 4.95, y: 1.9, size: 0.68, slant: 0.5 },
    intake: { z: -2.45, y: -0.05, s: 0.17 }, mouth: { z: -6.0, y: -0.24, w: 1.1, h: 0.5 }, chevron: -1.6, wingMark: { s: 0.5, c: 0.42, size: 0.6 },
  });
  return { tipJoints: ['swingL', 'swingR'], wingtips: [new Vector3(-5.9, 0.22, 2.0), new Vector3(5.9, 0.22, 2.0)], belly: -0.72, finTop: 3.1 };
}
