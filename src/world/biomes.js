// Art direction: every colour and mood of the world in one place.
// Colours are written in sRGB hex and live as linear THREE.Color, so they can be blended.
import { Color, MathUtils, Vector3 } from 'three';

const DEG = MathUtils.DEG2RAD;

/** Keys that hold colours; they blend per channel. */
export const COLOR_KEYS = [
  // terrain
  'rock', 'rockDark', 'rockLight', 'ground', 'ground2', 'shore', 'snow', 'emissive',
  // water
  'waterDeep', 'waterShallow', 'foam',
  // sky and light
  'horizon', 'mid', 'zenith', 'glow', 'sun', 'ambSky', 'ambGround', 'cloudLit', 'cloudDark', 'peaks', 'aurora', 'mote', 'fog',
];

/** Keys that hold plain numbers, with the value used when a biome does not mention them. */
export const NUMBER_DEFAULTS = {
  strata: 0.35, // how visible the horizontal rock layers are
  strataScale: 1, // more is thinner layers
  lava: 0, // glowing cracks
  coverLo: 0.62, coverHi: 0.8, // how flat it must be for grass or sand to hold (normal.y)
  moss: 0, // greenery climbing the walls
  snowLine: 900, // height in metres where snow begins
  gloss: 0.06, // specular of the rock (ice is glossy)
  wave: 1, // water ripple strength
  clarity: 1, // how deep the turquoise reaches
  waterGlow: 0, // bioluminescence in the foam, lava reflections
  sunPower: 3, sunSize: 1, sunAz: 40, sunEl: 35, // azimuth in degrees from -Z towards +X
  ambient: 1,
  midH: 0.22, glowPow: 12, glowWide: 0.25,
  density: 0.00062, mist: 0, mistFall: 0.05,
  cloudCover: 0.45, stars: 0, moon: 0, auroraPower: 0, snowPeaks: 1,
  exposure: 1,
  motes: 0, moteFall: 0, moteSize: 1, moteGlow: 0, motePetal: 0, // things in the air; petal 1 is a tumbling flake
};
export const NUMBER_KEYS = Object.keys(NUMBER_DEFAULTS);

const RAW = {
  alpine: {
    name: { en: 'Alpine Morning', es: 'Mañana alpina' },
    rock: '#8d8a86', rockDark: '#4d5058', rockLight: '#c0b8aa', ground: '#5f8a2c', ground2: '#8fa53d', shore: '#a49a83',
    snow: '#f4f8ff', emissive: '#000000',
    waterDeep: '#0d5a72', waterShallow: '#3fc9bd', foam: '#f2fbff',
    horizon: '#cfe3ee', mid: '#7fb6e6', zenith: '#2468b8', glow: '#ffe2b0', sun: '#fff0d6', ambSky: '#9cc4ee', ambGround: '#8a8a62',
    cloudLit: '#ffffff', cloudDark: '#a9bfd6', peaks: '#7f9cc0', aurora: '#000000', mote: '#fffbe0',
    clarity: 2.2, strata: 0.3, coverLo: 0.55, coverHi: 0.74, moss: 0.35, snowLine: 185, ambient: 1.15, sunPower: 3.7, sunAz: 62, sunEl: 44,
    cloudCover: 0.5, motes: 0.12, moteSize: 0.5, density: 0.0005,
    props: [
      { kind: 'pine', count: 1, tint: '#ffffff', slope: 0.56, top: 330, scale: [0.8, 1.7] },
      { kind: 'birch', count: 0.22, tint: '#ffffff', slope: 0.7, top: 60, scale: [0.8, 1.25] },
      { kind: 'boulder', count: 0.3, slope: 0.62, top: 400, scale: [0.5, 2.2], near: true },
      { kind: 'bush', count: 0.4, tint: '#7da038', slope: 0.62, top: 150, scale: [0.6, 1.5] },
      { kind: 'reed', count: 0.5, tint: '#9fb04a', shoreMax: 5, scale: [0.7, 1.3] },
    ],
    falls: 0.3,
  },
  desert: {
    name: { en: 'Red Canyon', es: 'Cañón rojo' },
    rock: '#c87048', rockDark: '#8f4a36', rockLight: '#f0bd8a', ground: '#d98f52', ground2: '#b9a24f', shore: '#e8bd84',
    snow: '#ffffff', emissive: '#000000',
    waterDeep: '#0a5a62', waterShallow: '#5fd0b4', foam: '#fff1dc',
    horizon: '#ffc98a', mid: '#f3a983', zenith: '#4a78b8', glow: '#ffb45a', sun: '#ffd6a2', ambSky: '#b9c6f0', ambGround: '#cf9068',
    cloudLit: '#ffe2bd', cloudDark: '#c48a8e', peaks: '#b0705c', aurora: '#000000', mote: '#ffdca6',
    ambient: 1.3, clarity: 1.8, strata: 1, strataScale: 1, coverLo: 0.78, coverHi: 0.93, sunPower: 4.4, sunAz: 38, sunEl: 27, midH: 0.3, glowPow: 7, glowWide: 0.4,
    cloudCover: 0.32, snowPeaks: 0, motes: 0.5, moteSize: 0.8, density: 0.00055, exposure: 0.95,
    props: [
      { kind: 'saguaro', count: 0.34, tint: '#ffffff', slope: 0.74, top: 220, scale: [0.8, 1.5] },
      { kind: 'boulder', count: 0.4, slope: 0.62, top: 300, scale: [0.6, 2.6], near: true },
      { kind: 'bush', count: 0.6, tint: '#a3a04c', slope: 0.62, top: 220, scale: [0.4, 1.1] },
      { kind: 'reed', count: 0.5, tint: '#c2b45a', shoreMax: 5, scale: [0.6, 1.2] },
    ],
    falls: 0.05,
  },
  jungle: {
    name: { en: 'Emerald Karst', es: 'Karst esmeralda' },
    rock: '#8f8f7c', rockDark: '#4a5040', rockLight: '#cfc8a8', ground: '#3f8a22', ground2: '#7fae2a', shore: '#d8c68c',
    snow: '#ffffff', emissive: '#000000',
    waterDeep: '#00594e', waterShallow: '#38d8ae', foam: '#f4fff4',
    horizon: '#dcefd8', mid: '#8fd0dc', zenith: '#2c86c4', glow: '#fff0b0', sun: '#fff2cc', ambSky: '#a4d4dc', ambGround: '#6f9440',
    cloudLit: '#ffffff', cloudDark: '#a8c8cc', peaks: '#6fa08c', aurora: '#000000', mote: '#f4ffb0',
    clarity: 1.8, strata: 0.3, coverLo: 0.42, coverHi: 0.62, moss: 0.95, sunPower: 3.7, sunAz: -48, sunEl: 48, midH: 0.26, snowPeaks: 0,
    cloudCover: 0.55, mist: 0.0011, mistFall: 0.045, density: 0.0006, motes: 0.5, moteSize: 0.7, moteGlow: 0.4,
    props: [
      { kind: 'broadleaf', count: 0.78, tint: '#ffffff', slope: 0.5, top: 380, scale: [0.8, 1.7] },
      { kind: 'palm', count: 0.3, tint: '#ffffff', slope: 0.6, top: 60, scale: [0.8, 1.4] },
      { kind: 'bush', count: 0.9, tint: '#4f9a2a', slope: 0.62, top: 300, scale: [0.8, 2.4] },
      { kind: 'boulder', count: 0.15, slope: 0.62, top: 200, scale: [0.6, 1.8], near: true },
      { kind: 'reed', count: 0.6, tint: '#7cb83a', shoreMax: 5, scale: [0.8, 1.6] },
    ],
    falls: 0.75,
  },
  sakura: {
    name: { en: 'Blossom Valley', es: 'Valle de los cerezos' },
    rock: '#77727a', rockDark: '#41404e', rockLight: '#b3a5a6', ground: '#6f8f3c', ground2: '#a8a04a', shore: '#b5a493',
    snow: '#fff2f4', emissive: '#000000',
    waterDeep: '#15506e', waterShallow: '#6cc9c4', foam: '#fff4f6',
    horizon: '#ffd9cf', mid: '#e9b4c8', zenith: '#6f8fce', glow: '#ffcf9a', sun: '#ffe0bd', ambSky: '#c4b8e4', ambGround: '#a37a70',
    cloudLit: '#fff0ea', cloudDark: '#c9a4c0', peaks: '#9a86b4', aurora: '#000000', mote: '#f28fb4',
    clarity: 1.8, strata: 0.3, coverLo: 0.5, coverHi: 0.7, moss: 0.5, snowLine: 260, sunPower: 3.8, sunAz: 34, sunEl: 32, midH: 0.3, glowPow: 8, glowWide: 0.35,
    cloudCover: 0.5, mist: 0.0009, mistFall: 0.05, density: 0.0006, motes: 1, moteFall: 1.3, moteSize: 1.6, motePetal: 1,
    props: [
      { kind: 'blossom', count: 0.78, tint: '#ffffff', slope: 0.55, top: 260, scale: [0.8, 1.6] },
      { kind: 'pine', count: 0.3, tint: '#a9c4a0', slope: 0.55, top: 330, scale: [0.8, 1.5] },
      { kind: 'bush', count: 0.5, tint: '#ef9ab8', slope: 0.62, top: 160, scale: [0.5, 1.3] },
      { kind: 'boulder', count: 0.3, slope: 0.62, top: 300, scale: [0.5, 2], near: true },
      { kind: 'reed', count: 0.5, tint: '#a9b45a', shoreMax: 5, scale: [0.7, 1.3] },
    ],
    falls: 0.45,
  },
  arctic: {
    name: { en: 'Glacier Fjord', es: 'Fiordo glaciar' },
    rock: '#84aecb', rockDark: '#3f688c', rockLight: '#d2eefa', ground: '#e8f2fa', ground2: '#cfe2f0', shore: '#a9c2d2',
    snow: '#f6fbff', emissive: '#1a7fc0',
    waterDeep: '#0d4f72', waterShallow: '#56d2e0', foam: '#ffffff',
    horizon: '#e4eef6', mid: '#a4cbe8', zenith: '#3f7fc0', glow: '#ffe6cc', sun: '#fff0e0', ambSky: '#a8cdf0', ambGround: '#93aecb',
    cloudLit: '#ffffff', cloudDark: '#b4c6da', peaks: '#a4bedc', aurora: '#000000', mote: '#ffffff',
    clarity: 1.6, strata: 0.55, strataScale: 0.7, coverLo: 0.5, coverHi: 0.66, snowLine: 70, gloss: 0.4, sunPower: 3.3, sunAz: -36, sunEl: 26, midH: 0.2,
    cloudCover: 0.42, mist: 0.0007, mistFall: 0.06, density: 0.00062, motes: 1, moteFall: 2.2, moteSize: 1, exposure: 1.02,
    props: [
      { kind: 'snowpine', count: 0.34, tint: '#ffffff', slope: 0.55, top: 160, scale: [0.7, 1.4] },
      { kind: 'ice', count: 0.7, tint: '#bfe6fa', slope: 0, shoreMin: -7, shoreMax: 9, scale: [0.5, 2] },
      { kind: 'boulder', count: 0.3, slope: 0.62, top: 300, scale: [0.6, 2.4], near: true },
    ],
    falls: 0.25,
  },
  volcanic: {
    name: { en: 'Ember Rift', es: 'Grieta de brasas' },
    rock: '#564c56', rockDark: '#1f1b22', rockLight: '#86706e', ground: '#3a3036', ground2: '#5c4540', shore: '#2c262c',
    snow: '#6a5a5e', emissive: '#ff4a08',
    waterDeep: '#12182c', waterShallow: '#4a3a58', foam: '#ffb48a',
    horizon: '#ff9a5a', mid: '#a04a72', zenith: '#2a2558', glow: '#ff7030', sun: '#ff9a5c', ambSky: '#8288cc', ambGround: '#8a4c48',
    cloudLit: '#ff9a68', cloudDark: '#5a3a68', peaks: '#5a3048', aurora: '#000000', mote: '#ff7a24',
    strata: 0.5, strataScale: 1.3, lava: 1, coverLo: 0.8, coverHi: 0.95, gloss: 0.22, sunPower: 3.4, sunAz: 26, sunEl: 21, midH: 0.34, glowPow: 5, glowWide: 0.3,
    ambient: 1.25, cloudCover: 0.62, snowPeaks: 0, density: 0.00062, motes: 1, moteFall: -2.4, moteSize: 1, moteGlow: 1, exposure: 1.1, waterGlow: 0.35,
    props: [
      { kind: 'deadtree', count: 0.3, tint: '#3a2c2c', slope: 0.55, top: 200, scale: [0.8, 1.6] },
      { kind: 'boulder', count: 0.8, slope: 0.62, top: 300, scale: [0.6, 2.8], near: true },
    ],
    falls: 0.6, lavaFalls: true,
  },
  night: {
    name: { en: 'Aurora Night', es: 'Noche de aurora' },
    rock: '#7c87a0', rockDark: '#39435a', rockLight: '#aab6d0', ground: '#3f6a62', ground2: '#5a8478', shore: '#7484a0',
    snow: '#dfeaff', emissive: '#000000',
    waterDeep: '#052338', waterShallow: '#1c7f96', foam: '#9ffff0',
    horizon: '#4a7894', mid: '#24406e', zenith: '#0a1638', glow: '#86a8e0', sun: '#b9d0ff', ambSky: '#7c96cc', ambGround: '#4a5a78',
    cloudLit: '#6f8cc0', cloudDark: '#22345c', peaks: '#31507c', aurora: '#3cffb0', mote: '#c8ff70',
    strata: 0.25, coverLo: 0.52, coverHi: 0.72, moss: 0.3, snowLine: 120, gloss: 0.15, sunPower: 2.1, sunAz: 17, sunEl: 24, midH: 0.3, glowPow: 20, glowWide: 0.15,
    ambient: 1, cloudCover: 0.25, stars: 1, moon: 1, auroraPower: 1, density: 0.00055, motes: 0.6, moteSize: 1, moteGlow: 1, exposure: 1.25, waterGlow: 1,
    props: [
      { kind: 'pine', count: 0.95, tint: '#8fb0c0', slope: 0.56, top: 330, scale: [0.8, 1.7] },
      { kind: 'boulder', count: 0.3, slope: 0.62, top: 300, scale: [0.5, 2.2], near: true },
      { kind: 'bush', count: 0.3, tint: '#4a7f78', slope: 0.62, top: 150, scale: [0.6, 1.4] },
      { kind: 'reed', count: 0.5, tint: '#6fa09a', shoreMax: 5, scale: [0.7, 1.3] },
    ],
    falls: 0.45,
  },
};

/** An empty palette with every blendable field, ready for mixBiome(). */
export function createPalette() {
  const p = { id: '', name: null, sunDir: new Vector3() };
  for (const k of COLOR_KEYS) p[k] = new Color();
  for (const k of NUMBER_KEYS) p[k] = 0;
  return p;
}

function build(id, raw) {
  const p = Object.assign(createPalette(), NUMBER_DEFAULTS, raw, { id });
  for (const k of COLOR_KEYS) p[k] = new Color(raw[k] ?? raw.horizon);
  const el = p.sunEl * DEG;
  const az = p.sunAz * DEG;
  p.sunDir = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  p.props = raw.props.map((r) => ({ slope: 0, top: 1e4, shoreMin: 1.5, shoreMax: Infinity, ...r, tint: new Color(r.tint ?? raw.rock) }));
  return p;
}

/** Every biome by id. */
export const BIOMES = Object.fromEntries(Object.entries(RAW).map(([id, raw]) => [id, build(id, raw)]));

/** Blend two palettes into `out`: t = 0 is a, t = 1 is b. Name, id and props come from the nearer one. */
export function mixBiome(out, a, b, t) {
  const main = t < 0.5 ? a : b;
  out.id = main.id;
  out.name = main.name;
  out.props = main.props;
  out.falls = main.falls;
  out.lavaFalls = main.lavaFalls;
  for (let i = 0; i < COLOR_KEYS.length; i++) out[COLOR_KEYS[i]].lerpColors(a[COLOR_KEYS[i]], b[COLOR_KEYS[i]], t);
  for (let i = 0; i < NUMBER_KEYS.length; i++) out[NUMBER_KEYS[i]] = a[NUMBER_KEYS[i]] + (b[NUMBER_KEYS[i]] - a[NUMBER_KEYS[i]]) * t;
  out.sunDir.lerpVectors(a.sunDir, b.sunDir, t).normalize();
  return out;
}
