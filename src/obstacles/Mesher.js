// Builds one merged geometry out of simple solids: boxes, beams, tubes, arches.
// Everything of one material in an obstacle ends up in a single draw call.
//
// Colours are per vertex. Texture coordinates are in metres divided by the tile size
// of the material, so bricks have the same size on every piece.
import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';

const a = new Vector3();
const b = new Vector3();
const n = new Vector3();
const ex = new Vector3();
const ey = new Vector3();
const ez = new Vector3();
const p = new Vector3();
const UP = new Vector3(0, 1, 0);
const SIDE = new Vector3(1, 0, 0);
const FRONT = new Vector3(0, 0, 1);

// [normal axis, sign, u axis, v axis] of each face of a box.
const FACES = [[0, 1, 2, 1], [0, -1, 2, 1], [1, 1, 0, 2], [1, -1, 0, 2], [2, 1, 0, 1], [2, -1, 0, 1]];

/** Growing typed arrays that are reused for one structure after another. */
class Scratch {
  constructor() {
    this.size = 4096;
    this.pos = new Float32Array(this.size * 3);
    this.nor = new Float32Array(this.size * 3);
    this.col = new Float32Array(this.size * 3);
    this.uv = new Float32Array(this.size * 2);
    this.idx = new Uint32Array(this.size * 3);
  }
  grow() {
    this.size *= 2;
    for (const k of ['pos', 'nor', 'col', 'uv', 'idx']) {
      const old = this[k];
      this[k] = new old.constructor(old.length * 2);
      this[k].set(old);
    }
  }
}

export class Mesher {
  constructor(tile = 1) {
    this.s = new Scratch();
    this.tile = tile;
    this.c = new Color(1, 1, 1);
    this.reset();
  }

  reset() {
    this.nv = 0;
    this.ni = 0;
    this.matrix = null;
    this.c.setRGB(1, 1, 1);
    return this;
  }

  get empty() {
    return this.ni === 0;
  }

  /** Colour for what comes next. */
  tint(color, gain = 1) {
    this.c.set(color).multiplyScalar(gain);
    return this;
  }

  vert(x, y, z, nx, ny, nz, u, v, shade = 1) {
    const s = this.s;
    const i = this.nv++;
    if (i >= s.size - 1) s.grow();
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = y;
    s.pos[i * 3 + 2] = z;
    s.nor[i * 3] = nx;
    s.nor[i * 3 + 1] = ny;
    s.nor[i * 3 + 2] = nz;
    s.col[i * 3] = this.c.r * shade;
    s.col[i * 3 + 1] = this.c.g * shade;
    s.col[i * 3 + 2] = this.c.b * shade;
    s.uv[i * 2] = u;
    s.uv[i * 2 + 1] = v;
    if (this.matrix) {
      p.set(x, y, z).applyMatrix4(this.matrix).toArray(s.pos, i * 3);
      p.set(nx, ny, nz).transformDirection(this.matrix).toArray(s.nor, i * 3);
    }
    return i;
  }

  face(i, j, k) {
    const s = this.s;
    while (this.ni + 3 > s.idx.length) s.grow();
    s.idx[this.ni++] = i;
    s.idx[this.ni++] = j;
    s.idx[this.ni++] = k;
  }

  /** Four corners, counter-clockwise from the front. Texture in metres along its edges. */
  quad(ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, { u = 0, v = 0, shade = 1, shadeTop = shade } = {}) {
    a.set(bx - ax, by - ay, bz - az);
    b.set(dx - ax, dy - ay, dz - az);
    n.crossVectors(a, b).normalize();
    const w = a.length() / this.tile;
    const h = b.length() / this.tile;
    u /= this.tile;
    v /= this.tile;
    const { x, y, z } = n;
    const i = this.vert(ax, ay, az, x, y, z, u, v, shade);
    this.vert(bx, by, bz, x, y, z, u + w, v, shade);
    this.vert(cx, cy, cz, x, y, z, u + w, v + h, shadeTop);
    this.vert(dx, dy, dz, x, y, z, u, v + h, shadeTop);
    this.face(i, i + 1, i + 2);
    this.face(i, i + 2, i + 3);
  }

  /** Box by centre and full size. `low` darkens its bottom, a cheap contact shadow. */
  box(cx, cy, cz, sx, sy, sz, { low = 1, x = SIDE, y = UP, z = null, taper = 1 } = {}) {
    ex.copy(x);
    ey.copy(y);
    if (z) ez.copy(z);
    else ez.crossVectors(ex, ey);
    const axes = [ex, ey, ez];
    const half = [sx / 2, sy / 2, sz / 2];
    const t = this.tile;
    for (const [w, sign, uAxis, vAxis] of FACES) {
      const N = axes[w];
      const U = axes[uAxis];
      const V = axes[vAxis];
      const first = this.nv;
      for (let k = 0; k < 4; k++) {
        const su = k === 0 || k === 3 ? -1 : 1;
        const sv = k < 2 ? -1 : 1;
        // Which end of the y axis this corner is on, for taper and shade.
        const top = w === 1 ? sign : vAxis === 1 ? sv : 0;
        const tp = top > 0 ? taper : 1;
        const du = su * half[uAxis] * tp;
        const dv = sv * half[vAxis] * (vAxis === 1 ? 1 : tp);
        const dn = sign * half[w] * (w === 1 ? 1 : tp);
        this.vert(
          cx + U.x * du + V.x * dv + N.x * dn,
          cy + U.y * du + V.y * dv + N.y * dn,
          cz + U.z * du + V.z * dv + N.z * dn,
          N.x * sign, N.y * sign, N.z * sign,
          ((uAxis === 0 ? cx : cz) + du) / t, ((vAxis === 1 ? cy : cz) + dv) / t,
          top < 0 ? low : 1,
        );
      }
      if (w === 2 ? sign > 0 : sign < 0) {
        this.face(first, first + 1, first + 2);
        this.face(first, first + 2, first + 3);
      } else {
        this.face(first, first + 2, first + 1);
        this.face(first, first + 3, first + 2);
      }
    }
    return this;
  }

  /** Square bar between two points, `w` wide and `h` high. */
  beam(ax, ay, az, bx, by, bz, w, h = w, opt) {
    a.set(bx - ax, by - ay, bz - az);
    const len = a.length();
    if (len < 1e-4) return this;
    a.divideScalar(len);
    const up = Math.abs(a.y) > 0.95 ? SIDE : UP;
    const z = new Vector3().crossVectors(a, up).normalize();
    const y = new Vector3().crossVectors(z, a);
    return this.box((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, len, h, w, { ...opt, x: a.clone(), y, z });
  }

  /**
   * Round tube along points [{x,y,z,r}], optionally bumpy.
   * `bump(angle, k, r)` returns the radius to use at that place.
   */
  tube(points, segs = 8, { bump = null, capStart = false, capEnd = false, shade = null } = {}) {
    const rows = points.length;
    const first = this.nv;
    let along = 0;
    // Carry the frame along the curve so the tube never twists.
    const side = new Vector3();
    const up = new Vector3();
    const dir = new Vector3();
    for (let k = 0; k < rows; k++) {
      const q = points[k];
      const prev = points[Math.max(0, k - 1)];
      const next = points[Math.min(rows - 1, k + 1)];
      dir.set(next.x - prev.x, next.y - prev.y, next.z - prev.z).normalize();
      if (k === 0) side.copy(Math.abs(dir.z) > 0.95 ? SIDE : FRONT);
      side.addScaledVector(dir, -side.dot(dir)).normalize();
      up.crossVectors(dir, side);
      if (k > 0) along += Math.hypot(q.x - prev.x, q.y - prev.y, q.z - prev.z);
      for (let s = 0; s <= segs; s++) {
        const t = ((s % segs) / segs) * Math.PI * 2;
        const cs = Math.cos(t);
        const sn = Math.sin(t);
        const nx = side.x * cs + up.x * sn;
        const ny = side.y * cs + up.y * sn;
        const nz = side.z * cs + up.z * sn;
        const r = bump ? bump(t, k, q.r) : q.r;
        this.vert(q.x + nx * r, q.y + ny * r, q.z + nz * r, nx, ny, nz, ((s / segs) * Math.max(1, Math.round((q.r * 6.28) / this.tile))), along / this.tile, shade ? shade(t, k) : 1);
      }
    }
    const w = segs + 1;
    for (let k = 0; k < rows - 1; k++) {
      for (let s = 0; s < segs; s++) {
        const i = first + k * w + s;
        this.face(i, i + 1, i + w + 1);
        this.face(i, i + w + 1, i + w);
      }
    }
    if (bump) this.smooth(first, w, rows, { wrap: true });
    if (capStart) this.fan(first, segs, true);
    if (capEnd) this.fan(first + (rows - 1) * w, segs, false);
    return this;
  }

  /** Closes a ring of vertices with a flat disc. */
  fan(ring, segs, flip) {
    const P = this.s.pos;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let s = 0; s < segs; s++) {
      x += P[(ring + s) * 3] / segs;
      y += P[(ring + s) * 3 + 1] / segs;
      z += P[(ring + s) * 3 + 2] / segs;
    }
    const m = this.matrix;
    this.matrix = null;
    a.fromArray(P, ring * 3).sub(p.set(x, y, z));
    b.fromArray(P, (ring + Math.floor(segs / 4)) * 3).sub(p);
    n.crossVectors(b, a).normalize();
    if (!flip) n.negate();
    const { x: nx, y: ny, z: nz } = n;
    const c = this.vert(x, y, z, nx, ny, nz, 0, 0);
    const start = this.nv;
    for (let s = 0; s <= segs; s++) {
      const i = (ring + s) * 3;
      const P2 = this.s.pos;
      this.vert(P2[i], P2[i + 1], P2[i + 2], nx, ny, nz, (P2[i] - x) / this.tile, (P2[i + 1] - y + P2[i + 2] - z) / this.tile);
    }
    for (let s = 0; s < segs; s++) flip ? this.face(c, start + s + 1, start + s) : this.face(c, start + s, start + s + 1);
    this.matrix = m;
  }

  /** Upright cylinder or cone. */
  cylinder(x, y0, y1, z, r0, r1 = r0, segs = 12, opt = {}) {
    return this.tube([{ x, y: y0, z, r: r0 }, { x, y: y1, z, r: r1 }], segs, { capStart: !opt.open, capEnd: !opt.open });
  }

  /**
   * Smooth sheet of (nu + 1) x (nv + 1) vertices from f(u, v, out) -> out {x,y,z,s?},
   * with u and v in 0..1. Used for rock faces and hulls.
   */
  sheet(nu, nv, f, { flip = false, scale = this.tile } = {}) {
    const first = this.nv;
    const o = { x: 0, y: 0, z: 0, s: 1 };
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        o.s = 1;
        f(i / nu, j / nv, o);
        this.vert(o.x, o.y, o.z, 0, 1, 0, (o.x + o.z) / scale, o.y / scale, o.s);
      }
    }
    const w = nu + 1;
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const q = first + j * w + i;
        if (flip) {
          this.face(q, q + w, q + 1);
          this.face(q + 1, q + w, q + w + 1);
        } else {
          this.face(q, q + 1, q + w);
          this.face(q + 1, q + w + 1, q + w);
        }
      }
    }
    this.smooth(first, w, nv + 1, { flip });
    return this;
  }

  /** Recomputes normals of a grid of vertices from its neighbours. */
  smooth(first, w, rows, { wrap = false, flip = false } = {}) {
    const { pos, nor } = this.s;
    const sign = flip ? -1 : 1;
    for (let j = 0; j < rows; j++) {
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(rows - 1, j + 1);
      for (let i = 0; i < w; i++) {
        const i0 = i > 0 ? i - 1 : wrap ? w - 2 : 0;
        const i1 = i < w - 1 ? i + 1 : wrap ? 1 : w - 1;
        a.fromArray(pos, (first + j * w + i1) * 3).sub(b.fromArray(pos, (first + j * w + i0) * 3));
        b.fromArray(pos, (first + j1 * w + i) * 3).sub(n.fromArray(pos, (first + j0 * w + i) * 3));
        n.crossVectors(a, b).multiplyScalar(sign);
        if (n.lengthSq() > 1e-10) n.normalize().toArray(nor, (first + j * w + i) * 3);
      }
    }
  }

  /** Copies what has been built into a geometry of its own. */
  finish() {
    const g = new BufferGeometry();
    const s = this.s;
    g.setAttribute('position', new BufferAttribute(s.pos.slice(0, this.nv * 3), 3));
    g.setAttribute('normal', new BufferAttribute(s.nor.slice(0, this.nv * 3), 3));
    g.setAttribute('color', new BufferAttribute(s.col.slice(0, this.nv * 3), 3));
    g.setAttribute('uv', new BufferAttribute(s.uv.slice(0, this.nv * 2), 2));
    g.setIndex(new BufferAttribute(this.nv < 65536 ? Uint16Array.from(s.idx.subarray(0, this.ni)) : s.idx.slice(0, this.ni), 1));
    g.computeBoundingSphere();
    this.reset();
    return g;
  }
}
