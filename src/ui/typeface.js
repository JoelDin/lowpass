// "Lowpass Stencil": the game's own typeface, drawn and compiled at runtime.
//
// The letters follow the chamfered, all-straight-lines style painted on aircraft tails. Every glyph
// is a set of centre lines inside a box; a stroke width turns them into outlines, so each weight
// comes from the same drawing. The outlines are then packed into a real TrueType font in memory,
// which gives the same look on Windows, macOS and Linux without shipping (or downloading) a file.

export const CAP = 700;
const EM = 1000;
const ASCENT = 950; // ascent + descent are centred on the caps, so text sits centred in its line box
const DESCENT = -250;

/**
 * Strokes of one glyph. `g` holds the centre-line box (l, r, b, t), its middle (x, m), the big
 * chamfer c, the small one k, and h, the length of the open terminals of C, S, 2…
 * A stroke is a list of [x, y]; `closed` joins its ends, `free` skips clipping
 * to the glyph box and `width` replaces the stroke width.
 */
const closed = (pts) => Object.assign(pts, { closed: true });
const free = (pts) => Object.assign(pts, { free: true });
const dot = (x, y, s) => Object.assign(free([[x, y - s / 2], [x, y + s / 2]]), { width: s });

const topArc = (g) => [[g.l, g.t - g.c], [g.l + g.c, g.t], [g.r - g.c, g.t], [g.r, g.t - g.c]];
const botArc = (g) => [[g.r, g.b + g.c], [g.r - g.c, g.b], [g.l + g.c, g.b], [g.l, g.b + g.c]];

// [box width, strokes]
const GLYPHS = {
  A: [480, (g) => [[[g.l, g.b], ...topArc(g), [g.r, g.b]], [[g.l, 265], [g.r, 265]]]],
  B: [480, (g) => [
    closed([[g.l, g.b], [g.l, g.t], [g.r - g.c, g.t], [g.r, g.t - g.c], [g.r, g.m + g.k], [g.r - g.k, g.m], [g.r, g.m - g.k], [g.r, g.b + g.c], [g.r - g.c, g.b]]),
    [[g.l, g.m], [g.r - g.k, g.m]]]],
  C: [470, (g) => [[[g.r, g.t - g.h], ...topArc(g).reverse(), ...botArc(g).reverse(), [g.r, g.b + g.h]]]],
  D: [480, (g) => [closed([[g.l, g.b], [g.l, g.t], [g.r - g.c, g.t], [g.r, g.t - g.c], [g.r, g.b + g.c], [g.r - g.c, g.b]])]],
  E: [430, (g) => [[[g.r, g.t], [g.l, g.t], [g.l, g.b], [g.r, g.b]], [[g.l, g.m], [g.r - 25, g.m]]]],
  F: [420, (g) => [[[g.r, g.t], [g.l, g.t], [g.l, g.b]], [[g.l, g.m - 10], [g.r - 25, g.m - 10]]]],
  G: [480, (g) => [[[g.r, g.t - g.h], ...topArc(g).reverse(), ...botArc(g).reverse(), [g.r, 330], [g.x, 330]]]],
  H: [480, (g) => [[[g.l, g.b], [g.l, g.t]], [[g.r, g.b], [g.r, g.t]], [[g.l, g.m], [g.r, g.m]]]],
  I: [0, (g) => [[[g.x, g.b], [g.x, g.t]]]],
  J: [440, (g) => [[[g.r, g.t], ...botArc(g), [g.l, g.b + g.h]]]],
  K: [480, (g) => [[[g.l, g.b], [g.l, g.t]], [[g.r + 5, g.t], [g.l + g.w * 0.75, g.m], [g.r + 5, g.b]]]],
  L: [410, (g) => [[[g.l, g.t], [g.l, g.b], [g.r, g.b]]]],
  M: [600, (g) => [[[g.l, g.b], [g.l, g.t]], [[g.r, g.b], [g.r, g.t]], [[g.l + 10, g.t], [g.x, 250], [g.r - 10, g.t]]]],
  N: [500, (g) => [[[g.l, g.b], [g.l, g.t]], [[g.r, g.b], [g.r, g.t]], [[g.l + 5, g.t], [g.r - 5, g.b]]]],
  O: [480, (g) => [closed([...topArc(g), ...botArc(g)])]],
  P: [470, (g) => [[[g.l, g.b], [g.l, g.t], [g.r - g.c, g.t], [g.r, g.t - g.c], [g.r, 290 + g.c], [g.r - g.c, 290], [g.l, 290]]]],
  Q: [480, (g) => [closed([...topArc(g), ...botArc(g)]), [[g.x + 10, 210], [g.r + 20, g.b - 10]]]],
  R: [480, (g) => [[[g.l, g.b], [g.l, g.t], [g.r - g.c, g.t], [g.r, g.t - g.c], [g.r, 320 + g.k], [g.r - g.k, 320], [g.l, 320]], [[g.r - g.k, 320], [g.r, 320 - g.k], [g.r, g.b]]]],
  S: [460, (g) => [[[g.r, g.t - g.h], ...topArc(g).reverse(), [g.l, g.m + g.k], [g.l + g.k, g.m], [g.r - g.k, g.m], [g.r, g.m - g.k], ...botArc(g), [g.l, g.b + g.h]]]],
  T: [450, (g) => [[[g.l, g.t], [g.r, g.t]], [[g.x, g.b], [g.x, g.t]]]],
  U: [480, (g) => [[[g.l, g.t], ...botArc(g).reverse(), [g.r, g.t]]]],
  V: [500, (g) => [[[g.l - 10, g.t], [g.x, g.b - 15], [g.r + 10, g.t]]]],
  W: [700, (g) => [[[g.l - 5, g.t], [g.l + g.s * 0.27, g.b], [g.x, 520], [g.r - g.s * 0.27, g.b], [g.r + 5, g.t]]]],
  X: [500, (g) => [[[g.l, g.t], [g.r, g.b]], [[g.r, g.t], [g.l, g.b]]]],
  Y: [490, (g) => [[[g.l - 5, g.t], [g.x, 300], [g.r + 5, g.t]], [[g.x, 330], [g.x, g.b]]]],
  Z: [460, (g) => [[[g.l, g.t], [g.r, g.t], [g.l, g.b], [g.r, g.b]]]],
  // Digits share one advance width, so counters never jitter.
  0: [470, (g) => [closed([...topArc(g), ...botArc(g)])]],
  1: [470, (g) => [[[g.x + 5, g.b], [g.x + 5, g.t]], [[g.x + 5, g.t], [g.x - 135, g.t - 140]], [[g.l + 45, g.b], [g.r - 35, g.b]]]],
  2: [470, (g) => [[[g.l, g.t - g.h], ...topArc(g), [g.r, 405], [g.l, 165], [g.l, g.b], [g.r, g.b]]]],
  3: [470, (g) => [[[g.l, g.t - g.h], ...topArc(g), [g.r, g.m + g.k], [g.r - g.k, g.m], [g.r, g.m - g.k], ...botArc(g), [g.l, g.b + g.h]], [[g.l + 110, g.m], [g.r - g.k, g.m]]]],
  4: [470, (g) => [[[g.x + 15, g.t], [g.l, 215], [g.l, 175], [g.r, 175]], [[g.r - 75, 400], [g.r - 75, g.b]]]],
  5: [470, (g) => [[[g.r, g.t], [g.l, g.t], [g.l, 390], [g.r - g.c, 390], [g.r, 390 - g.c], ...botArc(g), [g.l, g.b + g.h]]]],
  6: [470, (g) => [[[g.r, g.t - g.h], ...topArc(g).reverse(), ...botArc(g).reverse(), [g.r, 385 - g.c], [g.r - g.c, 385], [g.l, 385]]]],
  7: [470, (g) => [[[g.l, g.t], [g.r, g.t], [g.r, g.t - 90], [g.x - 45, g.b]]]],
  8: [470, (g) => [
    closed([[g.l + g.k, g.m], [g.l, g.m + g.k], ...topArc(g), [g.r, g.m + g.k], [g.r - g.k, g.m]]),
    closed([[g.l + g.k, g.m], [g.r - g.k, g.m], [g.r, g.m - g.k], ...botArc(g), [g.l, g.m - g.k]])]],
  9: [470, (g) => [[[g.l, g.b + g.h], ...botArc(g).reverse(), ...topArc(g).reverse(), [g.l, 315 + g.c], [g.l + g.c, 315], [g.r, 315]]]],

  // The typeface is all capitals, except for the letters that units need: km, km/h, kt.
  k: [380, (g) => [[[g.l, g.b], [g.l, g.t]], [[g.r + 5, 480], [g.l + g.w * 0.7, 250], [g.r + 5, g.b]]]],
  m: [600, (g) => [[[g.l, g.b], [g.l, 480]], [[g.l, 480 - g.w / 2], [g.r - 75, 480 - g.w / 2], [g.r, 405 - g.w / 2], [g.r, g.b]], [[g.x, 480 - g.w / 2], [g.x, g.b]]]],
  h: [410, (g) => [[[g.l, g.b], [g.l, g.t]], [[g.l, 480 - g.w / 2], [g.r - 75, 480 - g.w / 2], [g.r, 405 - g.w / 2], [g.r, g.b]]]],
  t: [320, (g) => [[[g.l + 30, 640], [g.l + 30, g.b + 60], [g.l + 90, g.b], [g.r, g.b]], [[g.l - 40, 480 - g.w / 2], [g.r, 480 - g.w / 2]]]],

  ' ': [170, () => []],
  '.': [0, (g) => [dot(g.x, g.w / 2, g.w)]],
  ',': [0, (g) => [free([[g.x, g.w], [g.x, 0], [g.x - 45, -95]])]],
  ':': [0, (g) => [dot(g.x, 130 + g.w / 2, g.w), dot(g.x, 570 - g.w / 2, g.w)]],
  '!': [0, (g) => [dot(g.x, g.w / 2, g.w), [[g.x, 130 + g.w], [g.x, g.t]]]],
  '¡': [0, (g) => [dot(g.x, 700 - g.w / 2, g.w), [[g.x, 570 - g.w], [g.x, g.b]]]],
  '?': [440, (g) => [[[g.l, g.t - g.h], ...topArc(g), [g.r, 430], [g.x, 330], [g.x, 215]], dot(g.x, g.w / 2, g.w)]],
  '¿': [440, (g) => [[[g.r, g.b + g.h], ...botArc(g), [g.l, 270], [g.x, 370], [g.x, 485]], dot(g.x, 700 - g.w / 2, g.w)]],
  '-': [300, (g) => [[[g.l, g.m], [g.r, g.m]]]],
  '+': [420, (g) => [[[g.l, g.m], [g.r, g.m]], free([[g.x, 140], [g.x, 560]])]],
  '−': [420, (g) => [[[g.l, g.m], [g.r, g.m]]]],
  '=': [420, (g) => [[[g.l, 250], [g.r, 250]], [[g.l, 450], [g.r, 450]]]],
  '×': [430, (g) => [free([[g.l, g.m - 175], [g.r, g.m + 175]]), free([[g.l, g.m + 175], [g.r, g.m - 175]])]],
  '/': [400, (g) => [[[g.r, g.t], [g.l, g.b]]]],
  '%': [620, (g) => [[[g.r - 70, g.t], [g.l + 70, g.b]], dot(g.l + 45, 580, 190), dot(g.r - 45, 120, 190)]],
  '(': [240, (g) => [[[g.r, g.t], [g.l, g.t - 130], [g.l, g.b + 130], [g.r, g.b]]]],
  ')': [240, (g) => [[[g.l, g.t], [g.r, g.t - 130], [g.r, g.b + 130], [g.l, g.b]]]],
  "'": [0, (g) => [[[g.x, g.t], [g.x, 500]]]],
  '"': [270, (g) => [[[g.l, g.t], [g.l, 500]], [[g.r, g.t], [g.r, 500]]]],
  '·': [0, (g) => [dot(g.x, g.m, g.w)]],
  '°': [290, (g) => [closed([[g.l, 480], [g.l, g.t], [g.r, g.t], [g.r, 480]])]],
  '#': [540, (g) => [[[g.l, 240], [g.r, 240]], [[g.l, 460], [g.r, 460]], [[190, g.b], [190, g.t]], [[350, g.b], [350, g.t]]]],
  '_': [440, (g) => [[[g.l, g.b], [g.r, g.b]]]],
};

// Letters built on another one: [base, mark]
const MARKED = {
  Á: ['A', 'acute'], É: ['E', 'acute'], Í: ['I', 'acute'], Ó: ['O', 'acute'], Ú: ['U', 'acute'],
  Ü: ['U', 'dots'], Ñ: ['N', 'tilde'],
};
/** Accents get thinner strokes than the heaviest letters. */
const mark = (w, pts) => Object.assign(free(pts), { width: Math.min(w, 105) });
const MARKS = {
  acute: (x, w) => [mark(w, [[x - 45, 770], [x + 60, 900]])],
  dots: (x, w) => [dot(x - 95, 825, Math.min(w, 105)), dot(x + 95, 825, Math.min(w, 105))],
  tilde: (x, w) => [mark(w, [[x - 135, 800], [x - 55, 850], [x + 55, 800], [x + 135, 850]])],
};

/** Offset a polyline to both sides with mitred joins: one contour if open, a ring if closed. */
function outline(pts, w, extend) {
  const n = pts.length;
  const half = w / 2;
  const dir = (a, b) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  };
  const left = [];
  const right = [];
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const into = i > 0 ? dir(pts[i - 1], p) : pts.closed ? dir(pts[n - 1], p) : null;
    const out = i < n - 1 ? dir(p, pts[i + 1]) : pts.closed ? dir(p, pts[0]) : null;
    if (into && out) {
      let mx = -(into[1] + out[1]);
      let my = into[0] + out[0];
      const len = Math.hypot(mx, my) || 1;
      mx /= len; my /= len;
      const reach = Math.min(half / Math.max(0.05, mx * -out[1] + my * out[0]), w * 3);
      left.push([p[0] + mx * reach, p[1] + my * reach]);
      right.push([p[0] - mx * reach, p[1] - my * reach]);
    } else {
      const d = into || out;
      const e = extend(p) * (into ? 1 : -1);
      const x = p[0] + d[0] * e;
      const y = p[1] + d[1] * e;
      left.push([x - d[1] * half, y + d[0] * half]);
      right.push([x + d[1] * half, y - d[0] * half]);
    }
  }
  right.reverse();
  return pts.closed ? [left, right] : [[...left, ...right]];
}

/** Sutherland-Hodgman against one axis-aligned edge: keep coord * sign <= limit * sign. */
function clip(poly, axis, limit, sign) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const inA = a[axis] * sign <= limit * sign;
    const inB = b[axis] * sign <= limit * sign;
    if (inA) out.push(a);
    if (inA !== inB) {
      const t = (limit - a[axis]) / (b[axis] - a[axis]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/** Outlines of one character for a stroke width: { advance, width, contours: [[x, y]…][] }. */
export function glyph(char, w) {
  const marked = MARKED[char];
  const def = GLYPHS[marked ? marked[0] : char];
  if (!def) return null;
  const width = def[0] ? Math.round(def[0] + (w - 90) * 0.35) : w;
  const side = def[0] ? 46 : 60;
  const g = {
    w, l: w / 2, r: width - w / 2, b: w / 2, t: CAP - w / 2, x: width / 2, m: CAP / 2,
    s: width - w, c: 118, k: 82, h: 150 + w * 0.18,
  };
  const strokes = def[1](g);
  if (marked) strokes.push(...MARKS[marked[1]](g.x, w));

  const contours = [];
  for (const pts of strokes) {
    const near = (v, a, b) => Math.abs(v - a) < 25 || Math.abs(v - b) < 25;
    // Terminals that reach the edge of the box run past it and are then cut flat by the clipping.
    const extend = (p) => (!pts.free && ((def[0] && near(p[0], g.l, g.r)) || near(p[1], g.b, g.t)) && !isTerminal(p, g) ? w * 1.5 : 0);
    for (let poly of outline(pts, pts.width ?? w, extend)) {
      if (!pts.free) {
        poly = clip(clip(clip(clip(poly, 0, 0, -1), 0, width, 1), 1, 0, -1), 1, CAP, 1);
      }
      if (poly.length > 2) contours.push(poly);
    }
  }
  return { advance: width + side * 2, side, width, contours };
}

/** Open ends that stop half-way up a side (C, S, 2, 3…): those keep a square cut where they are. */
function isTerminal(p, g) {
  const onSide = Math.abs(p[0] - g.l) < 25 || Math.abs(p[0] - g.r) < 25;
  const onEdge = Math.abs(p[1] - g.b) < 25 || Math.abs(p[1] - g.t) < 25;
  return onSide && !onEdge && (Math.abs(p[1] - (g.t - g.h)) < 2 || Math.abs(p[1] - (g.b + g.h)) < 2);
}

/** SVG path data of a word on its baseline (y down), for the logo. */
export function wordPath(text, { weight = 150, tracking = 0, slant = 0 } = {}) {
  let x = 0;
  let d = '';
  for (const char of text) {
    const gl = glyph(char, weight);
    if (!gl) continue;
    for (const poly of gl.contours) {
      d += poly.map(([px, py], i) => `${i ? 'L' : 'M'}${(x + px + py * slant).toFixed(1)} ${(-py).toFixed(1)}`).join('') + 'Z';
    }
    x += gl.advance + tracking;
  }
  return { d, width: x - tracking };
}

/* ---------------------------------------------------------------- TrueType */

class Bytes {
  constructor() { this.a = []; }
  u8(v) { this.a.push(v & 255); return this; }
  u16(...vs) { for (const v of vs) this.a.push((v >> 8) & 255, v & 255); return this; }
  u32(...vs) { for (const v of vs) this.a.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
  tag(s) { for (const c of s) this.a.push(c.charCodeAt(0)); return this; }
  pad() { while (this.a.length & 3) this.a.push(0); return this; }
}

/** Compile the glyph set at one stroke width into a TrueType file. */
export function buildFont(w, weightClass) {
  const chars = [...Object.keys(GLYPHS), ...Object.keys(MARKED)].sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
  const glyphs = [{ advance: 500, side: 0, contours: [] }, ...chars.map((c) => glyph(c, w))];

  const glyf = new Bytes();
  const loca = new Bytes();
  const hmtx = new Bytes();
  let maxPoints = 0;
  let maxContours = 0;
  let maxAdvance = 0;
  for (const gl of glyphs) {
    loca.u32(glyf.a.length);
    const polys = gl.contours.map((poly) => poly.map(([x, y]) => [Math.round(x + gl.side), Math.round(y)]));
    const all = polys.flat();
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const xMin = all.length ? Math.min(...xs) : 0;
    hmtx.u16(gl.advance, xMin);
    maxAdvance = Math.max(maxAdvance, gl.advance);
    maxPoints = Math.max(maxPoints, all.length);
    maxContours = Math.max(maxContours, polys.length);
    if (!all.length) continue;
    glyf.u16(polys.length, xMin, Math.min(...ys), Math.max(...xs), Math.max(...ys));
    let end = -1;
    for (const poly of polys) glyf.u16((end += poly.length));
    glyf.u16(0); // no instructions
    for (let i = 0; i < all.length; i++) glyf.u8(i ? 1 : 0x41); // on-curve, 16-bit deltas; first one flags overlaps
    let prev = 0;
    for (const x of xs) { glyf.u16(x - prev); prev = x; }
    prev = 0;
    for (const y of ys) { glyf.u16(y - prev); prev = y; }
    glyf.pad();
  }
  loca.u32(glyf.a.length);

  // Characters to glyph ids. Other lower case letters show the capitals.
  const map = new Map();
  chars.forEach((c, i) => {
    map.set(c.codePointAt(0), i + 1);
    const low = c.toLowerCase();
    if (low !== c && low.length === 1 && !GLYPHS[low]) map.set(low.codePointAt(0), i + 1);
  });
  const alias = { '–': '−', '—': '−', '’': "'", '‘': "'", '“': '"', '”': '"', '\u00a0': ' ', '\u202f': ' ' };
  for (const [from, to] of Object.entries(alias)) map.set(from.codePointAt(0), map.get(to.codePointAt(0)));
  const codes = [...map.keys()].sort((a, b) => a - b);
  const segs = [];
  for (const code of codes) {
    const last = segs[segs.length - 1];
    if (last && last.end === code - 1 && map.get(code) - code === last.delta) last.end = code;
    else segs.push({ start: code, end: code, delta: map.get(code) - code });
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const pow = Math.floor(Math.log2(segs.length));
  const range = 2 * 2 ** pow;
  const cmap = new Bytes().u16(0, 1, 3, 1).u32(12)
    .u16(4, 16 + segs.length * 8, 0, segs.length * 2, range, pow, segs.length * 2 - range)
    .u16(...segs.map((s) => s.end)).u16(0)
    .u16(...segs.map((s) => s.start)).u16(...segs.map((s) => s.delta)).u16(...segs.map(() => 0));

  const names = [[1, 'Lowpass Stencil'], [2, 'Regular'], [3, `LowpassStencil${weightClass}`], [4, 'Lowpass Stencil'], [5, 'Version 1.0'], [6, 'LowpassStencil']];
  const name = new Bytes().u16(0, names.length, 6 + names.length * 12);
  let offset = 0;
  for (const [id, s] of names) { name.u16(3, 1, 0x409, id, s.length * 2, offset); offset += s.length * 2; }
  for (const [, s] of names) for (const c of s) name.u16(c.charCodeAt(0));

  const tables = {
    'OS/2': new Bytes().u16(4, 480, weightClass, 5, 0, 600, 600, 0, 75, 600, 600, 0, 350, 50, 300, 0)
      .u8(2).u8(0).u8(0).u8(0).u8(0).u8(0).u8(0).u8(0).u8(0).u8(0).u32(1, 0, 0, 0).tag('LPAS')
      .u16(0x40, codes[0], codes[codes.length - 1], ASCENT, DESCENT, 0, ASCENT, -DESCENT).u32(1, 0)
      .u16(CAP, CAP, 0, 32, 1),
    cmap,
    glyf,
    head: new Bytes().u32(0x10000, 0x10000, 0, 0x5f0f3cf5).u16(0b11, EM).u32(0, 0, 0, 0)
      .u16(-200, DESCENT, 900, ASCENT, 0, 8, 2, 1, 0),
    hhea: new Bytes().u32(0x10000).u16(ASCENT, DESCENT, 0, maxAdvance, 0, 0, maxAdvance, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length),
    hmtx,
    loca,
    maxp: new Bytes().u32(0x10000).u16(glyphs.length, maxPoints, maxContours, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0),
    name,
    post: new Bytes().u32(0x30000, 0).u16(-100, 50).u32(0, 0, 0, 0, 0),
  };

  const tags = Object.keys(tables).sort((a, b) => (a < b ? -1 : 1));
  const tp = Math.floor(Math.log2(tags.length));
  const header = new Bytes().u32(0x10000).u16(tags.length, 16 * 2 ** tp, tp, tags.length * 16 - 16 * 2 ** tp);
  const body = new Bytes();
  const start = 12 + tags.length * 16;
  let headAt = 0;
  for (const tag of tags) {
    const t = tables[tag];
    const length = t.a.length;
    t.pad();
    if (tag === 'head') headAt = start + body.a.length;
    header.tag(tag).u32(checksum(t.a), start + body.a.length, length);
    for (const v of t.a) body.a.push(v);
  }
  const file = Uint8Array.from([...header.a, ...body.a]);
  new DataView(file.buffer).setUint32(headAt + 8, (0xb1b0afba - checksum(file)) >>> 0);
  return file;
}

function checksum(a) {
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) sum = (sum + ((a[i] << 24) | (a[i + 1] << 16) | (a[i + 2] << 8) | a[i + 3])) >>> 0;
  return sum;
}

let installed = null;
/** Register the typeface as "Lowpass Stencil" (400 and 700). Falls back to system fonts if it fails. */
export function installTypeface() {
  installed ??= Promise.all([[84, 400], [128, 700]].map(async ([w, weight]) => {
    const face = new FontFace('Lowpass Stencil', buildFont(w, weight).buffer, { weight: String(weight) });
    document.fonts.add(await face.load());
  })).catch((e) => console.warn('Typeface not available, using system fonts:', e.message));
  return installed;
}
