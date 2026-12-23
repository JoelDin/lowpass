// Decides what comes next. Everything is planned from the seed and the distance, never
// from how the player flies, so the same canyon always brings the same obstacles.
//
// The run is written like music: phrases of a few beats (a narrow bridge, then a rock
// slide), with a pause after the hard ones. Gaps are counted in seconds of flight at
// the usual speed for that distance.
import { Canyon } from '../world/canyon.js';
import { clamp, hash2, lerp, makeRng, noise1, smoothstep } from '../core/rng.js';
import { Site } from './site.js';
import { TYPES } from './structures/index.js';

/** Speed the game expects at a distance, m/s. */
export const nominalSpeed = (d) => lerp(88, 148, Canyon.difficulty(d));

/** Size of the way through that every obstacle leaves free. */
export const neededWidth = (level) => lerp(30, 19.5, level);
export const neededHeight = (level) => lerp(23, 14.5, level);

// S: any structure, B: a bridge, T: the tunnel, r: a couple of rocks, R: rock slide,
// -: rest (x: a shorter one, for a beat that the mode leaves out)
const PHRASES = [
  { from: 0, weight: 3, beats: 'S' },
  { from: 0, weight: 1.5, beats: 'S-' },
  { from: 0.04, weight: 2.4, beats: 'rS' },
  { from: 0.08, weight: 2, beats: 'R' },
  { from: 0.15, weight: 2.2, beats: 'BR' },
  { from: 0.22, weight: 2, beats: 'SrS' },
  { from: 0.25, weight: 1.6, beats: 'RSr' },
  { from: 0.3, weight: 1.4, beats: 'TR' },
  { from: 0.35, weight: 1.8, beats: 'BBr' },
  { from: 0.5, weight: 2.2, beats: 'RSR' },
  { from: 0.6, weight: 2, beats: 'SSrB' },
];

export class Spawner {
  /**
   * `out` receives what is planned: structure(type, site, blueprint, seed),
   * rock(spec), gate(index, x, y, z, heading), pickup(kind, x, y, z).
   */
  constructor(canyon, density, out) {
    this.canyon = canyon;
    this.density = density;
    this.out = out;
    this.rng = makeRng(hash2(canyon.seed, 0x0b57, 77));
    this.cursor = density.startAt;
    this.beats = '';
    this.beat = 0;
    this.count = 0;
    this.history = [];
    this.pathD = Math.max(0, density.startAt - 420); // gates and pickups are placed up to here
    this.pathU = 0;
    this.pathY = 20;
    this.gateD = this.pathD + 60;
    this.gateIndex = 0;
    this.gateU = 0;
    this.gateY = 18;
    this.lastRepair = 0;
    this.warm = 0;
  }

  /** Plans until everything before `d` is decided, at most `max` beats. */
  advance(d, max = Infinity) {
    while (this.cursor < d && max-- > 0) this.step();
    return this.cursor >= d;
  }

  step() {
    const { rng, density } = this;
    const level = Canyon.difficulty(this.cursor);
    if (this.beat >= this.beats.length) this.nextPhrase(level);
    let b = this.beats[this.beat++];
    const { structures: s, rocks: r } = density;
    // Densities of the mode: some beats change into others or into a rest.
    if ('SBT'.includes(b) && !rng.chance(s)) b = rng.chance(r / 2) ? 'R' : 'x';
    if ('rR'.includes(b) && !rng.chance(r)) b = 'x';

    const speed = nominalSpeed(this.cursor);
    let end = this.cursor;
    let y = 18;
    let u = null;
    if ('SBT'.includes(b)) {
      const placed = this.structure(b, level);
      if (placed) {
        end = placed.end;
        ({ u, y } = placed);
      } else end += speed;
    } else if (b === 'r' || b === 'R') {
      const lane = this.rocks(b === 'R', level);
      end = lane.end;
      ({ u, y } = lane);
    } else {
      end += speed * (b === 'x' ? 0.55 : 1.1);
      this.leadTo(end, null, 16, level, 'rest');
    }
    this.pathD = Math.max(this.pathD, end);
    if (u !== null) this.pathU = u;
    this.pathY = y;

    const last = this.beat >= this.beats.length;
    let gap = last ? lerp(2.8, 1.8, level) + (this.beats.length > 2 ? 0.7 : 0) : lerp(2.3, 1.7, level);
    // Quiet modes breathe more, busy ones less.
    gap *= clamp(1.35 - 0.2 * (s + Math.min(r, 2)), 0.72, 1.3);
    this.cursor = end + gap * speed;
  }

  nextPhrase(level) {
    const { rng } = this;
    this.beat = 0;
    if (this.warm < 3) {
      // The first minutes teach: one bridge, one rock fall, one arch.
      this.beats = ['S', 'rS', 'S'][this.warm++];
      return;
    }
    let total = 0;
    for (const p of PHRASES) if (level >= p.from) total += p.weight;
    let pick = rng() * total;
    for (const p of PHRASES) {
      if (level < p.from) continue;
      pick -= p.weight;
      if (pick <= 0) {
        this.beats = p.beats;
        return;
      }
    }
    this.beats = 'S';
  }

  // ------------------------------------------------------------- structures

  /** Chooses a type and a spot where it fits and can be seen in time. */
  structure(beat, level) {
    const { rng, canyon } = this;
    const first = this.count === 0;
    const options = Object.entries(TYPES).filter(([name, t]) => {
      if (this.history[0] === name) return false;
      if (first) return name === 'road';
      return level >= t.from && (beat !== 'B' || t.bridge) && (beat !== 'T' || name === 'tunnel' || name === 'arch');
    });
    const opt = { level, easy: this.count < 3, needW: neededWidth(level), needH: neededHeight(level) };
    while (options.length) {
      const weights = options.map(([name, t]) => t.weight * (this.history.includes(name) ? 0.05 : 1));
      let pick = rng() * weights.reduce((a, b) => a + b, 0);
      let i = 0;
      while (i < options.length - 1 && (pick -= weights[i]) > 0) i++;
      const [name, type] = options.splice(i, 1)[0];
      const seed = Math.floor(rng() * 4294967296);
      for (let shift = 0; shift <= 160; shift += 32) {
        const d = this.cursor + shift;
        if (!visible(canyon, d)) continue;
        const site = new Site(canyon, d);
        const blueprint = type.design(site, makeRng(seed), opt);
        if (!blueprint || !this.reachable(site, blueprint.route[0])) continue;
        return this.place(name, site, blueprint, seed, level);
      }
    }
    return null;
  }

  /** Can the jet get from the end of the last obstacle to this way in, at half stick or so? */
  reachable(site, p) {
    const d = -site.worldZ(p.x, p.z);
    const seconds = (d - this.pathD) / nominalSpeed(d) - 0.35;
    const across = Math.abs(site.worldX(p.x, p.z) - this.canyon.centerX(d) - this.pathU);
    return across < seconds * 36 && Math.abs(p.y - this.pathY) < seconds * 28;
  }

  place(name, site, blueprint, seed, level) {
    this.count++;
    this.history.unshift(name);
    this.history.length = Math.min(this.history.length, 5);
    this.out.structure(name, site, blueprint, seed);
    // Follow the good line, from the last obstacle to and through this one.
    const at = (p) => {
      const d = -site.worldZ(p.x, p.z);
      return { d, u: site.worldX(p.x, p.z) - this.canyon.centerX(d), y: p.y };
    };
    const route = blueprint.route.map(at);
    const risky = blueprint.risky?.map(at);
    this.leadTo(route[0].d, route[0].u, route[0].y, level, 'structure', risky?.[0]);
    for (let i = 1; i < route.length; i++) this.follow(route[i - 1], route[i], level);
    const last = route[route.length - 1];
    return { end: site.d - blueprint.z0, u: last.u, y: last.y };
  }

  // ------------------------------------------------------------------ rocks

  /** Rocks on both sides of a lane that wanders and always stays open. */
  rocks(slide, level) {
    const { rng, canyon, density } = this;
    const more = 1 + Math.max(0, density.rocks - 1) * 0.35;
    const rows = Math.round((slide ? rng.range(3, 4) + level * 4 : rng.range(1, 2)) * more);
    // Rockfall mode closes in sooner, down to the same smallest lane.
    const need = neededWidth(Math.min(1, level + (density.rocks - 1) * 0.3 * (density.rocks > 1))) + 3;
    const speed = nominalSpeed(this.cursor);
    let d = this.cursor;
    let u = null;
    let previous = null;
    for (let i = 0; i < rows; i++) {
      const site = new Site(canyon, d);
      const [l, r] = site.water(0);
      const lo = l + need / 2;
      const hi = r - need / 2;
      if (u === null) u = lerp(lo, hi, rng());
      // Sideways change between rows that anybody can follow.
      const reach = lerp(0.12, 0.27, level) * speed * 0.42;
      u = clamp(u + rng.range(-1, 1) * reach, Math.min(lo, hi), Math.max(lo, hi));
      let sides = rng.chance(lerp(0.15, 0.6, level)) ? [-1, 1] : [rng.sign()];
      // The side with more room is the one that threatens.
      if (sides.length === 1 && u - l > (r - u) * 1.6) sides = [-1];
      if (sides.length === 1 && r - u > (u - l) * 1.6) sides = [1];
      for (const s of sides) {
        const edge = u + (s * need) / 2;
        const room = s > 0 ? r - edge : edge - l;
        if (room < 3) continue;
        // Mostly boulders like a van, now and then one like a house.
        const big = rng() ** 1.7 * lerp(4, 6, level);
        const radius = clamp(2 + big + (slide ? 0 : 0.8), 1.5, Math.min(8, room * 0.6 + 1));
        const land = edge + s * (radius * 1.12 + rng() * rng() * Math.max(0, room - radius * 2));
        this.out.rock({
          d,
          site,
          side: s,
          x: land,
          radius,
          lead: rng.range(0.15, 0.6) + lerp(0.7, 0.1, level),
          stays: radius > 2.6 && rng.chance(0.55),
          seed: Math.floor(rng() * 4294967296),
        });
      }
      const here = { d, u: site.worldX(u, 0) - canyon.centerX(d), y: 13 };
      if (previous) this.follow(previous, here, level);
      else this.leadTo(d, here.u, here.y, level, 'rocks');
      previous = here;
      d += speed * (slide ? rng.range(0.36, 0.5) : rng.range(0.6, 0.9));
    }
    return { end: previous ? previous.d : this.cursor, u: previous?.u ?? null, y: 13 };
  }

  // ------------------------------------------------------- gates and pickups

  /** Free stretch from the last obstacle to the next one, at distance d. */
  leadTo(d, u, y, level, next, risky = null) {
    const from = { d: this.pathD, u: this.pathU, y: this.pathY };
    const to = { d, u: u ?? wander(this.canyon, d), y };
    this.gates(from, to, level);
    this.pickups(from, to, level, next, risky);
    this.pathD = d;
    this.pathU = to.u;
    this.pathY = y;
  }

  /** Inside an obstacle only gates; the line itself is hard enough. */
  follow(from, to, level) {
    this.gates(from, to, level);
    this.pathD = to.d;
    this.pathU = to.u;
    this.pathY = to.y;
  }

  gates(from, to, level) {
    const { density, canyon, rng } = this;
    if (!density.gates) return;
    while (this.gateD < to.d) {
      const d = this.gateD;
      const t = clamp((d - from.d) / Math.max(1, to.d - from.d), 0, 1);
      const free = Math.sin(t * Math.PI); // far from both obstacles there is room to play
      const every = (3 * nominalSpeed(d)) / density.gates;
      const w = canyon.halfWidth(d) - 20;
      let u = lerp(from.u, to.u, smoothstep(0, 1, t)) + free * rng.range(-1, 1) * w * 0.7;
      let y = lerp(from.y, to.y, smoothstep(0, 1, t)) + free * rng.range(-6, 34);
      const step = every * lerp(0.16, 0.26, level);
      u = clamp(clamp(u, this.gateU - step, this.gateU + step), -w, w);
      y = clamp(clamp(y, this.gateY - step * 0.6, this.gateY + step * 0.6), 11, 70);
      this.out.gate(this.gateIndex++, canyon.centerX(d) + u, y, -d, canyon.heading(d));
      this.gateU = u;
      this.gateY = y;
      this.gateD += every;
    }
  }

  pickups(from, to, level, next, risky) {
    const { density, rng, canyon } = this;
    const length = to.d - from.d;
    if (!density.pickups || length < 130) return;
    const place = (kind, d, u, y) => this.out.pickup(kind, canyon.centerX(d) + u, y, -d);

    if (to.d - this.lastRepair > 3800 && rng.chance(0.5 * density.pickups)) {
      // Repairs are worth a detour: tight against one of the banks.
      const d = lerp(from.d, to.d, 0.45);
      const [l, r] = new Site(canyon, d).water(0);
      place('repair', d, rng.chance(0.5) ? l + 11 : r - 11, rng.range(8, 14));
      this.lastRepair = to.d;
    }
    if (!rng.chance(density.pickups * 0.9)) return;
    const gap = nominalSpeed(to.d) * 0.17;
    const style = rng();
    if (risky && style < 0.45) {
      // Coins on the daring line.
      const n = rng.int(6, 8);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const d = risky.d - (1 - t) * n * gap;
        const e = smoothstep(0, 1, t);
        place('coin', d, lerp(lerp(from.u, risky.u, 0.6), risky.u, e), lerp(lerp(from.y, risky.y, 0.5), risky.y, e));
      }
    } else if (style < 0.72 || next === 'rocks') {
      // Energy that shows the way in.
      const n = rng.int(6, 9);
      const start = Math.max(from.d + 60, to.d - n * gap - (next === 'rocks' ? 30 : 0));
      const bend = rng.range(-1, 1) * Math.min(26, canyon.halfWidth(to.d) * 0.4);
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const d = lerp(start, to.d - (next === 'rocks' ? 30 : 0), t);
        place('energy', d, to.u + bend * Math.sin((1 - t) * Math.PI * 0.8), to.y + 10 * (1 - t) * Math.sin(t * Math.PI));
      }
    } else {
      // Free play between obstacles: a skim over the water, a hill, or a spiral.
      const kind = rng.chance(0.55) ? 'coin' : 'energy';
      const n = rng.int(7, 11);
      const mid = lerp(from.d, to.d, 0.5);
      const w = canyon.halfWidth(mid) * 0.5;
      const u0 = rng.range(-w, w);
      const shape = rng.int(0, 2);
      const turn = rng.sign();
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const d = mid + (i - n / 2) * gap;
        if (d < from.d + 40 || d > to.d - 40) continue;
        if (shape === 0) place(kind, d, u0 + turn * Math.sin(t * Math.PI) * 18, 4.2);
        else if (shape === 1) place(kind, d, u0 + (t - 0.5) * 16 * turn, 5 + Math.sin(t * Math.PI) * 30);
        else place(kind, d, u0 + Math.cos(t * 7) * 11, 17 + Math.sin(t * 7) * 11);
      }
    }
  }
}

/** Slow drift of the line where nothing asks for one. */
function wander(canyon, d) {
  return noise1(d / 260, canyon.seed + 901) * (canyon.halfWidth(d) - 22) * 0.7;
}

/** Can the player see this place 2.5 s before getting there, or does a bend hide it? */
export function visible(canyon, d) {
  const back = Math.max(300, 2.5 * nominalSpeed(d));
  const a = canyon.centerX(d - back);
  const b = canyon.centerX(d);
  for (let k = 1; k < 6; k++) {
    const t = k / 6;
    const q = d - back * (1 - t);
    if (Math.abs(canyon.centerX(q) - lerp(a, b, t)) > canyon.halfWidth(q) * 0.62) return false;
  }
  return true;
}
