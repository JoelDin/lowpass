// Everything in the canyon that is not terrain: structures, falling rocks, gates and
// pickups. This class joins the planner (spawner.js), the builders (structures/), the
// moving things (Rocks.js, Collectibles.js) and answers collision questions.
import { Color, Group, Mesh, Vector3 } from 'three';
import { clamp, lerp, makeRng } from '../core/rng.js';
import { gradient } from './colliders.js';
import { Collectibles, GATE_RADIUS } from './Collectibles.js';
import { Kit } from './Kit.js';
import { Materials } from './materials.js';
import { Mesher } from './Mesher.js';
import { FREE, RESTING, ROCK_HIT, Rocks, SINKING, WAITING } from './Rocks.js';
import { Spawner } from './spawner.js';
import { Sprites } from './Sprites.js';
import { ID_STEP, Structure } from './Structure.js';

/** How far ahead obstacles exist, metres. Far enough for 5 s of warning with the boost on. */
const VIEW = { low: 1150, medium: 1450, high: 1700 };
const BEHIND = 100;
const NEAR = 14; // near-miss distance reported to the game
const PROBE = 25;
// The canyon is not straight along z, so something at the same distance down the river
// can have a z this different at the far bank.
const SKEW = 90;
const MAX_POINTS = 24;
const BUILD_MS = 1.6; // time per frame for building meshes
const ORIGIN_STEP = 1024;

const DEFAULTS = { rocks: 1, structures: 1, gates: 0, pickups: 1, startAt: 600 };
const PALETTE = {
  // Used when there is no world to ask.
  rock: new Color(0.42, 0.24, 0.14), rockDark: new Color(0.2, 0.11, 0.08), ground: new Color(0.2, 0.26, 0.08), fog: new Color(0.7, 0.6, 0.5),
};

const color = new Color();
const out = { x: 0, y: 0, z: 0 };

export class Obstacles {
  constructor({ scene, canyon, world = null, quality = 'high' }) {
    this.scene = scene;
    this.world = world;
    this.quality = quality;
    this.density = { ...DEFAULTS };
    this.events = [];
    this.result = { hit: null, near: [] };
    this.hit = { type: '', id: 0, point: new Vector3(), normal: new Vector3() };
    this.nearPool = [];
    this.previous = Array.from({ length: MAX_POINTS }, () => new Vector3());
    this.previousCount = 0;
    this.last = new Vector3();
    this.candidates = [];
    this.structures = [];
    this.originZ = 0;
    this.rockTint = new Color();
    this.colorAt = -1;
    this.build();
    this.reset(canyon);
  }

  /** Creates the shared resources: materials, pools, models. */
  build() {
    this.group = new Group();
    this.group.name = 'obstacles';
    this.pools = new Group(); // moves in steps with the jet, so instances keep precision
    this.group.add(this.pools);
    this.scene.add(this.group);
    this.materials = new Materials(this.quality);
    this.kit = new Kit(this.materials, this.quality);
    this.sprites = new Sprites(this.pools, this.quality, this.materials.light);
    this.rocks = new Rocks({
      parent: this.pools,
      materials: this.materials,
      sprites: this.sprites,
      quality: this.quality,
      color: (d) => this.rockColor(d),
      emit: (type, x, y, z, strength) => this.events.push({ type, position: new Vector3(x, y, z), strength }),
    });
    this.collectibles = new Collectibles({ parent: this.pools, sprites: this.sprites });
    this.emitCollected = (type, item) => {
      const position = new Vector3(item.x, item.y, item.z);
      if (type === 'pickup') this.events.push({ type, kind: item.kind, position });
      else if (type === 'gate') this.events.push({ type, index: item.index, id: item.index, perfect: item.perfect, position });
      else this.events.push({ type, index: item.index, id: item.index, position });
    };
    this.addWarmup();
  }

  /**
   * One speck per material deep under the river, always "visible": every shader is
   * compiled on the first frame instead of when the first bridge appears.
   */
  addWarmup() {
    const m = new Mesher(1);
    m.box(0, 0, 0, 0.01, 0.01, 0.01);
    this.speck = m.finish();
    this.warmup = new Group();
    for (const material of [...this.materials.all, this.materials.rockFor(PALETTE)]) {
      const mesh = new Mesh(this.speck, material);
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.warmup.add(mesh);
    }
    this.warmup.position.set(0, -60, 0);
    this.pools.add(this.warmup);
    this.warmFrames = 3;
  }

  palette(d) {
    return this.world?.biomeAt?.(d) ?? this.world?.currentBiome ?? PALETTE;
  }

  /** Colour of the loose rock at d, remembered per stretch: asking the world can be slow. */
  rockColor(d) {
    const k = Math.floor(d / 200);
    if (k !== this.colorAt) {
      this.colorAt = k;
      this.rockTint.copy(this.palette(d).rock);
    }
    return this.rockTint;
  }

  configure(options = {}) {
    this.density = { ...DEFAULTS, ...options };
    for (const k of Object.keys(DEFAULTS)) this.density[k] ??= DEFAULTS[k];
    this.reset(this.canyon);
  }

  reset(canyon) {
    this.canyon = canyon;
    for (const s of this.structures) this.remove(s);
    this.structures.length = 0;
    this.colorAt = -1;
    this.rocks.reset();
    this.sprites.reset();
    this.collectibles.reset();
    this.events.length = 0;
    this.result.hit = null;
    this.result.near.length = 0;
    this.previousCount = 0;
    this.started = false;
    this.nextId = 1;
    this.waitingRocks = [];
    this.waitingItems = [];
    this.building = null;
    this.spawner = new Spawner(canyon, this.density, {
      structure: (type, site, blueprint, seed) => {
        blueprint.animate?.(0);
        this.structures.push(new Structure(this.nextId++ * ID_STEP, type, site, blueprint, seed));
      },
      rock: (spec) => this.waitingRocks.push(spec),
      gate: (index, x, y, z, heading) => this.waitingItems.push({ gate: true, index, x, y, z, heading }),
      pickup: (kind, x, y, z) => this.waitingItems.push({ kind, x, y, z }),
    });
  }

  /** Optional: plan and build everything in view of d at once (behind a loading screen). */
  prime(d = 0, time = 0) {
    this.release(d, Infinity);
    while (this.buildSome(time, Infinity));
  }

  // -------------------------------------------------------------- every frame

  update(dt, { position, velocity, d, time }) {
    this.setOrigin(position.z);
    // Plan one beat per frame; the horizon is far enough for that to be plenty.
    this.release(d, 1);
    this.buildSome(time, BUILD_MS);
    this.animate(time, d);
    this.materials.update(time, this.world?.currentBiome);

    const jumped = !this.started || this.last.distanceToSquared(position) > 60 * 60;
    if (jumped) this.last.copy(position);
    this.started = true;
    this.passes(position, d);
    this.collectibles.collect(this.last, position, this.emitCollected);
    this.last.copy(position);

    const speed = velocity ? Math.hypot(velocity.x, velocity.z) : 100;
    this.rocks.setTime(time);
    this.sprites.halo.begin();
    this.rocks.update(dt, d, speed, this.originZ);
    this.collectibles.update(dt, time, position, this.originZ);
    this.lights(time);
    this.sprites.halo.end();
    this.sprites.update(dt, this.originZ);
    if (this.warmFrames > 0 && --this.warmFrames === 0) this.warmup.visible = false;
  }

  setOrigin(z) {
    const o = Math.round(z / ORIGIN_STEP) * ORIGIN_STEP;
    if (o === this.originZ && this.pools.position.z === o) return;
    this.originZ = o;
    this.pools.position.z = o;
  }

  /** Plans ahead, hands over what comes into range, drops what is behind. */
  release(d, beats) {
    const until = d + (VIEW[this.quality] ?? VIEW.high);
    this.spawner.advance(until + 250, beats);
    const { waitingRocks, waitingItems, structures } = this;
    while (waitingRocks.length && waitingRocks[0].d < until) this.rocks.add(waitingRocks.shift());
    for (let i = 0; i < waitingItems.length; i++) {
      const w = waitingItems[i];
      if (-w.z > until || !this.placeItem(w)) continue;
      waitingItems[i--] = waitingItems[waitingItems.length - 1];
      waitingItems.pop();
    }
    while (structures.length && structures[0].dFar < d - BEHIND) {
      this.remove(structures.shift());
    }
  }

  remove(s) {
    if (this.building === s) this.building = null;
    s.dispose();
    // Pure biomes are shared objects worth keeping; a blend is used once.
    if (s.palette && this.palette(s.site.d) !== s.palette) this.materials.dropRock(s.palette);
  }

  /** Moves a gate or pickup clear of structures and banks, or gives up on it. */
  placeItem(w) {
    // Wait until everything that could be next to it has been planned.
    if (this.spawner.cursor < -w.z + 60) return false;
    const room = w.gate ? 6 : 6.5;
    const ground = this.canyon.surface(w.x, w.z);
    if (!w.gate) {
      w.y = Math.max(w.y, ground + 4);
      if (this.clearance(w.x, w.y, w.z) < room || ground > 25) return true;
      this.collectibles.addPickup(w.kind, w.x, w.y, w.z);
      return true;
    }
    // A gate must never be a trap: slide it towards free water and away from walls.
    const c = this.canyon.centerX(-w.z);
    for (let k = 0; k < 9; k++) {
      const x = lerp(w.x, c, (k % 3) * 0.4);
      const y = w.y + [0, 9, 20][Math.floor(k / 3)];
      if (this.canyon.surface(x, w.z) < 3 && this.clearance(x, y, w.z) > room) {
        w.x = x;
        w.y = y;
        break;
      }
    }
    this.collectibles.addGate(w.index, w.x, w.y, w.z, w.heading);
    return true;
  }

  /** Distance from a world point to the closest structure (rocks not counted). */
  clearance(x, y, z, t = 0, limit = Infinity) {
    let best = limit;
    for (const s of this.structures) {
      if (-z < s.dNear - SKEW || -z > s.dFar + SKEW) continue;
      best = Math.min(best, s.distance(s.site.localX(x, z), y, s.site.localZ(x, z), t, best));
    }
    return best;
  }

  /** Works on the meshes of the nearest unfinished structure for up to `ms`. */
  buildSome(time, ms) {
    const start = performance.now();
    do {
      if (!this.building) {
        this.building = this.structures.find((s) => !s.built) ?? null;
        if (!this.building) return false;
        const s = this.building;
        s.lamps.length = s.ownLamps; // building adds its own
        s.palette = this.palette(s.site.d);
        s.work = this.kit.construct(s.blueprint, s.group, makeRng(s.seed ^ 0x5bd1), s.palette);
        this.group.add(s.group);
      }
      const s = this.building;
      if (s.work.next().done) {
        s.work = null;
        s.built = true;
        s.group.updateMatrixWorld(true);
        for (const m of s.group.children) if (!m.matrixAutoUpdate) m.updateMatrix();
        this.building = null;
      }
    } while (performance.now() - start < ms);
    return true;
  }

  animate(time, d) {
    for (const s of this.structures) {
      if (s.dNear - d < 1300) s.blueprint.animate?.(time, d);
    }
  }

  /** Warning lights and lamps of the structures, as halos. */
  lights(time) {
    const { halo } = this.sprites;
    for (const s of this.structures) {
      if (!s.built) continue;
      for (const l of s.lamps) {
        if (l.size <= 0) continue;
        let a = 0.75;
        if (l.blink) {
          const t = (time / l.blink + s.id * 0.013) % 1;
          a = t < 0.35 ? 1.25 : 0.12;
        }
        color.setHex(l.color);
        halo.put(s.site.worldX(l.x, l.z), l.y, s.site.worldZ(l.x, l.z) - this.originZ, l.size, color.r, color.g, color.b, a);
      }
    }
  }

  /** Fires 'pass' when the jet comes out of an opening it went into. */
  passes(position, d) {
    for (const s of this.structures) {
      if (s.dNear > d + SKEW) break;
      if (s.dFar < d - SKEW) continue;
      const { site } = s;
      const x = site.localX(position.x, position.z);
      const z = site.localZ(position.x, position.z);
      const was = site.localZ(this.last.x, this.last.z);
      for (const o of s.openings) {
        if (o.done) continue;
        if (!o.entered && was > o.z && z <= o.z) {
          // Where the path crossed the plane.
          const t = (was - o.z) / (was - z || 1);
          const px = lerp(site.localX(this.last.x, this.last.z), x, t);
          const py = lerp(this.last.y, position.y, t);
          if (o.inside(px, py, o.z)) o.entered = true;
          else o.done = true;
        }
        if (o.entered && z <= o.z0) {
          o.done = true;
          if (o.zEnd !== undefined && !o.inside(x, position.y, o.zEnd)) continue;
          this.events.push({ type: 'pass', kind: o.kind, id: s.id + (o.part ?? 0), clearance: this.clearanceOf(s, o), position: position.clone() });
          break; // one pass per plane and frame
        }
      }
    }
  }

  clearanceOf(s, o) {
    if (o.part !== undefined) return clamp(s.best[o.part], 0, 99);
    let best = 99;
    for (const b of s.best) best = Math.min(best, b);
    return Math.max(0, best);
  }

  // -------------------------------------------------------------- collisions

  /**
   * Tests spheres of `radius` around the points, along the way they moved since the
   * last call. The returned object is reused.
   */
  collide(points, radius) {
    const { result, previous } = this;
    result.hit = null;
    result.near.length = 0;
    const n = Math.min(points.length, MAX_POINTS);
    // First call or a jump (respawn): nothing to sweep.
    const swept = this.previousCount === n && previous[0].distanceToSquared(points[0]) < 60 * 60;
    if (!swept) for (let i = 0; i < n; i++) previous[i].copy(points[i]);

    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) {
      cx += (points[i].x + previous[i].x) / (2 * n);
      cy += (points[i].y + previous[i].y) / (2 * n);
      cz += (points[i].z + previous[i].z) / (2 * n);
    }
    let reach = 0;
    for (let i = 0; i < n; i++) {
      reach = Math.max(reach, Math.hypot(points[i].x - cx, points[i].y - cy, points[i].z - cz), Math.hypot(previous[i].x - cx, previous[i].y - cy, previous[i].z - cz));
    }
    reach += radius + NEAR;
    this.hitT = Infinity;
    for (const s of this.structures) {
      if (-cz < s.dNear - reach - SKEW) break;
      this.collideStructure(s, points, n, radius, cx, cy, cz, reach);
    }
    this.collideRocks(points, n, radius, cx, cy, cz, reach);
    for (let i = 0; i < n; i++) previous[i].copy(points[i]);
    this.previousCount = n;
    return result;
  }

  collideStructure(s, points, n, radius, cx, cy, cz, reach) {
    const { site } = s;
    const lx = site.localX(cx, cz);
    const lz = site.localZ(cx, cz);
    const { candidates } = this;
    candidates.length = 0;
    for (const c of s.colliders) {
      const dx = lx - c.cx;
      const dy = cy - c.cy;
      const dz = lz - c.cz;
      const r = reach + c.br;
      if (dx * dx + dy * dy + dz * dz < r * r) candidates.push(c);
    }
    if (!candidates.length) return;
    s.frameMin.fill(Infinity);
    for (let i = 0; i < n; i++) {
      const a = this.previous[i];
      const b = points[i];
      const ax = site.localX(a.x, a.z);
      const az = site.localZ(a.x, a.z);
      const vx = site.localX(b.x, b.z) - ax;
      const vy = b.y - a.y;
      const vz = site.localZ(b.x, b.z) - az;
      const len = Math.hypot(vx, vy, vz);
      for (const c of candidates) {
        // March: the distance says how far it is safe to go before looking again.
        let t = 0;
        for (let step = 0; step < 40; step++) {
          const gap = c.dist(ax + vx * t, a.y + vy * t, az + vz * t, 0) - radius;
          if (gap < s.frameMin[c.part]) s.frameMin[c.part] = gap;
          if (gap <= 0) {
            if (t < this.hitT) this.strike(s, c, t, ax + vx * t, a.y + vy * t, az + vz * t, radius);
            break;
          }
          if (t >= 1) break;
          t = Math.min(1, t + Math.max(gap, 0.05) / (len || 1));
        }
      }
    }
    for (let p = 0; p < s.parts; p++) {
      const gap = s.frameMin[p];
      if (gap < s.best[p]) s.best[p] = gap;
      if (gap < NEAR) this.addNear(s.type, s.id + p, gap);
    }
  }

  strike(s, shape, t, x, y, z, radius) {
    const { hit } = this;
    this.hitT = t;
    gradient(shape, x, y, z, out);
    hit.type = s.type;
    hit.id = s.id + shape.part;
    hit.normal.set(s.site.cos * out.x - s.site.sin * out.z, out.y, s.site.sin * out.x + s.site.cos * out.z);
    hit.point.set(s.site.worldX(x, z), y, s.site.worldZ(x, z)).addScaledVector(hit.normal, -radius);
    this.result.hit = hit;
  }

  collideRocks(points, n, radius, cx, cy, cz, reach) {
    const { hit } = this;
    for (const rock of this.rocks.list) {
      if (rock.state === FREE || rock.state === WAITING || Math.abs(-cz - rock.d) > SKEW + 40) continue;
      const r = rock.radius * ROCK_HIT + radius;
      const far = reach + rock.radius + 6;
      const qx = rock.x - cx;
      const qy = rock.y - cy;
      const qz = rock.z - cz;
      if (qx * qx + qy * qy + qz * qz > far * far) continue;
      let min = Infinity;
      for (let i = 0; i < n; i++) {
        const a = this.previous[i];
        const b = points[i];
        // Relative movement: both the jet and the rock travel during the frame.
        const ax = a.x - rock.px;
        const ay = a.y - rock.py;
        const az = a.z - rock.pz;
        const vx = b.x - rock.x - ax;
        const vy = b.y - rock.y - ay;
        const vz = b.z - rock.z - az;
        const t = clamp(-(ax * vx + ay * vy + az * vz) / (vx * vx + vy * vy + vz * vz || 1e-9), 0, 1);
        const ex = ax + vx * t;
        const ey = ay + vy * t;
        const ez = az + vz * t;
        const len = Math.hypot(ex, ey, ez);
        if (len - r < min) min = len - r;
        if (len < r && t < this.hitT) {
          this.hitT = t;
          hit.type = 'rock';
          hit.id = rock.id;
          hit.normal.set(ex, ey, ez).divideScalar(len || 1);
          hit.point.set(rock.x, rock.y, rock.z).addScaledVector(hit.normal, rock.radius * ROCK_HIT);
          this.result.hit = hit;
        }
      }
      if (min < NEAR) this.addNear('rock', rock.id, min);
    }
  }

  addNear(type, id, dist) {
    const { near } = this.result;
    const i = near.length;
    const entry = (this.nearPool[i] ??= { type: '', id: 0, dist: 0 });
    entry.type = type;
    entry.id = id;
    entry.dist = Math.max(0, dist);
    near.push(entry);
  }

  /**
   * Distance from a world point to the closest obstacle surface, `ahead` seconds from
   * now. Infinity when nothing is within 25 m. For the autopilot; does not allocate.
   */
  probe(point, ahead = 0) {
    const { x, y, z } = point;
    let best = PROBE;
    for (let i = 0; i < this.structures.length; i++) {
      const s = this.structures[i];
      if (-z < s.dNear - SKEW) break;
      if (-z > s.dFar + SKEW) continue;
      best = Math.min(best, s.distance(s.site.localX(x, z), y, s.site.localZ(x, z), ahead, best));
    }
    const { list } = this.rocks;
    for (let i = 0; i < list.length; i++) {
      const rock = list[i];
      if (rock.state === FREE || rock.state === WAITING || rock.state === SINKING || Math.abs(-z - rock.d) > SKEW + 40) continue;
      if (rock.state === RESTING) {
        out.x = rock.x;
        out.y = rock.radius * 0.18;
        out.z = rock.z;
      } else {
        const t = rock.time + ahead * rock.rate;
        this.rocks.locate(rock, Math.max(0, t), out);
        if (t > rock.fall) {
          if (!rock.stays) continue;
          out.y = rock.radius * 0.18;
        }
      }
      const gap = Math.hypot(x - out.x, y - out.y, z - out.z) - rock.radius * ROCK_HIT;
      if (gap < best) best = gap;
    }
    return best < PROBE ? best : Infinity;
  }

  // ------------------------------------------------------------------- others

  /** Removes dangers near d, for a fair respawn. Gates and pickups stay. */
  clearAround(d, radius) {
    for (const rock of this.rocks.list) if (Math.abs(rock.d - d) < radius) rock.state = FREE;
    this.waitingRocks = this.waitingRocks.filter((r) => Math.abs(r.d - d) >= radius);
    this.structures = this.structures.filter((s) => {
      if (s.dFar < d - radius || s.dNear > d + radius) return true;
      this.remove(s);
      return false;
    });
    this.previousCount = 0;
  }

  /** Index of the race gate to fly through next, and its place (for a HUD arrow). */
  nextGate() {
    let best = null;
    for (const g of this.collectibles.gates) if (g.state === 1 && (!best || g.index < best.index)) best = g;
    return best;
  }

  /** Rebuilds everything with another level of detail, keeping the current run. */
  setQuality(quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    const { rocks, collectibles, structures } = this;
    this.releaseResources();
    this.build();
    // Carry over the state of what is on screen.
    this.rocks.nextId = rocks.nextId;
    this.rocks.list = rocks.list;
    for (const k of ['gates', 'items', 'expected']) this.collectibles[k] = collectibles[k];
    this.building = null;
    for (const s of structures) {
      s.dispose();
      s.built = false;
    }
  }

  releaseResources() {
    this.rocks.dispose();
    this.collectibles.dispose();
    this.sprites.dispose();
    this.kit.dispose();
    this.materials.dispose();
    this.speck.dispose();
    this.group.removeFromParent();
  }

  dispose() {
    for (const s of this.structures) s.dispose();
    this.structures.length = 0;
    this.releaseResources();
  }
}

export { GATE_RADIUS };
