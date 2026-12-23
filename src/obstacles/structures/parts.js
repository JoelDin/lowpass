// Pieces used by several structures: arches, lattice steel, railings, foam, rubble.
import { Color } from 'three';
import { noise2, clamp } from '../../core/rng.js';
import { Box, Capsule, Opening } from '../colliders.js';

export const WHITE = new Color(0.86, 0.85, 0.82);
export const RED = new Color(0.62, 0.07, 0.045);
export const DARK = new Color(0.05, 0.052, 0.058);
export const ASPHALT = new Color(0.085, 0.085, 0.09);
export const WARM = new Color(4.2, 2.5, 1.1);
export const WARN = new Color(5, 0.35, 0.18);

/** Paints for steel and machines, linear colours. */
export const PAINTS = {
  orange: new Color(0.78, 0.13, 0.04),
  red: new Color(0.66, 0.06, 0.045),
  yellow: new Color(0.8, 0.43, 0.04),
  teal: new Color(0.07, 0.36, 0.38),
  green: new Color(0.12, 0.3, 0.16),
  blue: new Color(0.07, 0.2, 0.5),
  rust: new Color(0.4, 0.15, 0.06),
  cream: new Color(0.72, 0.64, 0.48),
};

const tmp = new Color();
export const mix = (a, b, t) => new Color().copy(a).lerp(b, t);
export const stoneColor = (pal) => mix(pal.rock, tmp.setRGB(0.62, 0.52, 0.38), 0.62).multiplyScalar(1.15);
export const concreteColor = (pal) => mix(pal.rock, tmp.setRGB(0.5, 0.49, 0.46), 0.8);

/** Cheap 3D-looking noise in about [-1, 1], from three flat ones. */
export function lump(x, y, z, seed) {
  return (noise2(x + 0.31 * y, z, seed) + noise2(y, x - 0.27 * z, seed + 7) + noise2(z + 0.4 * x, y, seed + 13)) * 0.58;
}

/** Two octaves of lump, shifted to [0, 1]. */
export function crag(x, y, z, seed) {
  return clamp(0.5 + lump(x, y, z, seed) * 0.42 + lump(x * 2.7, y * 2.7, z * 2.7, seed + 31) * 0.2, 0, 1);
}

/**
 * Arch opening at x that leaves room for a box of needW x needH, standing on
 * `floor` metres above the water.
 */
export function archFor(x, span, needW, needH, { roundness = 1, floor = 3.5, extra = 0 } = {}) {
  const half = span / 2;
  const probe = new Opening({ x, half, crown: 0, rise: half * roundness });
  const drop = -probe.top(x + needW / 2);
  return new Opening({ x, half, crown: floor + needH + drop + extra, rise: half * roundness });
}

/** Foam around something round (or a box, with rx/rz) standing in the water. */
export function foamRing(m, x, z, rx, rz = rx, width = 5, stretch = 1.6, detail = 1) {
  const segs = 26;
  const first = m.nv;
  const len = (Math.PI * (rx + rz) + width * 2) * detail;
  for (let i = 0; i <= segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    // Rounded square, so it hugs square piers too.
    const k = Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(s), 4), -0.25);
    const tail = s > 0 ? stretch : 1; // the current drags it towards the player
    m.vert(x + c * k * (rx - 0.6), 0.32, z + s * k * (rz - 0.6), 0, 1, 0, 0, (i / segs) * len);
    m.vert(x + c * k * (rx + width), 0.32, z + s * k * (rz + width * tail), 0, 1, 0, 1, (i / segs) * len);
  }
  for (let i = 0; i < segs; i++) {
    const q = first + i * 2;
    m.face(q, q + 2, q + 1);
    m.face(q + 1, q + 2, q + 3);
  }
}

/**
 * Lattice girder between two points: four chords with zig-zag bracing.
 * w is the depth along z (or x for upright ones), h the other side.
 */
export function lattice(m, ax, ay, az, bx, by, bz, w, h, { bar = 0.35, panel = 5, endW = w, endH = h } = {}) {
  const len = Math.hypot(bx - ax, by - ay, bz - az);
  const upright = Math.abs(by - ay) > len * 0.8;
  const count = Math.max(1, Math.round(len / panel));
  // Corner k of the section at fraction t.
  const at = (k, t) => {
    const cw = ((k & 1 ? 1 : -1) * (w + (endW - w) * t)) / 2;
    const ch = ((k & 2 ? 1 : -1) * (h + (endH - h) * t)) / 2;
    const x = ax + (bx - ax) * t;
    const y = ay + (by - ay) * t;
    const z = az + (bz - az) * t;
    return upright ? [x + ch, y, z + cw] : [x, y + ch, z + cw];
  };
  for (let k = 0; k < 4; k++) m.beam(...at(k, 0), ...at(k, 1), bar * 1.35);
  const sides = [[0, 1], [2, 3], [0, 2], [1, 3]];
  for (let i = 0; i < count; i++) {
    const t0 = i / count;
    const t1 = (i + 1) / count;
    for (const [p, q] of sides) {
      const [s, e] = i % 2 ? [p, q] : [q, p];
      m.beam(...at(s, t0), ...at(e, t1), bar * 0.8);
      m.beam(...at(p, t1), ...at(q, t1), bar * 0.8);
    }
  }
}

/** Posts and two rails along x at height y. */
export function railing(m, x0, x1, y, z, { step = 3, height = 1.2, bar = 0.12 } = {}) {
  m.box((x0 + x1) / 2, y + height, z, x1 - x0, bar * 1.4, bar * 1.6);
  m.box((x0 + x1) / 2, y + height * 0.55, z, x1 - x0, bar, bar);
  const n = Math.floor((x1 - x0) / step);
  for (let i = 0; i <= n; i++) m.box(x0 + (i * (x1 - x0)) / Math.max(1, n), y + height / 2, z, bar, height, bar);
}

/** Street lamp with an arm over the road. Adds its light to `lamps`. */
export function streetLamp(m, glow, lamps, x, y, z, reach, height = 6.5) {
  m.box(x, y + height / 2, z, 0.2, height, 0.2);
  m.beam(x, y + height, z, x, y + height + 0.3, z + reach, 0.16);
  glow.tint(WARM);
  glow.box(x, y + height + 0.12, z + reach, 0.35, 0.14, 0.9);
  lamps.push({ x, y: y + height, z: z + reach, size: 5, color: 0xffb867, blink: 0 });
}

/** A heap of broken rock: squashed lumpy balls. Only decoration, low over the water. */
export function rubble(m, x, y, z, radius, count, rng, color = 0xffffff) {
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * radius;
    const s = rng.range(0.12, 0.34) * radius;
    m.tint(color, rng.range(0.8, 1.1));
    boulder(m, x + Math.cos(a) * r, y, z + Math.sin(a) * r, s, Math.floor(rng() * 1e6), 0.75);
  }
}

/** Lumpy rock ball. The surface stays between 0.9 r and 1.25 r. */
export function boulder(m, x, y, z, r, seed, squash = 1, segs = 9) {
  const rows = Math.max(5, Math.round(segs * 0.7));
  const pts = [];
  for (let k = 0; k <= rows; k++) {
    const t = (k / rows) * Math.PI;
    pts.push({ x, y: y - Math.cos(t) * r * squash * 1.08, z, r: Math.max(0.02, Math.sin(t) * r) });
  }
  m.tube(pts, segs, { bump: (t, k, q) => q * (0.9 + 0.35 * crag(Math.cos(t) * 1.7, k * 0.45, Math.sin(t) * 1.7, seed)) });
}

/** Chain of rods along points [{x,y,z,r}], a bit thinner than what you see. */
export function rodsAlong(points, shrink = 0.93, part = 0) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    out.push(new Capsule(a.x, a.y, a.z, b.x, b.y, b.z, a.r * shrink, b.r * shrink, part));
  }
  return out;
}

/** Box collider from full sizes. */
export const boxShape = (cx, cy, cz, sx, sy, sz, opt) => new Box(cx, cy, cz, sx / 2, sy / 2, sz / 2, opt);

/** Bush: a few leafy balls, lighter on top. Goes to the leaf material. */
export function tuft(m, x, y, z, size, color, rng) {
  const n = size > 2.4 ? 4 : 3;
  for (let i = 0; i < n; i++) {
    const s = size * rng.range(0.32, 0.6);
    m.tint(color, rng.range(0.55, 1.05));
    const pts = [];
    const cx = x + rng.range(-0.55, 0.55) * size;
    const cz = z + rng.range(-0.55, 0.55) * size;
    for (let k = 0; k <= 5; k++) {
      const t = (k / 5) * Math.PI;
      pts.push({ x: cx, y: y + s * 0.3 - Math.cos(t) * s * 0.85, z: cz, r: Math.max(0.02, Math.sin(t) * s) });
    }
    const seed = Math.floor(rng() * 1e6);
    m.tube(pts, 8, {
      bump: (t, k, r) => r * (0.8 + 0.5 * crag(Math.cos(t) * 2, k * 0.9, Math.sin(t) * 2, seed)),
      shade: (t, k) => 0.5 + k * 0.13,
    });
  }
}
