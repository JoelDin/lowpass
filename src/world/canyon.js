// The shape of the world as pure math. Rendering, collisions and obstacle
// placement all read this same function, so what you see is what you hit.
//
// The jet flies towards -Z. "d" is distance along the canyon: d = -z.
import { noise1, fbm2, ridged2, smoothstep, lerp, clamp } from '../core/rng.js';

export const WATER_LEVEL = 0;

export class Canyon {
  constructor(seed) {
    this.seed = seed >>> 0;
  }

  /** World x of the river's middle at distance d. */
  centerX(d) {
    // Straight at the start so the first seconds are calm.
    const ease = smoothstep(150, 1100, d);
    const s = this.seed;
    return ease * (noise1(d / 720, s + 11) * 190 + noise1(d / 310, s + 12) * 42);
  }

  /** Heading of the canyon in radians: 0 is -Z, positive turns to +X. */
  heading(d) {
    return Math.atan2(this.centerX(d + 6) - this.centerX(d - 6), 12);
  }

  /** Half the width of the river, 34 (narrows) to ~105 (open). */
  halfWidth(d) {
    const n = noise1(d / 540, this.seed + 21) * 0.5 + 0.5;
    const start = 1 - smoothstep(0, 900, d);
    // Slowly tightens the further you get.
    const tight = lerp(1, 0.78, smoothstep(2000, 24000, d));
    return Math.max(34, lerp(42, 104, n) * tight) + start * 30;
  }

  /** Height of the canyon rim above the water. Above this the radar sees you. */
  rimHeight(d) {
    return 118 + noise1(d / 900, this.seed + 31) * 34;
  }

  /** Ground height (river bed is negative) at world x, z. */
  height(x, z) {
    const d = -z;
    const s = this.seed;
    const u = x - this.centerX(d);
    const side = u < 0 ? -1 : 1;
    // Shoreline wobble, different on each bank.
    const a = Math.abs(u) + fbm2(d / 85, side * 40 + u / 130, s + 41, 3) * 26;
    const w = this.halfWidth(d);
    const t = a - w;
    if (t < 0) return Math.max(-14, t * 0.45) - 0.5;

    const rim = this.rimHeight(d);
    const steep = 46 + 34 * (noise1(d / 260 + side * 7, s + 51) * 0.5 + 0.5);
    const wall = smoothstep(-6, steep, t);
    // Rock terraces.
    const strata = Math.sin((wall * rim) / 7 + fbm2(x / 60, z / 60, s + 61, 2) * 4) * 2.2 * wall * (1 - wall) * 4;
    const rough = fbm2(x / 34, z / 34, s + 71, 4) * 15 * smoothstep(2, 34, t);
    const far = smoothstep(steep * 0.7, 620, t);
    const mountains = Math.pow(ridged2(x / 460, z / 460, s + 81, 5), 1.6) * 430 * far;
    return Math.max(0.2 * Math.min(t, 4), wall * rim * 0.92 + strata + rough + mountains);
  }

  /** Surface you can hit: ground or water, whichever is higher. */
  surface(x, z) {
    return Math.max(WATER_LEVEL, this.height(x, z));
  }

  /** Unnormalised-safe surface normal, written into `out` ({x,y,z}). */
  normal(x, z, out, e = 1.5) {
    const hx = this.height(x + e, z) - this.height(x - e, z);
    const hz = this.height(x, z + e) - this.height(x, z - e);
    const len = Math.hypot(hx, 2 * e, hz);
    out.x = -hx / len;
    out.y = (2 * e) / len;
    out.z = -hz / len;
    return out;
  }

  /** 0 at the start, 1 when the game is as hard as it gets. */
  static difficulty(d) {
    return clamp(1 - Math.exp(-d / 9000), 0, 1);
  }
}
