// Which biome lives where along the canyon, and how each one shapes the rock.
// Pure numbers (no Three.js) because canyon.js, and so the collisions, read it.
import { makeRng, smoothstep, clamp } from '../core/rng.js';

export const BIOME_LENGTH = 3500; // metres
export const BIOME_BLEND = 500; // metres, centred on the border between two biomes

/**
 * Ground shape per biome.
 *  bench    width of the flat shore in metres (0 to this, it varies)
 *  steep    horizontal run of the wall: small is a cliff, large is a slope
 *  terrace  0 smooth wall, 1 stepped mesa; step is the height of each ledge
 *  gully    depth in metres of the vertical ravines that cut the walls
 *  rough    amplitude of the rock's lumps
 *  peak     height of the mountains behind the rim
 *  tower    height of the isolated karst pillars behind the rim
 */
export const SHAPES = {
  alpine: { bench: 20, steep: 1.12, terrace: 0.12, step: 20, gully: 26, rough: 17, peak: 620, tower: 0 },
  desert: { bench: 14, steep: 0.72, terrace: 0.92, step: 21, gully: 20, rough: 7, peak: 170, tower: 60 },
  jungle: { bench: 16, steep: 0.72, terrace: 0.1, step: 26, gully: 22, rough: 15, peak: 160, tower: 150 },
  sakura: { bench: 24, steep: 1.2, terrace: 0.25, step: 16, gully: 24, rough: 13, peak: 420, tower: 40 },
  arctic: { bench: 9, steep: 0.62, terrace: 0.3, step: 30, gully: 24, rough: 12, peak: 540, tower: 0 },
  volcanic: { bench: 11, steep: 0.86, terrace: 0.22, step: 14, gully: 30, rough: 21, peak: 520, tower: 0 },
  night: { bench: 18, steep: 1.0, terrace: 0.1, step: 20, gully: 26, rough: 16, peak: 600, tower: 0 },
};

export const BIOME_IDS = Object.keys(SHAPES);
export const SHAPE_KEYS = Object.keys(SHAPES.alpine);

// Bright, friendly places to begin a run.
const OPENERS = ['alpine', 'jungle', 'sakura', 'desert'];

export class BiomeOrder {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.ids = [];
  }

  /** Biome of the segment `index`, 3.5 km each. Every cycle visits all of them once. */
  id(index) {
    index = Math.max(0, index);
    while (this.ids.length <= index) this._addCycle();
    return this.ids[index];
  }

  _addCycle() {
    const cycle = this.ids.length / BIOME_IDS.length;
    const rng = makeRng(this.seed * 31 + cycle * 7919 + 5);
    const deck = BIOME_IDS.slice();
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    if (cycle === 0) {
      const opener = rng.pick(OPENERS);
      deck.splice(deck.indexOf(opener), 1);
      deck.unshift(opener);
    } else if (deck[0] === this.ids[this.ids.length - 1]) {
      deck.push(deck.shift());
    }
    // The two dark ones are never back to back inside a cycle.
    const v = deck.indexOf('volcanic');
    const n = deck.indexOf('night');
    if (Math.abs(v - n) === 1) {
      const late = Math.max(v, n);
      const other = late + 1 < deck.length ? late + 1 : late - 2;
      if (other > 0) [deck[late], deck[other]] = [deck[other], deck[late]];
    }
    this.ids.push(...deck);
  }

  /** Border nearest to d that is still of interest: out = { a, b, t, index }, t goes 0 to 1 from a to b. */
  at(d, out = {}) {
    const border = Math.max(1, Math.round(d / BIOME_LENGTH));
    out.index = border - 1;
    out.a = this.id(border - 1);
    out.b = this.id(border);
    const from = border * BIOME_LENGTH;
    out.t = smoothstep(from - BIOME_BLEND / 2, from + BIOME_BLEND / 2, d);
    return out;
  }

  /** Start of the segment that contains d. */
  static segment(d) {
    return clamp(Math.floor(d / BIOME_LENGTH), 0, Infinity);
  }
}
