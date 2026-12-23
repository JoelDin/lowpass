// The place where an obstacle stands: a local frame turned to face down the canyon,
// and measurements of the real terrain there, so structures fit wall to wall.
//
// Local axes: x to the right across the river, y up from the water, z towards the
// player (the jet flies to -z). Origin on the river's centre line.
import { clamp } from '../core/rng.js';

const MAX_REACH = 240;

export class Site {
  constructor(canyon, d) {
    this.canyon = canyon;
    this.d = d;
    this.x = canyon.centerX(d);
    this.z = -d;
    this.heading = canyon.heading(d);
    this.cos = Math.cos(this.heading);
    this.sin = Math.sin(this.heading);
    this.rim = canyon.rimHeight(d);
  }

  worldX(lx, lz) {
    return this.x + this.cos * lx - this.sin * lz;
  }

  worldZ(lx, lz) {
    return this.z + this.sin * lx + this.cos * lz;
  }

  localX(x, z) {
    return this.cos * (x - this.x) + this.sin * (z - this.z);
  }

  localZ(x, z) {
    return -this.sin * (x - this.x) + this.cos * (z - this.z);
  }

  /** Terrain height at a local point (negative on the river bed). */
  ground(lx, lz = 0) {
    return this.canyon.height(this.worldX(lx, lz), this.worldZ(lx, lz));
  }

  /** Local x of the river's middle at a local z: the canyon bends under long obstacles. */
  center(lz) {
    if (lz === 0) return 0;
    // Find the point of the centre line whose local z is lz (two Newton steps).
    let d = this.d - lz * this.cos;
    for (let i = 0; i < 2; i++) d += this.localZ(this.canyon.centerX(d), -d) - lz;
    return this.localX(this.canyon.centerX(d), -d);
  }

  /** Local x where the ground first reaches height `y`, going to side -1 or 1. */
  reach(side, y, lz = 0, from = this.center(lz)) {
    let far = 0;
    while (far < MAX_REACH && this.ground(from + side * far, lz) < y) far += 4;
    let near = Math.max(0, far - 4);
    for (let i = 0; i < 3; i++) {
      const mid = (near + far) / 2;
      if (this.ground(from + side * mid, lz) < y) near = mid;
      else far = mid;
    }
    return from + side * far;
  }

  /** Free width at a local z, below height `y`, as [left, right] local x. */
  water(lz = 0, y = 0.2) {
    const c = this.center(lz);
    return [this.reach(-1, y, lz, c), this.reach(1, y, lz, c)];
  }

  /** Bottom for something that stands at a local point: into the ground, or the bed. */
  foot(lx, lz = 0) {
    return clamp(this.ground(lx, lz) - 3, -9, 400);
  }
}
