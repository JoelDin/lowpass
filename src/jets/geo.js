// Modelling kernel for the jets: lofts, airfoils and small solids that all return
// "triangle soups" (flat number arrays, 9 numbers per triangle). Working with soups keeps
// the modelling code trivial; `buildGeometry` welds, smooths, unwraps and bakes them at the end.
//
// Model space: metres, nose to -Z, Y up, X to the right wing.
import { BufferAttribute, BufferGeometry } from 'three';

const TAU = Math.PI * 2;

/** Monotone cubic interpolation of `ys` over `xs` (no overshoot, so fuselages never bulge). */
function monotone(xs, ys) {
  const n = xs.length;
  const slope = [];
  const tan = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) slope.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i] || 1e-9));
  tan[0] = slope[0] ?? 0;
  tan[n - 1] = slope[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const a = slope[i - 1];
    const b = slope[i];
    if (a * b <= 0) continue;
    const h0 = xs[i] - xs[i - 1];
    const h1 = xs[i + 1] - xs[i];
    const w0 = 2 * h1 + h0;
    const w1 = h1 + 2 * h0;
    tan[i] = (w0 + w1) / (w0 / a + w1 / b);
  }
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i] || 1e-9;
    const t = Math.min(1, Math.max(0, (x - xs[i]) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * tan[i] + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h * tan[i + 1];
  };
}

const pushTri = (out, a, b, c) => out.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);

/** Two triangles for a grid cell, dropping the degenerate ones at poles. */
function pushQuad(out, a, b, c, d) {
  const same = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]) < 1e-5;
  if (!same(a, b) && !same(b, c) && !same(a, c)) pushTri(out, a, b, c);
  if (!same(a, c) && !same(c, d) && !same(a, d)) pushTri(out, a, c, d);
}

function fan(out, ring, flip) {
  const c = [0, 0, 0];
  for (const p of ring) for (let k = 0; k < 3; k++) c[k] += p[k] / ring.length;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    if (flip) pushTri(out, c, b, a);
    else pushTri(out, c, a, b);
  }
}

const FIELDS = { x: 0, y: 0, w: 0.5, t: null, b: null, nt: null, nb: null, n: 2 };

/**
 * Interpolates fuselage stations. A station is a superellipse cross-section:
 * z position, x/y centre, w half width, t/b height above/below the centre and exponents
 * nt/nb (2 = ellipse, 4 = boxy, 1.3 = blended chine).
 */
export function sectionAt(stations) {
  const zs = stations.map((s) => s.z);
  const f = {};
  for (const key of Object.keys(FIELDS)) {
    f[key] = monotone(zs, stations.map((s) => {
      if (key === 't' || key === 'b') return s[key] ?? s.h ?? s.w;
      if (key === 'nt' || key === 'nb') return s[key] ?? s.n ?? 2;
      return s[key] ?? FIELDS[key];
    }));
  }
  return (z) => ({ z, x: f.x(z), y: f.y(z), w: f.w(z), t: f.t(z), b: f.b(z), nt: f.nt(z), nb: f.nb(z) });
}

function sectionPoint(s, a) {
  const c = Math.cos(a);
  const q = Math.sin(a);
  const n = q >= 0 ? s.nt : s.nb;
  const e = 2 / n;
  const px = Math.sign(c) * Math.pow(Math.abs(c) < 1e-9 ? 0 : Math.abs(c), e) * s.w;
  const py = Math.sign(q) * Math.pow(Math.abs(q) < 1e-9 ? 0 : Math.abs(q), e) * (q >= 0 ? s.t : s.b);
  return [s.x + px, s.y + py, s.z];
}

/**
 * Lofted body through stations ordered nose to tail.
 * arc: [from, to] angles for a partial shell (a canopy), whole ring by default.
 */
export function loft(stations, { seg = 32, sub = 4, front = true, back = true, arc = null, inward = false } = {}) {
  const at = sectionAt(stations);
  const rings = [];
  const [a0, a1] = arc ?? [0, TAU];
  for (let i = 0; i < stations.length - 1; i++) {
    const last = i === stations.length - 2;
    const steps = stations[i].sub ?? sub;
    for (let k = 0; k < steps + (last ? 1 : 0); k++) {
      const s = at(stations[i].z + ((stations[i + 1].z - stations[i].z) * k) / steps);
      const ring = [];
      for (let j = 0; j < (arc ? seg + 1 : seg); j++) ring.push(sectionPoint(s, a0 + ((a1 - a0) * j) / seg));
      rings.push(ring);
    }
  }
  const out = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const n = arc ? seg : rings[i].length;
    for (let j = 0; j < n; j++) {
      const k = arc ? j + 1 : (j + 1) % n;
      if (inward) pushQuad(out, rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]);
      else pushQuad(out, rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]);
    }
  }
  if (!arc && front && stations[0].w > 1e-3) fan(out, rings[0], !inward);
  if (!arc && back && stations.at(-1).w > 1e-3) fan(out, rings.at(-1), inward);
  return out;
}

/** Closed solid from the same ring in several places; winding is fixed from the signed volume. */
function solid(rings, capped = true) {
  const out = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const n = rings[i].length;
    for (let j = 0; j < n; j++) pushQuad(out, rings[i][j], rings[i + 1][j], rings[i + 1][(j + 1) % n], rings[i][(j + 1) % n]);
  }
  if (capped) {
    fan(out, rings[0], false);
    fan(out, rings.at(-1), true);
  }
  return volume(out) < 0 ? flip(out) : out;
}

export function volume(soup) {
  let v = 0;
  for (let i = 0; i < soup.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = soup.slice(i, i + 9);
    v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

export function flip(soup) {
  const out = soup.slice();
  for (let i = 0; i < out.length; i += 9) {
    for (let k = 0; k < 3; k++) {
      out[i + 3 + k] = soup[i + 6 + k];
      out[i + 6 + k] = soup[i + 3 + k];
    }
  }
  return out;
}

export function mirror(soup) {
  const out = flip(soup);
  for (let i = 0; i < out.length; i += 3) out[i] = -out[i];
  return out;
}

/** Moves every vertex through fn([x, y, z]) -> [x, y, z]. */
export function warp(soup, fn) {
  const out = new Array(soup.length);
  for (let i = 0; i < soup.length; i += 3) {
    const p = fn([soup[i], soup[i + 1], soup[i + 2]]);
    out[i] = p[0];
    out[i + 1] = p[1];
    out[i + 2] = p[2];
  }
  return out;
}

export const box = (cx, cy, cz, sx, sy, sz, taper = 1) => {
  const ring = (z, k) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [cx + (x * sx * k) / 2, cy + (y * sy * k) / 2, z]);
  return solid([ring(cz - sz / 2, taper), ring(cz + sz / 2, 1)]);
};

export function ellipsoid(cx, cy, cz, rx, ry, rz, seg = 14, rows = 9) {
  const rings = [];
  for (let i = 0; i <= rows; i++) {
    const a = (i / rows) * Math.PI;
    const ring = [];
    for (let j = 0; j < seg; j++) {
      const b = (j / seg) * TAU;
      ring.push([cx + Math.sin(a) * Math.cos(b) * rx, cy + Math.sin(a) * Math.sin(b) * ry, cz - Math.cos(a) * rz]);
    }
    rings.push(ring);
  }
  return solid(rings, false);
}

/** Round bar through a list of points. */
export function tube(points, r, seg = 6) {
  const rings = points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const t = norm(sub3(b, a));
    const side = norm(cross(t, Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(side, t);
    const rr = Array.isArray(r) ? r[i] : r;
    return Array.from({ length: seg }, (_, j) => {
      const c = Math.cos((j / seg) * TAU) * rr;
      const s = Math.sin((j / seg) * TAU) * rr;
      return [p[0] + side[0] * c + up[0] * s, p[1] + side[1] * c + up[1] * s, p[2] + side[2] * c + up[2] * s];
    });
  });
  return solid(rings);
}

/**
 * Angular body: stations { z, pts: [[x, y]…] } with the half profile from the top centre line
 * to the bottom centre line. Straight lines everywhere, use with a crease of a few degrees.
 */
export function facets(stations) {
  return solid(stations.map(({ z, pts }) => [
    ...pts.map(([x, y]) => [x, y, z]),
    ...pts.slice(1, -1).reverse().map(([x, y]) => [-x, y, z]),
  ]));
}

/** Flat plate extruded along Y from an outline [[x, z]…]; used by the faceted jet and small fairings. */
export function prism(outline, y0, y1) {
  return solid([outline.map(([x, z]) => [x, y0, z]), outline.map(([x, z]) => [x, y1, z])]);
}

export const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
const mix = (a, b, t) => a + (b - a) * t;

// Half thickness of a symmetric airfoil with a closed trailing edge, for a chord of 1 and thickness of 1.
const foil = (c) => 5 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);

// Flat-sided wedge for the faceted jet.
const wedge = (c) => (c < 0.34 ? c / 0.68 : c < 0.7 ? 0.5 - (c - 0.34) * 0.2 : (0.428 * (1 - c)) / 0.3);

/**
 * Wing, tailplane or fin.
 * sections: leading-edge points root to tip { x, y, z, c: chord, t: thickness/chord }.
 * controls: [{ name, from, to, hinge }] pieces cut out of the trailing edge (span 0..1, chord fraction).
 * Returns { soup, controls: [{ name, soup, pivot, axis }], outline: { le, te } }.
 */
export function wing(sections, { controls = [], chord = 9, sharp = false, tip = true, facet = false } = {}) {
  const list = sections.map((s) => ({ t: 0.05, ...s }));
  const a = list[0];
  const b = list.at(-1);
  // Thickness direction: square to both the span and the direction of flight.
  const spanDir = norm([b.x - a.x, b.y - a.y, 0]);
  const up = [-spanDir[1], spanDir[0], 0];
  const outline = { le: list.map((s) => [s.x, s.y, s.z]), te: list.map((s) => [s.x, s.y, s.z + s.c]) };

  if (tip) {
    // Rounded tip instead of a flat cut.
    const h = b.c * b.t * 0.5;
    list.push({ x: b.x + spanDir[0] * h * 0.7, y: b.y + spanDir[1] * h * 0.7, z: b.z + b.c * 0.012, c: b.c * 0.976, t: b.t * 0.72, extra: true });
    list.push({ x: b.x + spanDir[0] * h, y: b.y + spanDir[1] * h, z: b.z + b.c * 0.03, c: b.c * 0.94, t: b.t * 0.2, extra: true });
  }

  // Parameter of each section: 0..1 along the real span; the tip cap lives just beyond 1.
  const spanLen = [0];
  for (let i = 1; i < list.length; i++) spanLen.push(spanLen[i - 1] + Math.hypot(list[i].x - list[i - 1].x, list[i].y - list[i - 1].y));
  const total = spanLen[sections.length - 1];
  const params = spanLen.map((l) => l / total);

  const at = (s) => {
    let i = 0;
    while (i < params.length - 2 && s > params[i + 1]) i++;
    const f = Math.min(1, Math.max(0, (s - params[i]) / (params[i + 1] - params[i])));
    const p = list[i];
    const q = list[i + 1];
    return { x: mix(p.x, q.x, f), y: mix(p.y, q.y, f), z: mix(p.z, q.z, f), c: mix(p.c, q.c, f), t: mix(p.t, q.t, f) };
  };
  const pointAt = (s, c, side) => {
    const h = (facet ? wedge(c) : foil(sharp ? Math.min(1, c * 0.94 + 0.06 * Math.min(1, c * 6)) : c)) * s.t * s.c * side;
    return [s.x + up[0] * h, s.y + up[1] * h, s.z + s.c * c];
  };
  /** Closed ring around the airfoil between chord fractions c0 and c1. */
  const ring = (s, c0, c1) => {
    const top = [];
    const bottom = [];
    const stops = facet ? [c0, ...[0.34, 0.7].filter((c) => c > c0 + 0.02 && c < c1 - 0.02), c1] : null;
    for (let i = 0; i <= (stops ? stops.length - 1 : chord); i++) {
      const u = i / chord;
      // Denser near the leading edge, where the curvature is.
      const c = stops ? stops[i] : c0 + (c1 - c0) * (c0 === 0 ? 1 - Math.cos(u * Math.PI * 0.5) : u);
      top.push(pointAt(s, c, 1));
      if (i > 0 || c0 > 0) bottom.push(pointAt(s, c, -1));
    }
    if (c1 === 1) bottom.pop();
    return top.concat(bottom.reverse());
  };
  const piece = (s0, s1, c0, c1) => {
    const stops = [s0, ...params.filter((p) => p > s0 + 1e-4 && p < s1 - 1e-4), s1];
    const fine = [];
    for (let i = 0; i < stops.length - 1; i++) {
      const n = Math.max(1, Math.round((stops[i + 1] - stops[i]) * 9));
      for (let k = 0; k < n; k++) fine.push(mix(stops[i], stops[i + 1], k / n));
    }
    fine.push(s1);
    return solid(fine.map((s) => ring(at(s), c0, c1)));
  };

  const cuts = [...controls].sort((p, q) => p.from - q.from);
  const end = params.at(-1);
  let soup = [];
  let cursor = 0;
  for (const cut of cuts) {
    if (cut.from > cursor + 1e-4) soup = soup.concat(piece(cursor, cut.from, 0, 1));
    soup = soup.concat(piece(cut.from, cut.to, 0, cut.hinge));
    cursor = cut.to;
  }
  if (cursor < end - 1e-4) soup = soup.concat(piece(cursor, end, 0, 1));

  const moving = cuts.map((cut) => {
    const gap = 0.006 / total;
    const p = at(cut.from);
    const q = at(cut.to);
    const h = cut.hinge + 0.004;
    const pivot = [p.x, p.y, p.z + p.c * h];
    return {
      name: cut.name,
      soup: piece(cut.from + gap, cut.to - gap, h, 1),
      pivot,
      axis: norm(sub3([q.x, q.y, q.z + q.c * h], pivot)),
      outline: [[p.x, p.y, p.z + p.c * cut.hinge], [q.x, q.y, q.z + q.c * cut.hinge], [q.x, q.y, q.z + q.c], [p.x, p.y, p.z + p.c]],
    };
  });
  return { soup, controls: moving, outline };
}

// ---------------------------------------------------------------------------------------------
// Baking

/** Coarse voxel copy of a model, used to bake ambient occlusion into vertex colours. */
export class VoxelOcclusion {
  constructor(soups, cell = 0.15) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const s of soups) {
      for (let i = 0; i < s.length; i++) {
        const k = i % 3;
        if (s[i] < min[k]) min[k] = s[i];
        if (s[i] > max[k]) max[k] = s[i];
      }
    }
    this.cell = cell;
    this.min = min.map((v) => v - cell);
    this.dim = min.map((v, k) => Math.ceil((max[k] - v) / cell) + 3);
    this.grid = new Uint8Array(this.dim[0] * this.dim[1] * this.dim[2]);
    for (const s of soups) for (let i = 0; i < s.length; i += 9) this.#mark(s, i);
    // Fibonacci sphere of probe directions.
    this.dirs = Array.from({ length: 26 }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 26;
      const r = Math.sqrt(1 - y * y);
      return [Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r];
    });
  }

  #index(x, y, z) {
    const i = Math.floor((x - this.min[0]) / this.cell);
    const j = Math.floor((y - this.min[1]) / this.cell);
    const k = Math.floor((z - this.min[2]) / this.cell);
    if (i < 0 || j < 0 || k < 0 || i >= this.dim[0] || j >= this.dim[1] || k >= this.dim[2]) return -1;
    return (k * this.dim[1] + j) * this.dim[0] + i;
  }

  #mark(s, i) {
    const e1 = Math.hypot(s[i + 3] - s[i], s[i + 4] - s[i + 1], s[i + 5] - s[i + 2]);
    const e2 = Math.hypot(s[i + 6] - s[i], s[i + 7] - s[i + 1], s[i + 8] - s[i + 2]);
    const n = Math.max(1, Math.ceil((Math.max(e1, e2) / this.cell) * 1.5));
    for (let a = 0; a <= n; a++) {
      for (let b = 0; b <= n - a; b++) {
        const u = a / n;
        const v = b / n;
        const w = 1 - u - v;
        const id = this.#index(s[i] * w + s[i + 3] * u + s[i + 6] * v, s[i + 1] * w + s[i + 4] * u + s[i + 7] * v, s[i + 2] * w + s[i + 5] * u + s[i + 8] * v);
        if (id >= 0) this.grid[id] = 1;
      }
    }
  }

  /** 1 = open sky, towards 0 = buried. */
  at(px, py, pz, nx, ny, nz) {
    let open = 0;
    let weight = 0;
    for (const [dx, dy, dz] of this.dirs) {
      const c = dx * nx + dy * ny + dz * nz;
      if (c < 0.12) continue;
      weight += c;
      let light = 1;
      for (let t = this.cell * 1.7; t < 1.9; t *= 1.32) {
        const id = this.#index(px + nx * 0.12 + dx * t, py + ny * 0.12 + dy * t, pz + nz * 0.12 + dz * t);
        if (id >= 0 && this.grid[id]) {
          light = Math.min(1, t / 2.4);
          break;
        }
      }
      open += c * light;
    }
    return weight ? open / weight : 1;
  }
}

const CELL = 1.6e-4;
const pointKey = (x, y, z) => Math.round(x / CELL + 65536) + Math.round(y / CELL + 65536) * 131072 + Math.round(z / CELL + 65536) * 17179869184;

/**
 * Bakes parts into one indexed BufferGeometry.
 * part: { soup, crease (degrees), view: 'auto'|'plan'|'side', color: [r,g,b] | fn(x,y,z)->[r,g,b], petal: [cx, cy, z0, z1] }
 * unwrap(view, x, y, z) -> [u, v] projects into the skin's atlas (see skin.js).
 */
export function buildGeometry(parts, { unwrap = null, occlusion = null, origin = [0, 0, 0], petals = false } = {}) {
  const pos = [];
  const nrm = [];
  const uvs = [];
  const col = [];
  const pet = [];
  const index = [];

  for (const part of parts) {
    const s = part.soup;
    const tris = s.length / 9;
    const cosCrease = Math.cos(((part.crease ?? 38) * Math.PI) / 180);
    const face = new Float32Array(tris * 3);
    const corner = new Float32Array(tris * 3); // angle weights
    const around = new Map();
    const keys = new Array(tris * 3);
    for (let i = 0; i < tris; i++) {
      const o = i * 9;
      const e = [];
      for (let k = 0; k < 3; k++) {
        const p = o + k * 3;
        const q = o + ((k + 1) % 3) * 3;
        e.push(norm([s[q] - s[p], s[q + 1] - s[p + 1], s[q + 2] - s[p + 2]]));
      }
      const n = norm(cross([s[o + 3] - s[o], s[o + 4] - s[o + 1], s[o + 5] - s[o + 2]], [s[o + 6] - s[o], s[o + 7] - s[o + 1], s[o + 8] - s[o + 2]]));
      face.set(n, i * 3);
      for (let k = 0; k < 3; k++) {
        corner[i * 3 + k] = Math.acos(Math.min(1, Math.max(-1, -dot(e[k], e[(k + 2) % 3])))) || 1e-4;
        const key = pointKey(s[o + k * 3], s[o + k * 3 + 1], s[o + k * 3 + 2]);
        keys[i * 3 + k] = key;
        const at = around.get(key);
        if (at) at.push(i * 3 + k);
        else around.set(key, [i * 3 + k]);
      }
    }

    const made = new Map();
    for (let i = 0; i < tris; i++) {
      const fx = face[i * 3];
      const fy = face[i * 3 + 1];
      const fz = face[i * 3 + 2];
      if (fx === 0 && fy === 0 && fz === 0) continue;
      const plan = part.view === 'plan' || (part.view !== 'side' && Math.abs(fy) * 1.1 >= Math.abs(fx));
      const view = plan ? (fy >= 0 ? 0 : 1) : fx < 0 ? 2 : 3;
      for (let k = 0; k < 3; k++) {
        const c = i * 3 + k;
        let nx = 0;
        let ny = 0;
        let nz = 0;
        for (const other of around.get(keys[c])) {
          const f = other - (other % 3);
          if (face[f] * fx + face[f + 1] * fy + face[f + 2] * fz < cosCrease) continue;
          nx += face[f] * corner[other];
          ny += face[f + 1] * corner[other];
          nz += face[f + 2] * corner[other];
        }
        const l = Math.hypot(nx, ny, nz) || 1;
        nx /= l;
        ny /= l;
        nz /= l;
        const id = `${keys[c]}|${(nx * 60) | 0}|${(ny * 60) | 0}|${(nz * 60) | 0}|${view}`;
        let v = made.get(id);
        if (v === undefined) {
          v = pos.length / 3;
          made.set(id, v);
          const x = s[c * 3];
          const y = s[c * 3 + 1];
          const z = s[c * 3 + 2];
          pos.push(x - origin[0], y - origin[1], z - origin[2]);
          nrm.push(nx, ny, nz);
          if (unwrap) uvs.push(...unwrap(view, x, y, z));
          const base = typeof part.color === 'function' ? part.color(x, y, z) : part.color ?? [1, 1, 1];
          const ao = occlusion ? shade(occlusion.at(x, y, z, nx, ny, nz)) : 1;
          col.push(base[0] * ao, base[1] * ao, base[2] * ao);
          if (petals) {
            const p = part.petal;
            pet.push(p ? p[0] - origin[0] : 0, p ? p[1] - origin[1] : 0, p ? Math.min(1, Math.max(0, (z - p[2]) / (p[3] - p[2]))) : 0, part.hot ? 1 : 0);
          }
        }
        index.push(v);
      }
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  if (unwrap) geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  if (petals) geo.setAttribute('petal', new BufferAttribute(new Float32Array(pet), 4));
  geo.setIndex(pos.length / 3 > 65535 ? new BufferAttribute(new Uint32Array(index), 1) : new BufferAttribute(new Uint16Array(index), 1));
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

const shade = (open) => 0.3 + 0.7 * Math.pow(Math.min(1, open * 1.12), 1.25);
