// Shared bits of the effects: procedural textures, light uniforms and small GLSL helpers.
import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, Vector3 } from 'three';
import { hash2 } from '../core/rng.js';

const fade = (t) => t * t * (3 - 2 * t);

/** Value noise that repeats every `period` cells. */
function tileNoise(x, y, period, seed) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const u = fade(x - xi);
  const v = fade(y - yi);
  const at = (i, j) => hash2(((i % period) + period) % period, ((j % period) + period) % period, seed) / 4294967296;
  const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * u;
  const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * u;
  return a + (b - a) * v;
}

function tileFbm(x, y, period, seed, octaves) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * tileNoise(x, y, period, seed + o * 31);
    norm += amp;
    x *= 2;
    y *= 2;
    period *= 2;
    amp *= 0.55;
  }
  return sum / norm;
}

const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));

let noise = null;

/** Tileable RGBA noise: r coarse fbm, g fine fbm, b ridged foam, a cells of droplets. */
export function noiseTexture() {
  if (noise) return noise;
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = i / n;
      const y = j / n;
      const o = (j * n + i) * 4;
      const coarse = tileFbm(x * 6, y * 6, 6, 11, 5);
      const fine = tileFbm(x * 22, y * 22, 22, 47, 4);
      const ridge = 1 - Math.abs(tileFbm(x * 9, y * 9, 9, 83, 4) * 2 - 1);
      data[o] = byte((coarse - 0.5) * 1.8 + 0.5);
      data[o + 1] = byte((fine - 0.5) * 1.9 + 0.5);
      data[o + 2] = byte(ridge ** 3);
      data[o + 3] = byte(droplets(x * 24, y * 24, 24));
    }
  }
  noise = new DataTexture(data, n, n, RGBAFormat);
  noise.wrapS = noise.wrapT = RepeatWrapping;
  noise.magFilter = LinearFilter;
  noise.minFilter = LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.anisotropy = 4;
  noise.colorSpace = NoColorSpace;
  noise.needsUpdate = true;
  return noise;
}

function droplets(x, y, period) {
  let best = 0;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % period) + period) % period;
      const cy = (((yi + j) % period) + period) % period;
      const h = hash2(cx, cy, 5);
      const r = 0.1 + ((h & 255) / 255) ** 3 * 0.42;
      const px = xi + i + 0.2 + (((h >>> 8) & 255) / 255) * 0.6;
      const py = yi + j + 0.2 + (((h >>> 16) & 255) / 255) * 0.6;
      best = Math.max(best, 1 - Math.hypot(x - px, y - py) / r);
    }
  }
  return Math.max(0, best);
}

let sprites = null;

/** 2x2 atlas of particle sprites (r density, gb fake normal): two puffs, a splatter and a wisp. */
export function spriteTexture() {
  if (sprites) return sprites;
  const s = 128;
  const n = s * 2;
  const density = new Float32Array(n * n);
  const shapes = [
    (x, y, r) => Math.max(0, 1 - r * r) ** 1.2 * (0.35 + 1.1 * tileFbm(x * 3 + 7, y * 3 + 3, 64, 3, 5)) - r * 0.16,
    (x, y, r) => Math.max(0, 1 - r) * (0.2 + 2 * tileFbm(x * 2.4 + 21, y * 2.4 + 11, 64, 19, 5) ** 1.6),
    (x, y, r) => {
      // Torn water: a ragged core that breaks up into drops.
      const torn = tileFbm(x * 4.5 + 13, y * 4.5 + 27, 64, 71, 4);
      const drops = droplets(x * 8 + 32, y * 8 + 32, 64);
      return Math.max(Math.max(0, torn - 0.22 - r * 0.5) * 2.2, drops * (1 - r) * 1.3) * Math.min(1, (1 - r) * 4);
    },
    (x, y, r) => Math.max(0, 1 - Math.hypot(x, y * 1.7)) * (0.2 + 1.5 * tileFbm(x * 1.5 + 9, y * 6 + 5, 64, 91, 4) ** 1.4) * (r < 1 ? 1 : 0),
  ];
  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * s;
    const oy = Math.floor(t / 2) * s;
    for (let j = 0; j < s; j++) {
      for (let i = 0; i < s; i++) {
        const x = ((i + 0.5) / s) * 2.08 - 1.04;
        const y = ((j + 0.5) / s) * 2.08 - 1.04;
        const r = Math.hypot(x, y);
        density[(oy + j) * n + ox + i] = r >= 1 ? 0 : Math.min(1, Math.max(0, shapes[t](x, y, r)));
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  const at = (i, j) => density[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const o = (j * n + i) * 4;
      // Mix a sphere normal with the slope of the density: cheap volume for smoke and spray.
      const x = (((i % s) + 0.5) / s) * 2 - 1;
      const y = (((j % s) + 0.5) / s) * 2 - 1;
      const dx = (at(i - 3, j) - at(i + 3, j)) * 1.6;
      const dy = (at(i, j - 3) - at(i, j + 3)) * 1.6;
      data[o] = byte(at(i, j));
      data[o + 1] = byte((x * 0.55 + dx) * 0.5 + 0.5);
      data[o + 2] = byte((y * 0.55 + dy) * 0.5 + 0.5);
      data[o + 3] = 255;
    }
  }
  sprites = new DataTexture(data, n, n, RGBAFormat);
  sprites.magFilter = LinearFilter;
  sprites.minFilter = LinearMipmapLinearFilter;
  sprites.generateMipmaps = true;
  sprites.colorSpace = NoColorSpace;
  sprites.needsUpdate = true;
  return sprites;
}

/** Light seen by every effect; FX.update copies the world's sun and palette here. */
export function createLight() {
  return {
    uTime: { value: 0 },
    uSunDir: { value: new Vector3(-0.45, 0.8, -0.3).normalize() },
    uSunView: { value: new Vector3(0, 1, 0) },
    uSunColor: { value: new Color(1.0, 0.93, 0.82) },
    uAmbient: { value: new Color(0.42, 0.5, 0.6) },
    uNoise: { value: null },
  };
}

/** Light added to the picture. Straight to the screen (low quality) it is added after encoding, so it stays unencoded. */
export const OUTPUT_LIGHT = /* glsl */ `
  #include <tonemapping_fragment>`;

/** Every solid effect ends like this: tone mapping only acts when drawing straight to the screen. */
export const OUTPUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;
