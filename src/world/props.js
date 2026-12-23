// Low-poly models for plants and stones, each with a near and a far version.
// Vertex colour w marks leaves: they sway, let light through and get a ragged outline.
import { BufferGeometry, Color, Float32BufferAttribute, IcosahedronGeometry, Vector3 } from 'three';
import { makeRng, noise2 } from '../core/rng.js';

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _n = new Vector3();
const _mix = new Color();

/** Collects coloured triangles. */
class Builder {
  constructor(seed) {
    this.rng = makeRng(seed);
    this.position = [];
    this.normal = [];
    this.color = [];
  }

  vertex(p, n, c, leaf) {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.color.push(c.r, c.g, c.b, leaf);
  }

  /** Flat triangle. One with no area is dropped: it has no normal. */
  tri(a, b, c, col, leaf = 0, colB = col, colC = col) {
    _n.copy(b).sub(a).cross(_c.copy(c).sub(a));
    if (_n.lengthSq() < 1e-8) return;
    _n.normalize();
    this.vertex(a, _n, col, leaf);
    this.vertex(b, _n, colB, leaf);
    this.vertex(c, _n, colC, leaf);
  }

  /** Tapered tube through points [x, y, z, radius]. */
  tube(points, sides, col, { ribs = 0, top = col } = {}) {
    const ring = (p, i) => {
      const a = (i / sides) * Math.PI * 2;
      const r = p[3] * (ribs && i % 2 ? 1 - ribs : 1);
      return new Vector3(p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r);
    };
    for (let k = 0; k < points.length - 1; k++) {
      const p = points[k];
      const q = points[k + 1];
      const cp = col.clone().lerp(top, k / (points.length - 1));
      const cq = col.clone().lerp(top, (k + 1) / (points.length - 1));
      for (let i = 0; i < sides; i++) {
        const a = ring(p, i);
        const b = ring(p, i + 1);
        const c = ring(q, i);
        const d = ring(q, i + 1);
        this.tri(a, c, b, cp, 0, cq, cp);
        this.tri(b, c, d, cp, 0, cq, cq);
      }
    }
    return this;
  }

  /** Lumpy ellipsoid. Dark underneath, light on top; normals lean away from `heart`. */
  blob(center, size, detail, dark, light, { leaf = 1, lump = 0.22, heart = center, flat = false } = {}) {
    const ico = new IcosahedronGeometry(1, detail);
    const p = ico.attributes.position;
    const seed = this.rng.int(1, 9999);
    const pts = [];
    for (let i = 0; i < p.count; i++) {
      _a.fromBufferAttribute(p, i).normalize();
      const k = 1 + noise2(_a.x * 1.9 + _a.y * 1.3 + 7, _a.z * 1.9 - _a.y * 1.1, seed) * lump;
      pts.push(new Vector3(center.x + _a.x * size.x * k, center.y + _a.y * size.y * k, center.z + _a.z * size.z * k));
    }
    for (let i = 0; i < pts.length; i += 3) {
      if (flat) {
        const g = 0.5 + 0.5 * noise2(i * 0.37, seed, 3);
        this.tri(pts[i], pts[i + 1], pts[i + 2], _mix.lerpColors(dark, light, g).clone(), leaf);
        continue;
      }
      for (let j = 0; j < 3; j++) {
        const q = pts[i + j];
        _b.copy(q).sub(center).divide(size).normalize();
        _n.copy(q).sub(heart).normalize().add(_b);
        // Under the crown the two directions can cancel out exactly.
        if (_n.lengthSq() < 1e-4) _n.copy(_b);
        _n.normalize();
        this.vertex(q, _n, _mix.lerpColors(dark, light, Math.min(1, Math.max(0, _b.y * 0.55 + 0.5))), leaf);
      }
    }
    ico.dispose();
    return this;
  }

  /** Boulder: a ball cut by random planes, with slightly softened facets. */
  boulder(size, detail, cuts, col) {
    const ico = new IcosahedronGeometry(1, detail);
    const p = ico.attributes.position;
    const planes = [];
    for (let i = 0; i < cuts; i++) {
      // Spread evenly (golden spiral), then shaken.
      const y = 1 - ((i + 0.5) / cuts) * 2;
      const a = i * 2.39996 + this.rng.range(-0.5, 0.5);
      const r = Math.sqrt(1 - y * y);
      planes.push({ n: new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), d: this.rng.range(0.62, 1) });
    }
    for (let i = 0; i < p.count; i++) {
      _a.fromBufferAttribute(p, i).normalize();
      let best = 9;
      let near = planes[0];
      for (const q of planes) {
        const dot = _a.dot(q.n);
        if (dot > 0.05 && q.d / dot < best) { best = q.d / dot; near = q; }
      }
      const shade = 0.78 + 0.22 * _a.y;
      _b.copy(_a).multiplyScalar(best).multiply(size);
      _n.copy(near.n).divide(size).normalize().addScaledVector(_a, 0.45).normalize();
      this.vertex(_b.setY(_b.y + size.y * 0.25), _n, _mix.copy(col).multiplyScalar(shade), 0);
    }
    ico.dispose();
    return this;
  }

  /** Drooping ring of needles, the storey of a conifer. */
  skirt(y, h, radius, spokes, dark, tip, turn, leaf = 0.6) {
    const top = new Vector3(0, y + h, 0);
    const pts = [];
    for (let i = 0; i < spokes * 2; i++) {
      const a = (i / (spokes * 2)) * Math.PI * 2 + turn;
      const long = i % 2 === 0;
      const r = radius * (long ? 1 + this.rng.range(-0.12, 0.12) : 0.62);
      pts.push(new Vector3(Math.cos(a) * r, y + (long ? -h * 0.14 : h * 0.16), Math.sin(a) * r));
    }
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const nrm = (p) => _n.set(p.x, radius * 0.75, p.z).normalize();
      this.vertex(top, _n.set((a.x + b.x) / 2, radius * 0.5, (a.z + b.z) / 2).normalize(), dark, leaf);
      this.vertex(b, nrm(b), i % 2 ? tip : _mix.lerpColors(dark, tip, 0.45), leaf);
      this.vertex(a, nrm(a), i % 2 ? _mix.lerpColors(dark, tip, 0.45) : tip, leaf);
    }
    return this;
  }

  build() {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.normal, 3));
    g.setAttribute('aColor', new Float32BufferAttribute(this.color, 4));
    return g;
  }
}

const hex = (h) => new Color(h);
const v3 = (x, y, z) => new Vector3(x, y, z);

function conifer(far, dark, tip, snow) {
  const b = new Builder(11);
  const D = hex(dark);
  const T = hex(tip);
  const S = snow ? hex(snow) : T;
  if (!far) b.tube([[0, -1, 0, 0.42], [0, 3.4, 0, 0.26]], 5, hex('#4a3626'));
  const storeys = far ? 3 : 7;
  for (let i = 0; i < storeys; i++) {
    const f = i / (storeys - 1);
    const radius = 3.0 * (1 - f) ** 0.85 + 0.55;
    const h = far ? 5 : 2.9;
    const y = 1.3 + f * (far ? 7.4 : 9.4);
    b.skirt(y, h, radius, far ? 4 : 8, D, S, i * 1.7);
  }
  return b.build();
}

function clumpTree(far, { trunk, height, dark, light, blobs, spread, size, squash, seed, tall = 1 }) {
  const b = new Builder(seed);
  const T = hex(trunk);
  const D = hex(dark);
  const L = hex(light);
  const lean = b.rng.range(-0.6, 0.6);
  const fork = [lean * 0.6, height * 0.62, 0.2];
  b.tube([[0, -1, 0, height * 0.05 + 0.1], [...fork, height * 0.032 + 0.05]], far ? 3 : 5, T);
  const heart = v3(lean, height, 0);
  for (let i = 0; i < blobs; i++) {
    const a = i * 2.4 + 0.4;
    const r = i === 0 ? 0 : spread * (0.75 + b.rng() * 0.4);
    const c = v3(lean + Math.cos(a) * r, height + (i === 0 ? size * 0.6 : b.rng.range(-0.75, 0.3) * size * tall), Math.sin(a) * r);
    const s = size * (far ? 1.15 : 1) * (i === 0 ? 1.1 : b.rng.range(0.62, 0.92));
    if (!far) b.tube([[...fork, height * 0.025], [c.x, c.y, c.z, 0.05]], 3, T);
    if (far && i > 1) continue;
    b.blob(c, v3(s, s * squash, s), far ? 0 : 1, D, L, { heart: v3(heart.x, heart.y - size, heart.z), lump: 0.35 });
  }
  return b.build();
}

function palm(far) {
  const b = new Builder(5);
  const bark = hex('#7d6a50');
  const H = 9;
  const bend = (f) => 1.9 * f * f;
  const pts = [0, 0.35, 0.7, 1].map((f) => [bend(f), f * H - 0.5, 0, 0.3 - 0.14 * f]);
  b.tube(far ? [pts[0], pts[3]] : pts, far ? 3 : 5, bark);
  const top = v3(bend(1), H - 0.5, 0);
  const D = hex('#1f5a18');
  const L = hex('#8cc63a');
  const fronds = far ? 6 : 11;
  const segs = far ? 2 : 4;
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + b.rng.range(-0.2, 0.2);
    const len = b.rng.range(3.4, 4.6);
    const lift = b.rng.range(0.5, 1.7);
    const at = (f, side) => {
      const w = 0.62 * Math.sin((f * 0.88 + 0.12) * Math.PI) * side;
      const r = len * f;
      return v3(top.x + Math.cos(a) * r - Math.sin(a) * w, top.y + lift * f * 2 - 3.6 * f * f - Math.abs(w) * 0.55, Math.sin(a) * r + Math.cos(a) * w);
    };
    for (let k = 0; k < segs; k++) {
      const f0 = k / segs;
      const f1 = (k + 1) / segs;
      const c0 = D.clone().lerp(L, f0);
      const c1 = D.clone().lerp(L, f1);
      for (const s of [-1, 1]) {
        b.tri(at(f0, 0), at(f1, 0), at(f0, s), c0, 0.7, c1, c0);
        b.tri(at(f1, 0), at(f1, s), at(f0, s), c1, 0.7, c1, c0);
      }
    }
  }
  return b.build();
}

function saguaro(far) {
  const b = new Builder(3);
  const G = hex('#3f6b34');
  const L = hex('#7fa04e');
  const n = far ? 5 : 10;
  const o = { ribs: far ? 0 : 0.24, top: L };
  b.tube([[0, -0.5, 0, 0.55], [0, 3, 0, 0.62], [0, 6.2, 0, 0.55], [0, 6.9, 0, 0.3], [0, 7.05, 0, 0.02]], n, G, o);
  const arm = (s, y, out, up) => b.tube([[0, y, 0, 0.3], [s * out * 0.6, y + 0.1, 0, 0.36], [s * out, y + 0.6, 0, 0.38], [s * out, y + up, 0, 0.36], [s * out, y + up + 0.4, 0, 0.04]], far ? 4 : 8, G, o);
  arm(1, 2.7, 1.5, 2.6);
  arm(-1, 3.5, 1.35, 1.9);
  return b.build();
}

function deadTree(far) {
  const b = new Builder(8);
  const C = hex('#ffffff');
  b.tube([[0, -1, 0, 0.42], [0.3, 3, 0.1, 0.3], [-0.1, 5.8, 0.3, 0.18], [0.5, 8.4, 0.1, 0.03]], far ? 3 : 5, C);
  for (let i = 0; i < (far ? 3 : 8); i++) {
    const y = 2.6 + i * (far ? 1.6 : 0.65);
    const a = i * 2.3;
    const l = 2.7 - i * 0.2;
    const x = Math.cos(a);
    const z = Math.sin(a);
    b.tube([[0.1, y, 0.1, 0.15], [x * l * 0.55, y + 0.7, z * l * 0.55, 0.09], [x * l, y + 2.1, z * l, 0.015]], 3, C);
  }
  return b.build();
}

function reeds(far) {
  const b = new Builder(21);
  const D = hex('#4d5a26');
  const L = hex('#ffffff');
  for (let i = 0; i < (far ? 5 : 15); i++) {
    const a = b.rng() * 6.28;
    const r = Math.sqrt(b.rng()) * 1.5;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = b.rng.range(1.1, 2.5);
    const w = far ? 0.24 : 0.1;
    const q = b.rng() * 6.28;
    const lx = b.rng.range(-0.5, 0.5);
    b.tri(v3(x - Math.cos(q) * w, -0.4, z - Math.sin(q) * w), v3(x + Math.cos(q) * w, -0.4, z + Math.sin(q) * w), v3(x + lx, h, z + lx * 0.5), D, 0.7, D, L);
  }
  return b.build();
}

const stone = (far, size, cuts, seed) => new Builder(seed).boulder(size, far ? 0 : 2, cuts, hex('#ffffff')).build();

function bush(far) {
  const b = new Builder(31);
  const D = hex('#5a5a5a');
  const L = hex('#ffffff');
  b.blob(v3(0, 0.5, 0), v3(1.4, 1.0, 1.3), far ? 0 : 1, D, L, { lump: 0.5 });
  if (!far) {
    b.blob(v3(1.1, 0.3, 0.5), v3(0.9, 0.7, 0.9), 0, D, L, { lump: 0.5 });
    b.blob(v3(-0.9, 0.3, -0.6), v3(0.8, 0.6, 0.8), 0, D, L, { lump: 0.5 });
  }
  return b.build();
}

const KINDS = {
  pine: (f) => conifer(f, '#1b3a24', '#5f8248'),
  snowpine: (f) => conifer(f, '#2f5a62', '#dfeefa', '#f2f8ff'),
  birch: (f) => clumpTree(f, { trunk: '#d9d4c8', height: 6.4, dark: '#5d7a1e', light: '#d3cf4a', blobs: 4, spread: 1.0, size: 1.7, squash: 1.35, seed: 4 }),
  broadleaf: (f) => clumpTree(f, { trunk: '#5b4a38', height: 6.8, dark: '#17481a', light: '#86b83a', blobs: 4, spread: 1.9, size: 3.0, squash: 0.85, seed: 9, tall: 1.25 }),
  blossom: (f) => clumpTree(f, { trunk: '#3d2a2c', height: 4.4, dark: '#c65a88', light: '#ffd0df', blobs: 4, spread: 1.9, size: 2.35, squash: 0.78, seed: 14 }),
  palm, saguaro, deadtree: deadTree, reed: reeds, bush,
  boulder: (f) => stone(f, v3(1.6, 1.2, 1.4), 17, 17),
  ice: (f) => stone(f, v3(2.6, 0.6, 2.1), 13, 27),
};
/** Kinds whose material needs the ragged leaf outline. */
export const LEAFY = new Set(['pine', 'birch', 'broadleaf', 'blossom', 'bush', 'snowpine']);

/** Lazily built, shared geometry: { near, far } per kind. */
export class PropLibrary {
  constructor() {
    this.cache = {};
  }

  get(kind) {
    return (this.cache[kind] ??= { near: KINDS[kind](false), far: KINDS[kind](true) });
  }

  dispose() {
    for (const { near, far } of Object.values(this.cache)) {
      near.dispose();
      far.dispose();
    }
    this.cache = {};
  }
}
