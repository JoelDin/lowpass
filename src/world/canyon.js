// The shape of the world as pure math. Rendering, collisions and obstacle
// placement all read this same function, so what you see is what you hit.
//
// The jet flies towards -Z. "d" is distance along the canyon: d = -z.
import { noise1, noise2, fbm2, ridged2, smoothstep, lerp, clamp } from '../core/rng.js';
import { BiomeOrder, SHAPES, SHAPE_KEYS } from './biomeOrder.js';

export const WATER_LEVEL = 0;

/**
 * Mountain massifs, 0 to about 1. Each octave is rotated, so no grid shows, and is
 * strongest on the crests of the one before, which carves ridges and smooth valleys.
 */
function mountains(x, z, seed) {
  let sum = 0;
  let amp = 0.62;
  let weight = 1;
  for (let o = 0; o < 6; o++) {
    let n = 1 - Math.abs(noise2(x, z, seed + o * 1013));
    n = n * n * weight;
    weight = clamp(n * 1.7, 0, 1);
    sum += n * amp;
    amp *= 0.47;
    const rx = (x * 0.8 - z * 0.6) * 2.07 + 5.3;
    z = (x * 0.6 + z * 0.8) * 2.07 + 11.9;
    x = rx;
  }
  return Math.pow(sum, 1.35);
}

export class Canyon {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.biomes = new BiomeOrder(this.seed);
    // Everything that only depends on d, remembered for the last few values:
    // callers sample many points on the same row.
    this._rows = Array.from({ length: 4 }, () => ({ d: NaN, bench: [0, 0], steep: [0, 0], shape: { ...SHAPES.alpine } }));
    this._next = 0;
    this._mix = {};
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

  /** Biome-dependent shape numbers at d, see SHAPES. Returns a shared object: read it, don't keep it. */
  shape(d) {
    return this._row(d).shape;
  }

  _row(d) {
    const rows = this._rows;
    for (let i = 0; i < 4; i++) if (rows[i].d === d) return rows[i];
    const r = rows[this._next];
    this._next = (this._next + 1) & 3;
    const s = this.seed;
    r.d = d;
    r.cx = this.centerX(d);
    r.w = this.halfWidth(d);
    r.rim = this.rimHeight(d);
    const m = this.biomes.at(d, this._mix);
    const a = SHAPES[m.a];
    const b = SHAPES[m.b];
    for (let i = 0; i < SHAPE_KEYS.length; i++) {
      const k = SHAPE_KEYS[i];
      r.shape[k] = a[k] + (b[k] - a[k]) * m.t;
    }
    for (let k = 0; k < 2; k++) {
      const n = noise1(d / 260 + k * 14 - 7, s + 51) * 0.5 + 0.5;
      r.steep[k] = (46 + 34 * n) * r.shape.steep;
      r.bench[k] = smoothstep(0.35, 0.95, noise1(d / 150 + k * 31, s + 52) * 0.5 + 0.5) * r.shape.bench;
    }
    return r;
  }

  /** Shoreline wobble, different on each bank (side is 0 or 1). */
  _wobble(d, side, au) {
    return fbm2(d / 85, (side ? 40 : -40) + (side ? au : -au) / 130, this.seed + 41, 3) * 26;
  }

  /** Signed distance from the shoreline: negative over the river, positive inland. */
  shore(x, z) {
    const r = this._row(-z);
    const u = x - r.cx;
    const au = Math.abs(u);
    return au + this._wobble(-z, u < 0 ? 0 : 1, au) - r.w;
  }

  /** World x at `t` metres from the shoreline on one bank (0 left, 1 right). Good to a few centimetres. */
  shoreX(d, side, t) {
    const r = this._row(d);
    let au = Math.max(0, t + r.w);
    for (let i = 0; i < 2; i++) au = Math.max(0, t + r.w - this._wobble(d, side, au));
    return r.cx + (side ? au : -au);
  }

  /** Ground height (river bed is negative) at world x, z. */
  height(x, z) {
    const d = -z;
    const r = this._row(d);
    const s = this.seed;
    const u = x - r.cx;
    const au = Math.abs(u);
    const side = u < 0 ? 0 : 1;
    const t = au + this._wobble(d, side, au) - r.w;
    if (t < 0) return Math.max(-14, t * 0.45) - 0.5;

    const S = r.shape;
    const bench = r.bench[side];
    // Ravines and buttresses: the wall steps back where the ridged noise is low.
    const inland = smoothstep(0, 26, t - bench * 0.5);
    const ravine = 1 - ridged2(z / 74 + side * 9, x / 170, s + 91, 2);
    const q = t - bench - ravine * S.gully * 1.7 * inland;
    let wall = smoothstep(-4, r.steep[side], q) * r.rim * 0.92 * smoothstep(0, 5, t);
    // Mesa ledges: flat tread, steep riser, bent a little so they don't look ruled.
    if (S.terrace > 0.01) {
      const bend = noise2(x / 70, z / 70, s + 61) * 0.45;
      const k = wall / S.step + bend * smoothstep(4, 26, wall);
      const f = Math.floor(k);
      const stepped = (f + smoothstep(0.42, 0.9, k - f)) * S.step;
      wall += (Math.max(0, stepped) - wall) * S.terrace * smoothstep(2, 14, wall);
    }
    // Soft lumps plus creased ones, so the rock has edges.
    const lumps = fbm2(x / 34, z / 34, s + 71, 3) * 0.75 + (ridged2(x / 31 + z / 90, z / 25, s + 72, 3) - 0.62) * 0.75;
    const rough = lumps * S.rough * smoothstep(2, 34, t - bench * 0.7);
    const far = smoothstep(r.steep[side] * 0.8, 560, t);
    let back = 0;
    if (far > 0) {
      back = mountains(x / 520, z / 520, s + 81) * S.peak * far;
      if (S.tower > 1) back += smoothstep(0.08, 0.42, noise2(x / 74, z / 74, s + 85)) * S.tower * smoothstep(70, 170, t);
    }
    // The shore always rises gently out of the water before anything else happens.
    const beach = 0.2 * Math.min(t, 4) + 0.05 * Math.min(t, bench);
    return Math.max(beach, wall + rough + back + beach);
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
