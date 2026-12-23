// Plants, stones and waterfalls of a chunk. Instances are placed by reading the
// finished terrain vertices, so they always sit on the ground you see and cost no
// extra height samples.
import { BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { makeRng, noise2, smoothstep, hash2 } from '../core/rng.js';
import { BIOMES } from './biomes.js';
import { LEAFY } from './props.js';
import { createFallMaterial, createPropMaterial } from './materials.js';
import { CHUNK, SurfaceSampler } from './terrain.js';

export const SLOTS = 5; // kinds of prop per chunk
const CAPACITY = { low: 70, medium: 150, high: 220 }; // instances per slot at count = 1
const _m = new Matrix4();
const _q = new Quaternion();
const _tilt = new Quaternion();
const _s = new Vector3();
const _up = new Vector3(0, 1, 0);
const _n = new Vector3();

/** The instanced meshes attached to one terrain chunk. */
export class PropSet {
  constructor(quality, library) {
    this.capacity = CAPACITY[quality];
    this.slots = [];
    const any = library.get('boulder').near;
    for (let i = 0; i < SLOTS; i++) {
      const mesh = new InstancedMesh(any, undefined, Math.ceil(this.capacity * 1.15));
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(mesh.count * 3), 3); // brightness, horizons
      mesh.instanceColor.setUsage(DynamicDrawUsage);
      mesh.matrixAutoUpdate = false;
      mesh.visible = false;
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.slots.push({ mesh, rule: null, geometry: null });
    }
    this.fall = null;
  }

  dispose() {
    for (const s of this.slots) s.mesh.dispose();
    this.fall?.geometry.dispose();
  }
}

export class Scatter {
  constructor({ shared, library, quality }) {
    this.shared = shared;
    this.library = library;
    this.quality = quality;
    this.materials = new Map();
    this.sampler = new SurfaceSampler();
    this.falls = { water: createFallMaterial(shared, false), lava: createFallMaterial(shared, true) };
  }

  /** Materials are shared between chunks: one per kind, tint and fade state. */
  material(rule, fade) {
    const key = `${rule.kind}|${rule.tint.getHexString()}|${fade}`;
    let m = this.materials.get(key);
    if (!m) {
      m = createPropMaterial(this.shared, rule.tint, { fade, leafy: LEAFY.has(rule.kind) });
      this.materials.set(key, m);
    }
    return m;
  }

  /** Choose the biome for a finished chunk. Growth thins out right at a border. */
  begin(set, chunk, canyon) {
    const d = (chunk.index + 0.5) * CHUNK;
    const mix = canyon.biomes.at(d);
    const rng = makeRng(hash2(chunk.index, 77, canyon.seed));
    const biome = BIOMES[rng() < mix.t ? mix.b : mix.a];
    this.job = { set, chunk, canyon, biome, rng, density: 0.45 + 0.55 * Math.abs(mix.t * 2 - 1), slot: 0 };
  }

  /** Fill one slot per call. Returns true when done. */
  step() {
    const job = this.job;
    if (job.slot < SLOTS) {
      this._fill(job, job.set.slots[job.slot], job.biome.props[job.slot]);
      job.slot++;
      return false;
    }
    this._waterfall(job);
    return true;
  }

  _fill({ set, chunk, canyon, rng, density }, slot, rule) {
    const { mesh } = slot;
    slot.rule = rule ?? null;
    mesh.count = 0;
    mesh.visible = false;
    if (!rule) return;
    slot.geometry = this.library.get(rule.kind);
    const { grid } = chunk;
    const want = Math.min(mesh.instanceMatrix.count, Math.floor(set.capacity * rule.count * density));
    const onShore = Number.isFinite(rule.shoreMax);
    const matrices = mesh.instanceMatrix.array;
    const colors = mesh.instanceColor.array;
    let n = 0;
    // Dense columns hug the river; the exponent spreads the rest up the mountains.
    const lastK = grid.treeK;
    for (let tries = want * (onShore ? 5 : 4); tries > 0 && n < want; tries--) {
      const side = rng() < 0.5 ? 0 : 1;
      const k = onShore
        ? grid.shoreK - 3 + rng() * 7
        : grid.shoreK + 0.5 + Math.pow(rng(), rule.near ? 1.4 : 0.85) * ((rule.near ? grid.wallK : lastK) - grid.shoreK);
      const c = side ? grid.half - 1 + k : grid.half - 1 - k;
      const p = this.sampler.read(chunk, rng() * (grid.rows - 0.01), c);
      if (p.shore < rule.shoreMin || p.shore > rule.shoreMax) continue;
      if (p.normalY < rule.slope || p.point.y > rule.top) continue;
      // Groves and clearings.
      const world = chunk.index * CHUNK - p.point.z;
      const grove = noise2(p.point.x / 46, world / 46, canyon.seed + 401) * 0.5 + 0.5;
      if (rng() > smoothstep(0.22, 0.62, grove) + 0.12) continue;

      const size = rule.scale[0] + (rule.scale[1] - rule.scale[0]) * Math.pow(rng(), 1.7);
      _q.setFromAxisAngle(_up, rng() * Math.PI * 2);
      if (rule.kind === 'boulder') _q.multiply(_tilt.setFromAxisAngle(_n.set(1, 0, 0), rng() * 1.2 - 0.6));
      const y = rule.kind === 'ice' ? 0 : p.point.y - 0.15 * size;
      _m.compose(_n.set(p.point.x, y, p.point.z), _q, _s.set(size, size * (0.85 + rng() * 0.3), size));
      _m.toArray(matrices, n * 16);
      colors[n * 3] = 0.72 + rng() * 0.5;
      colors[n * 3 + 1] = p.horizonL * 0.8;
      colors[n * 3 + 2] = p.horizonR * 0.8;
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    mesh.position.copy(chunk.near.position);
    mesh.updateMatrix();
    mesh.matrixWorldNeedsUpdate = true;
  }

  /** Now and then a stream drops from the rim: a ribbon lying on the wall's own vertices. */
  _waterfall({ set, chunk, biome, rng }) {
    if (set.fall) set.fall.visible = false;
    set.hasFall = false;
    if (rng() > biome.falls) return;
    const { grid } = chunk;
    const pos = chunk.position.array;
    const info = chunk.info.array;
    const wide = this.quality === 'low' ? 2 : 3 + Math.floor(rng() * 3);
    // Look at a few places and keep the steepest wall.
    let best = null;
    for (let i = 0; i < 7; i++) {
      const side = rng() < 0.5 ? 0 : 1;
      const row = Math.floor(rng() * (grid.rows - wide));
      const at = (k) => row * grid.cols + grid.col(side, k);
      let top = grid.shoreK;
      while (top < grid.wallK && pos[at(top) * 3 + 1] < 74) top++;
      const height = pos[at(top) * 3 + 1];
      if (height < 60) continue;
      let foot = top;
      while (foot > grid.shoreK && pos[at(foot) * 3 + 1] > 3) foot--;
      const run = Math.abs(pos[at(top) * 3] - pos[at(foot) * 3]);
      const score = height / (run + 8) - (foot - grid.shoreK) * 0.05;
      if (!best || score > best.score) best = { side, row, top: top + 1, score };
    }
    if (!best || best.score < 1.05) return;

    const position = [];
    const fall = [];
    const hor = [];
    const index = [];
    const strips = best.top - grid.shoreK + 1;
    const seed = rng();
    let dropped = 0;
    let previous = null;
    for (let s = 0; s < strips; s++) {
      const k = best.top - s;
      for (let w = 0; w <= wide; w++) {
        const i = (best.row + w) * grid.cols + grid.col(best.side, k);
        const y = Math.max(0.05, pos[i * 3 + 1]);
        if (w === 1) {
          if (previous) dropped += Math.hypot(pos[i * 3] - previous[0], y - previous[1]);
          previous = [pos[i * 3], y];
        }
        // Lift off the rock, towards the river.
        position.push(pos[i * 3] + (best.side ? -0.9 : 0.9), y + 0.5, pos[i * 3 + 2]);
        fall.push((w / wide) * 2 - 1, dropped, 0, seed);
        hor.push(info[i * 4] * 0.6, info[i * 4 + 1] * 0.6);
      }
      if (s > 0) {
        const a = (s - 1) * (wide + 1);
        const b = s * (wide + 1);
        for (let w = 0; w < wide; w++) index.push(a + w, b + w, a + w + 1, a + w + 1, b + w, b + w + 1);
      }
    }
    // Spray where it lands.
    const mid = (best.row + wide / 2) * -grid.dz;
    const footI = Math.floor(best.row + wide / 2) * grid.cols + grid.col(best.side, grid.shoreK);
    const inward = best.side ? -1 : 1;
    for (let p = 0; p < 7; p++) {
      const o = position.length / 3;
      const cx = pos[footI * 3] + inward * rng.range(-3, 5);
      const cy = rng.range(1, 6);
      const cz = mid + rng.range(-7, 7);
      const size = rng.range(4, 9);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        position.push(cx, cy, cz);
        fall.push(x, y, 1, size);
        hor.push(info[footI * 4] * 0.7, info[footI * 4 + 1] * 0.7);
      }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }

    if (!set.fall) {
      set.fall = new Mesh(new BufferGeometry(), this.falls.water);
      set.fall.matrixAutoUpdate = false;
      set.fall.frustumCulled = false;
      chunk.near.parent?.add(set.fall);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(position, 3));
    g.setAttribute('aFall', new Float32BufferAttribute(fall, 4));
    g.setAttribute('aHor', new Float32BufferAttribute(hor, 2));
    g.setIndex(index);
    set.fall.geometry.dispose();
    set.fall.geometry = g;
    set.fall.material = biome.lavaFalls ? this.falls.lava : this.falls.water;
    set.fall.position.copy(chunk.near.position);
    set.fall.updateMatrix();
    set.fall.matrixWorldNeedsUpdate = true;
    set.hasFall = true;
  }

  dispose() {
    for (const m of this.materials.values()) m.dispose();
    this.materials.clear();
    this.falls.water.dispose();
    this.falls.lava.dispose();
  }
}
