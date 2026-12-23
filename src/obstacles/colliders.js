// Collision shapes as signed distance functions, in the local space of the obstacle
// they belong to (x across the river, y up, z towards the player).
//
// Distances make everything else simple: a sphere hits when the distance is below
// its radius, near misses are the distance itself, and fast movement is handled by
// marching along the path in steps that can never jump over a surface.
//
// Every shape has `dist(x, y, z, t)`, where `t` is how many seconds in the future to
// look (moving parts answer for where they will be), a bounding sphere (cx, cy, cz,
// br) and `part`, which tells apart the separate things in one obstacle (each needle
// of a slalom is its own near miss).
import { clamp } from '../core/rng.js';

const { abs, max, min, sqrt, sin, cos } = Math;

class Shape {
  constructor(cx, cy, cz, br, part = 0) {
    this.cx = cx;
    this.cy = cy;
    this.cz = cz;
    this.br = br;
    this.part = part;
  }
}

export class Sphere extends Shape {
  constructor(x, y, z, r, part) {
    super(x, y, z, r, part);
    this.r = r;
  }
  dist(x, y, z) {
    return Math.hypot(x - this.cx, y - this.cy, z - this.cz) - this.r;
  }
}

/** Rounded rod from a to b, with a radius at each end. */
export class Capsule extends Shape {
  constructor(ax, ay, az, bx, by, bz, ra, rb = ra, part = 0) {
    const len = Math.hypot(bx - ax, by - ay, bz - az);
    super((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, len / 2 + max(ra, rb), part);
    this.ax = ax;
    this.ay = ay;
    this.az = az;
    this.dx = bx - ax;
    this.dy = by - ay;
    this.dz = bz - az;
    this.inv = 1 / max(len * len, 1e-6);
    this.ra = ra;
    this.dr = rb - ra;
  }
  dist(x, y, z) {
    const px = x - this.ax;
    const py = y - this.ay;
    const pz = z - this.az;
    const t = clamp((px * this.dx + py * this.dy + pz * this.dz) * this.inv, 0, 1);
    const ex = px - this.dx * t;
    const ey = py - this.dy * t;
    const ez = pz - this.dz * t;
    return sqrt(ex * ex + ey * ey + ez * ez) - this.ra - this.dr * t;
  }
}

/** Box with half sizes, optionally turned: yaw about Y, then roll about its own Z. */
export class Box extends Shape {
  constructor(cx, cy, cz, hx, hy, hz, { yaw = 0, roll = 0, part = 0 } = {}) {
    super(cx, cy, cz, Math.hypot(hx, hy, hz), part);
    this.hx = hx;
    this.hy = hy;
    this.hz = hz;
    this.c = cos(yaw);
    this.s = sin(yaw);
    this.cr = cos(roll);
    this.sr = sin(roll);
  }
  dist(x, y, z) {
    x -= this.cx;
    y -= this.cy;
    z -= this.cz;
    const x1 = this.c * x - this.s * z;
    const qz = abs(this.s * x + this.c * z) - this.hz;
    const qx = abs(this.cr * x1 + this.sr * y) - this.hx;
    const qy = abs(-this.sr * x1 + this.cr * y) - this.hy;
    const ox = max(qx, 0);
    const oy = max(qy, 0);
    const oz = max(qz, 0);
    return sqrt(ox * ox + oy * oy + oz * oz) + min(max(qx, qy, qz), 0);
  }
}

/** Ellipsoid, for balloons and other smooth blobs. Slightly approximate far away. */
export class Ellipsoid extends Shape {
  constructor(x, y, z, rx, ry, rz, part) {
    super(x, y, z, max(rx, ry, rz), part);
    this.rx = rx;
    this.ry = ry;
    this.rz = rz;
  }
  dist(x, y, z) {
    x -= this.cx;
    y -= this.cy;
    z -= this.cz;
    const k0 = Math.hypot(x / this.rx, y / this.ry, z / this.rz);
    if (k0 < 1e-4) return -min(this.rx, this.ry, this.rz);
    const k1 = Math.hypot(x / (this.rx * this.rx), y / (this.ry * this.ry), z / (this.rz * this.rz));
    return (k0 * (k0 - 1)) / k1;
  }
}

/**
 * An opening in a wall: straight sides `half` metres from its middle and a round top.
 * `crown` is the highest point; `rise` is how much of that is curved (0 = flat lintel).
 * `bottom` closes it below (default: open down to the water).
 */
export class Opening {
  constructor({ x, half, crown, rise = half, bottom = -Infinity }) {
    this.x = x;
    this.half = half;
    this.crown = crown;
    this.rise = clamp(rise, 0, half);
    this.bottom = bottom;
    this.flat = this.rise < 0.01;
    // Circle through both springing points and the crown.
    this.r = this.flat ? 0 : (half * half + this.rise * this.rise) / (2 * this.rise);
    this.yc = this.flat ? crown : crown - this.r;
    this.spring = crown - this.rise;
  }
  /** Height of the ceiling at x (local to the wall). */
  top(x) {
    const u = min(abs(x - this.x), this.half);
    return this.flat ? this.crown : this.yc + sqrt(max(this.r * this.r - u * u, 0));
  }
  /** Negative inside the opening. */
  dist(x, y) {
    const u = abs(x - this.x);
    let d = u - this.half;
    if (this.flat) d = max(d, y - this.crown);
    else if (y > this.yc) d = max(d, sqrt(u * u + (y - this.yc) * (y - this.yc)) - this.r);
    if (this.bottom > -Infinity) d = max(d, this.bottom - y);
    return d;
  }
}

/** A thick wall across the canyon with openings cut through it: viaducts, dams. */
export class Wall extends Shape {
  constructor(x0, x1, y0, y1, z, halfThick, openings, part = 0) {
    super((x0 + x1) / 2, (y0 + y1) / 2, z, Math.hypot((x1 - x0) / 2, (y1 - y0) / 2, halfThick), part);
    this.hx = (x1 - x0) / 2;
    this.hy = (y1 - y0) / 2;
    this.hz = halfThick;
    this.openings = openings;
  }
  dist(x, y, z) {
    let d = max(abs(x - this.cx) - this.hx, abs(y - this.cy) - this.hy);
    for (let i = 0; i < this.openings.length; i++) d = max(d, -this.openings[i].dist(x, y));
    const w = abs(z - this.cz) - this.hz;
    return Math.hypot(max(d, 0), max(w, 0)) + min(max(d, w), 0);
  }
}

/** Rock roof over the river: a wall whose opening follows the bends of the canyon. */
export class Tunnel extends Shape {
  constructor({ z0, z1, top, outer, opening, center, part = 0 }) {
    const zm = (z0 + z1) / 2;
    super(center(zm), top / 2, zm, Math.hypot(outer * 1.3, top / 2, (z1 - z0) / 2), part);
    this.hz = (z1 - z0) / 2;
    this.top = top;
    this.outer = outer;
    this.opening = opening;
    this.center = center; // z -> x of the middle of the passage
  }
  dist(x, y, z) {
    const u = x - this.center(clamp(z, this.cz - this.hz, this.cz + this.hz));
    const d = max(abs(u) - this.outer, y - this.top, -this.opening.dist(u, y));
    const w = abs(z - this.cz) - this.hz;
    // The passage is slanted where it bends, so the true distance is a bit shorter.
    return (Math.hypot(max(d, 0), max(w, 0)) + min(max(d, w), 0)) * 0.9;
  }
}

/** Turning rotor in a plane facing the river: three tapered blades. */
export class Rotor extends Shape {
  constructor(x, y, z, length, { speed, phase = 0, root = 1, tip = 0.35, part = 0 }) {
    super(x, y, z, length + 1, part);
    this.length = length;
    this.speed = speed;
    this.angle = phase;
    this.root = root;
    this.tip = tip;
  }
  dist(x, y, z, t = 0) {
    x -= this.cx;
    y -= this.cy;
    z -= this.cz;
    const sector = (Math.PI * 2) / 3;
    // Turn the point into the frame of the closest blade.
    let a = Math.atan2(-x, y) - this.angle - this.speed * t;
    a -= Math.round(a / sector) * sector;
    const r = Math.hypot(x, y);
    const along = r * cos(a);
    const off = r * sin(a);
    const s = clamp(along / this.length, 0, 1);
    const e = along - s * this.length;
    return sqrt(e * e + off * off + z * z) - (this.root + (this.tip - this.root) * s);
  }
}

/** Another shape that is moved around by its owner: trains, cable cars, swinging loads. */
export class Mover extends Shape {
  constructor(shape, margin = 25) {
    // The margin keeps the bounds valid for predictions a couple of seconds ahead.
    super(shape.cx, shape.cy, shape.cz, shape.br + margin, shape.part);
    this.shape = shape;
    this.moveTo(0, 0);
  }
  moveTo(x, y, vx = 0, vy = 0) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.cx = this.shape.cx + x;
    this.cy = this.shape.cy + y;
  }
  dist(x, y, z, t = 0) {
    return this.shape.dist(x - this.x - this.vx * t, y - this.y - this.vy * t, z, t);
  }
}

/** Distance to the closest shape in a list, or `limit` when nothing is closer. */
export function closest(shapes, x, y, z, t = 0, limit = Infinity) {
  let best = limit;
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    const dx = x - s.cx;
    const dy = y - s.cy;
    const dz = z - s.cz;
    const reach = best + s.br;
    if (reach < 0 || dx * dx + dy * dy + dz * dz > reach * reach) continue;
    const d = s.dist(x, y, z, t);
    if (d < best) best = d;
  }
  return best;
}

/** Outward direction of a shape at a point, written into out {x,y,z}. */
export function gradient(shape, x, y, z, out) {
  const e = 0.08;
  const gx = shape.dist(x + e, y, z, 0) - shape.dist(x - e, y, z, 0);
  const gy = shape.dist(x, y + e, z, 0) - shape.dist(x, y - e, z, 0);
  const gz = shape.dist(x, y, z + e, 0) - shape.dist(x, y, z - e, 0);
  const len = Math.hypot(gx, gy, gz) || 1;
  out.x = gx / len;
  out.y = gy / len;
  out.z = gz / len;
  return out;
}
