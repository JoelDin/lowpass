// Surface textures drawn in code: dressed stone, rock, riveted steel, concrete and
// painted metal. Each one is a tileable grey "how much light" map plus a normal map
// made from the same heights. Colour comes from the vertices, so a single material
// serves every biome.
import { CanvasTexture, NoColorSpace, RepeatWrapping, DataTexture } from 'three';
import { hash2, clamp, lerp, smoothstep } from '../core/rng.js';

const fade = (t) => t * t * (3 - 2 * t);

/** Value noise that repeats every `n` cells, sampled at u, v in 0..1. Returns 0..1. */
function tile(u, v, n, seed) {
  const x = u * n;
  const y = v * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = fade(x - xi);
  const fy = fade(y - yi);
  const w = (k) => ((k % n) + n) % n;
  const h = (a, b) => hash2(w(a), w(b), seed) / 4294967296;
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), fx), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), fx), fy);
}

function fbm(u, v, n, seed, octaves) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tile(u, v, n << o, seed + o * 57);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Cracked cells: distance to the closest cell border, tileable. */
function cells(u, v, n, seed) {
  const x = u * n;
  const y = v * n;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  let a = 9;
  let b = 9;
  let id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % n) + n) % n;
      const cy = (((yi + j) % n) + n) % n;
      const h = hash2(cx, cy, seed);
      const px = xi + i + (h & 0xffff) / 65535;
      const py = yi + j + (h >>> 16) / 65535;
      const d = Math.hypot(px - x, py - y);
      if (d < a) {
        b = a;
        a = d;
        id = h;
      } else if (d < b) b = d;
    }
  }
  cells.id = (id & 1023) / 1023;
  return b - a;
}

// Every painter returns [height, shade] for a point u, v in 0..1 of the tile.
const PAINTERS = {
  // 8 m tile: courses of 1 m blocks, staggered, with worn edges.
  stone(u, v) {
    const rows = 8;
    const row = Math.floor(v * rows);
    const cols = 4 + (hash2(row, 3, 5) % 2);
    const x = u * cols + (row % 2) * 0.5 + (hash2(row, 1, 9) % 100) / 300;
    const col = ((Math.floor(x) % cols) + cols) % cols;
    const wob = (tile(u, v, 24, 3) - 0.5) * 0.05;
    const ex = Math.min(x - Math.floor(x), 1 - (x - Math.floor(x))) * (8 / cols) + wob;
    const y = v * rows - row;
    const ey = Math.min(y, 1 - y) + wob;
    const joint = smoothstep(0.02, 0.09, Math.min(ex, ey));
    const tone = (hash2(row, col, 77) % 1000) / 1000;
    const grain = fbm(u, v, 16, 21, 4);
    const pits = smoothstep(0.62, 0.8, tile(u, v, 90, 8)) * 0.25;
    return [
      joint * (0.62 + tone * 0.2) + grain * 0.3 - pits,
      lerp(0.45, 0.72 + tone * 0.2 + (grain - 0.5) * 0.35 - pits * 0.5, joint),
    ];
  },
  // Craggy rock: broken planes, sharp ridges running up and down, a few cracks.
  rock(u, v) {
    const wu = u + (fbm(u, v, 3, 31, 4) - 0.5) * 0.3;
    const wv = v + (fbm(u, v, 3, 37, 4) - 0.5) * 0.3;
    const ridge = (n, seed, o) => 1 - Math.abs(fbm(wu, wv, n, seed, o) * 2 - 1);
    // Planes: each cell leans its own way, like a freshly broken face.
    const edge = cells(wu, wv, 6, 11);
    const a = cells.id * 6.283;
    const plane = Math.sin((wu * Math.cos(a) + wv * Math.sin(a)) * 37 + a * 3) * 0.5 + 0.5;
    const flutes = 1 - Math.abs(tile(wu, wv * 0.5 + 0.25, 14, 47) * 2 - 1);
    const sharp = ridge(5, 41, 5);
    const grain = fbm(u, v, 24, 43, 4);
    const crack = smoothstep(0, 0.05, edge);
    const h = sharp * 0.5 + plane * 0.16 + flutes * 0.16 + grain * 0.3 + crack * 0.06;
    return [h, 0.5 + (h - 0.8) * 1.5 + (grain - 0.5) * 0.35];
  },
  // 4 m tile of plates with lines of rivets, rust running down from the seams.
  steel(u, v) {
    const n = 2;
    const px = u * n - Math.floor(u * n);
    const py = v * n - Math.floor(v * n);
    const edge = Math.min(px, 1 - px, py, 1 - py) * 2; // metres
    const seam = smoothstep(0.0, 0.035, edge);
    let rivet = 0;
    if (edge < 0.32) {
      const k = 8;
      const along = Math.min(px, 1 - px) < Math.min(py, 1 - py) ? py : px;
      const s = (along * k - Math.floor(along * k) - 0.5) * (2 / k);
      const r = Math.hypot(s, edge - 0.16);
      rivet = 1 - smoothstep(0.035, 0.062, r);
    }
    const rust = smoothstep(0.52, 0.78, fbm(u, v * 0.5 + 0.25, 6, 51, 5) + (1 - smoothstep(0, 0.5, py)) * 0.16);
    const grain = fbm(u, v, 40, 53, 2);
    return [0.5 * seam + rivet * 0.5 + rust * 0.05 * grain, lerp(0.86, 0.5, rust) * lerp(0.55, 1, seam) + rivet * 0.1 + (grain - 0.5) * 0.14];
  },
  // 8 m tile of poured concrete: board marks, form joints, tie holes, damp stains.
  concrete(u, v) {
    const jy = Math.abs(((v * 4) % 1) - 0.5) * 2; // 1 at the joint
    const jx = Math.abs(((u * 2) % 1) - 0.5) * 2;
    const joint = Math.max(smoothstep(0.965, 1, jy), smoothstep(0.985, 1, jx));
    const boards = tile(u, v, 64, 61) * 0.3 + tile(0.5, v, 64, 63) * 0.7;
    const hx = ((u * 4) % 1) - 0.5;
    const hy = ((v * 4) % 1) - 0.5;
    const hole = 1 - smoothstep(0.035, 0.055, Math.hypot(hx, hy));
    const stain = fbm(u, v, 5, 67, 5);
    const drip = smoothstep(0.5, 0.85, tile(u, 0.5, 28, 69)) * fbm(u, v, 6, 71, 2);
    const grain = tile(u, v, 128, 73);
    return [
      0.6 - joint * 0.35 - hole * 0.4 + boards * 0.12 + grain * 0.08,
      0.62 + (stain - 0.5) * 0.5 + boards * 0.08 - joint * 0.2 - hole * 0.25 - drip * 0.18 + grain * 0.07,
    ];
  },
  // Clean painted sheet with a little dirt, for cabins, hulls and blades.
  paint(u, v) {
    const px = Math.abs(((u * 2) % 1) - 0.5) * 2;
    const seam = smoothstep(0.985, 1, px);
    const dirt = fbm(u, v, 5, 81, 5);
    const chips = smoothstep(0.7, 0.76, fbm(u, v, 22, 83, 3));
    return [0.6 - seam * 0.25 - chips * 0.12, 0.9 + (dirt - 0.5) * 0.3 - seam * 0.2 - chips * 0.35];
  },
};

const BUMP = { stone: 3.2, rock: 7, steel: 2.2, concrete: 1.6, paint: 1 };

/** Pixels of a surface: { shade, normal } RGBA arrays. */
export function draw(name, size) {
  const paint = PAINTERS[name];
  const height = new Float32Array(size * size);
  const shade = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [h, s] = paint((x + 0.5) / size, (y + 0.5) / size);
      const i = y * size + x;
      height[i] = h;
      const c = clamp(s, 0, 1) * 255;
      shade[i * 4] = c;
      shade[i * 4 + 1] = c;
      shade[i * 4 + 2] = c;
      shade[i * 4 + 3] = 255;
    }
  }
  const normal = new Uint8ClampedArray(size * size * 4);
  const at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  const k = (BUMP[name] * size) / 512;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (at(x - 1, y) - at(x + 1, y)) * k;
      const ny = (at(x, y - 1) - at(x, y + 1)) * k;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      normal[i] = (nx / len) * 127.5 + 127.5;
      normal[i + 1] = (ny / len) * 127.5 + 127.5;
      normal[i + 2] = (1 / len) * 127.5 + 127.5;
      normal[i + 3] = 255;
    }
  }
  return { shade, normal };
}

function toTexture(pixels, size, anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas.getContext('2d').putImageData(new ImageData(pixels, size, size), 0, 0);
  const t = new CanvasTexture(canvas);
  t.flipY = false; // keeps v pointing the way the normals were computed
  t.colorSpace = NoColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = anisotropy;
  return t;
}

/** { map, normalMap } for a surface. In node (tests) both are 1x1 blanks. */
export function surfaceTextures(name, size, anisotropy = 4) {
  if (typeof document === 'undefined') {
    const blank = () => new DataTexture(new Uint8Array([200, 200, 255, 255]), 1, 1);
    return { map: blank(), normalMap: blank() };
  }
  const { shade, normal } = draw(name, size);
  return { map: toTexture(shade, size, anisotropy), normalMap: toTexture(normal, size, anisotropy) };
}
