// Terrain chunks: a grid that follows the river. Rows sit at fixed distances, columns
// at fixed distances from the shoreline, so vertices are dense where you fly and the
// waterline is a clean curve. Neighbouring chunks compute the row they share from the
// same numbers: no cracks, no lighting seams.
import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, Vector3 } from 'three';

export const CHUNK = 128; // metres; divides PATTERN_WRAP
export const PATTERN_WRAP = 1024; // every shader pattern repeats at this many metres of z

const DETAIL = {
  // rows is a multiple of FAR_SKIP; far is the widest column spacing in the mountains
  low: { rows: 21, step: 4.6, growth: 1.3, far: 60 },
  medium: { rows: 30, step: 3.2, growth: 1.22, far: 36 },
  high: { rows: 36, step: 2.5, growth: 1.17, far: 24 },
};
const FAR_SKIP = 3; // the mountains draw every third row
const WALL_END = 118; // dense columns up to here, then they spread out
const SIDE = 1450; // half width of the world
const LAND_FROM = -5; // the bed below this is never drawn: the water is opaque
const WATER_TO = 9;

/** Column layout and index buffers, the same for every chunk of a quality level. */
export class GridTemplate {
  constructor(quality) {
    const { rows, step, growth, far } = DETAIL[quality];
    this.rows = rows;
    this.dz = CHUNK / rows;
    // Distances from the shoreline for one bank, from mid-river outwards.
    // The ones below -20 are a fraction of the way to the middle instead.
    const river = [0, 0.3, 0.58, 0.82];
    const bank = [-20, -14, -9, -5, -2.5, -1, 0, 1.2, 2.6];
    let t = 4.2;
    while (t < WALL_END) { bank.push(t); t += step; }
    let s = step;
    const wall = bank.length;
    while (t < SIDE) { bank.push(t); s = Math.min(far, s * growth); t += s; }
    bank.push(SIDE);
    this.river = river;
    this.bank = bank;
    this.half = river.length + bank.length;
    this.cols = this.half * 2 - 1; // the mid-river column is shared
    this.vertices = (rows + 1) * this.cols;

    const col = (side, k) => (side ? this.half - 1 + k : this.half - 1 - k);
    const landK = river.length + bank.indexOf(LAND_FROM);
    const waterK = river.length + bank.findLastIndex((v) => v <= WATER_TO);
    const wallK = river.length + wall;
    this.col = col;
    this.landK = landK;
    this.wallK = wallK;
    this.treeK = river.length + bank.findLastIndex((v) => v < 620); // no trees further out
    this.shoreK = river.length + bank.indexOf(0);
    const ranges = (list) => new BufferAttribute(this._index(list), 1);
    this.nearIndex = ranges([[col(0, wallK), col(0, landK)], [col(1, landK), col(1, wallK)]]);
    this.farIndex = new BufferAttribute(this._farIndex(col(0, wallK), col(1, wallK)), 1);
    this.waterIndex = ranges([[col(0, waterK), col(1, waterK)]]);
    this.triangles = (this.nearIndex.count + this.farIndex.count + this.waterIndex.count) / 3;
  }

  _index(ranges) {
    let quads = 0;
    for (const [a, b] of ranges) quads += (b - a) * this.rows;
    const out = new Uint16Array(quads * 6);
    let o = 0;
    for (let r = 0; r < this.rows; r++) {
      for (const [a, b] of ranges) {
        for (let c = a; c < b; c++) {
          const i = r * this.cols + c;
          const j = i + this.cols;
          // Row r+1 is further away (-Z). Alternate the diagonal to avoid a visible grain.
          if ((r + c) & 1) out.set([i, i + 1, j, i + 1, j + 1, j], o);
          else out.set([i, i + 1, j + 1, i, j + 1, j], o);
          o += 6;
        }
      }
    }
    return out;
  }

  /** Mountains with fewer rows. The strip that touches the dense part fans out to meet every vertex. */
  _farIndex(left, right) {
    const out = [];
    const S = FAR_SKIP;
    const at = (r, c) => r * this.cols + c;
    const quad = (r, a, b) => out.push(at(r, a), at(r, b), at(r + S, a), at(r, b), at(r + S, b), at(r + S, a));
    for (let r = 0; r < this.rows; r += S) {
      for (let c = 0; c < left - 1; c++) quad(r, c, c + 1);
      for (let c = right + 1; c < this.cols - 1; c++) quad(r, c, c + 1);
      for (let k = 0; k < S; k++) {
        out.push(at(r, left - 1), at(r + k, left), at(r + k + 1, left));
        out.push(at(r + k, right), at(r, right + 1), at(r + k + 1, right));
      }
      out.push(at(r, left - 1), at(r + S, left), at(r + S, left - 1));
      out.push(at(r, right + 1), at(r + S, right + 1), at(r + S, right));
    }
    return new Uint16Array(out);
  }
}

/** One recyclable stretch of canyon: land near, land far and water, sharing vertex data. */
export class TerrainChunk {
  constructor(grid, materials) {
    this.grid = grid;
    this.index = null; // which stretch it holds, null while empty
    const n = grid.vertices;
    const attr = (size) => new BufferAttribute(new Float32Array(n * size), size).setUsage(DynamicDrawUsage);
    this.position = attr(3);
    this.normal = attr(3);
    this.info = attr(4); // horizon slope to -x, horizon slope to +x, cavity, distance to shore
    this.water = attr(3);

    const mesh = (index, position, material) => {
      const g = new BufferGeometry();
      g.setIndex(index);
      g.setAttribute('position', position);
      if (position === this.position) g.setAttribute('normal', this.normal);
      g.setAttribute('aInfo', this.info);
      const m = new Mesh(g, material);
      m.matrixAutoUpdate = false;
      m.visible = false;
      m.frustumCulled = false; // the World does it, with boxes
      return m;
    };
    this.near = mesh(grid.nearIndex, this.position, materials.terrain);
    this.near.castShadow = true;
    this.far = mesh(grid.farIndex, this.position, materials.terrain);
    this.surface = mesh(grid.waterIndex, this.water, materials.water);
    this.near.receiveShadow = this.far.receiveShadow = this.surface.receiveShadow = true;
    this.meshes = [this.near, this.far, this.surface];
  }

  setVisible(v) {
    for (const m of this.meshes) m.visible = v;
  }

  dispose() {
    for (const m of this.meshes) m.geometry.dispose();
  }
}

/**
 * Fills chunks a slice at a time. begin(), then step() until it returns true.
 * Works on private arrays with one extra row at each end, for normals.
 */
export class TerrainBuilder {
  constructor(grid) {
    this.grid = grid;
    const n = (grid.rows + 3) * grid.cols;
    this.x = new Float64Array(n);
    this.y = new Float32Array(n);
    this.t = new Float32Array(n);
    this.hull = new Int32Array(grid.cols);
  }

  begin(chunk, index, canyon) {
    this.chunk = chunk;
    this.canyon = canyon;
    this.d0 = index * CHUNK;
    this.row = -1;
    this.phase = 0;
    chunk.index = index;
  }

  /** Do one row of work. Returns true when the chunk is complete. */
  step() {
    if (this.phase === 0) {
      this._sampleRow(this.row);
      if (++this.row > this.grid.rows + 1) { this.phase = 1; this.row = 0; }
      return false;
    }
    this._writeRow(this.row);
    if (++this.row > this.grid.rows) {
      this._finish();
      return true;
    }
    return false;
  }

  _sampleRow(r) {
    const { grid, canyon } = this;
    const { cols, half, river, bank } = grid;
    const d = this.d0 + r * grid.dz;
    const base = (r + 1) * cols;
    const cx = canyon.centerX(d);
    for (let side = 0; side < 2; side++) {
      const edge = canyon.shoreX(d, side, bank[0]) - cx;
      for (let k = 0; k < half; k++) {
        const i = base + grid.col(side, k);
        const inRiver = k < river.length;
        const x = inRiver ? cx + edge * river[k] : canyon.shoreX(d, side, bank[k - river.length]);
        this.x[i] = x;
        this.t[i] = inRiver ? -20 - Math.abs(edge) * (1 - river[k]) : bank[k - river.length];
        this.y[i] = canyon.height(x, -d);
      }
    }
  }

  /** Normals from the grid's own tangents, plus baked sky visibility. */
  _writeRow(r) {
    const { grid, x, y, t, chunk } = this;
    const { cols } = grid;
    const base = (r + 1) * cols;
    const out = r * cols;
    const pos = chunk.position.array;
    const nor = chunk.normal.array;
    const info = chunk.info.array;
    const water = chunk.water.array;
    const z = -r * grid.dz;
    const dz2 = -2 * grid.dz;
    for (let c = 0; c < cols; c++) {
      const i = base + c;
      const o = (out + c) * 3;
      const l = c > 0 ? i - 1 : i;
      const e = c < cols - 1 ? i + 1 : i;
      const ax = x[e] - x[l];
      const ay = y[e] - y[l];
      const bx = x[i + cols] - x[i - cols];
      const by = y[i + cols] - y[i - cols];
      // across (ax, ay, 0) x along (bx, by, dz2)
      let nx = ay * dz2;
      let ny = -ax * dz2;
      let nz = ax * by - ay * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      pos[o] = water[o] = x[i];
      pos[o + 1] = y[i];
      pos[o + 2] = water[o + 2] = z;
      nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
      // Cavity: how far below its neighbours' average this point is.
      const l3 = c > 2 ? i - 3 : i;
      const e3 = c < cols - 3 ? i + 3 : i;
      const span = Math.max(2, (x[e3] - x[l3]) * 0.5);
      const cavity = ((y[l3] + y[e3] + y[i - cols] + y[i + cols]) * 0.25 - y[i]) / (span * 0.7);
      const q = (out + c) * 4;
      info[q + 2] = Math.max(-1, Math.min(1, cavity));
      info[q + 3] = t[i];
    }
    this._horizon(base, out, -1);
    this._horizon(base, out, 1);
  }

  /**
   * Steepest slope from each point to any other on one side of its row. The sun and
   * sky are hidden below that angle, which gives soft canyon-wide shadows for free at
   * any distance. Keeps the upper convex hull while sweeping, so it is linear.
   */
  _horizon(base, out, dir) {
    const { x, y, hull, grid } = this;
    const { cols } = grid;
    const info = this.chunk.info.array;
    const slot = dir > 0 ? 1 : 0;
    let top = 0;
    for (let k = 0; k < cols; k++) {
      const c = dir > 0 ? cols - 1 - k : k;
      const i = base + c;
      const yi = Math.max(0, y[i]);
      let best = 0;
      while (top > 0) {
        const a = hull[top - 1];
        const sa = (Math.max(0, y[a]) - yi) / Math.abs(x[a] - x[i]);
        if (top > 1) {
          const b = hull[top - 2];
          const sb = (Math.max(0, y[b]) - yi) / Math.abs(x[b] - x[i]);
          if (sb >= sa) { top--; continue; }
        }
        best = sa;
        break;
      }
      hull[top++] = i;
      info[(out + c) * 4 + slot] = Math.max(0, best);
    }
  }

  _finish() {
    const { chunk } = this;
    for (const a of [chunk.position, chunk.normal, chunk.info, chunk.water]) a.needsUpdate = true;
    for (const m of chunk.meshes) {
      m.position.set(0, 0, -this.d0);
      m.updateMatrix();
      m.matrixWorldNeedsUpdate = true;
    }
  }
}

/** Reads a finished chunk's surface, so props sit exactly on the triangles you see. */
export class SurfaceSampler {
  constructor() {
    this.point = new Vector3();
    this.normalY = 1;
    this.horizonL = 0;
    this.horizonR = 0;
    this.shore = 0;
  }

  /** `r` and `c` are fractional row and column. Position is local to the chunk. */
  read(chunk, r, c) {
    const { cols } = chunk.grid;
    const r0 = Math.floor(r);
    const c0 = Math.floor(c);
    const fr = r - r0;
    const fc = c - c0;
    const i = r0 * cols + c0;
    const mix = (arr, size, o) => {
      const a = arr[i * size + o];
      const b = arr[(i + 1) * size + o];
      const e = arr[(i + cols) * size + o];
      const f = arr[(i + cols + 1) * size + o];
      return a + (b - a) * fc + (e + (f - e) * fc - a - (b - a) * fc) * fr;
    };
    const p = chunk.position.array;
    const f = chunk.info.array;
    this.point.set(mix(p, 3, 0), mix(p, 3, 1), mix(p, 3, 2));
    this.normalY = mix(chunk.normal.array, 3, 1);
    this.horizonL = mix(f, 4, 0);
    this.horizonR = mix(f, 4, 1);
    this.shore = mix(f, 4, 3);
    return this;
  }
}
