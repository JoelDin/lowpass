// Livery painter: turns { primary, secondary, accent, pattern, finish } plus the drawing plan
// of a model into a finished skin. Everything is drawn in metres (see skin.js).
import { makeRng, hashString } from '../core/rng.js';
import { SkinCanvas, createCanvas, text } from './skin.js';

const TOP = 0;
const BOTTOM = 1;

// Finish: [roughness, metalness] of the paint.
const FINISH = { gloss: [0.36, 0], satin: [0.5, 0.05], matte: [0.72, 0], metal: [0.3, 0.92] };

// --- colour helpers ---------------------------------------------------------------------------

const parse = (c) => {
  const n = typeof c === 'number' ? c : parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const css = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const luma = ([r, g, b]) => (r * 0.3 + g * 0.59 + b * 0.11) / 255;

const poly = (c, pts) => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
};

// --- geometry of the plan ---------------------------------------------------------------------

const lerpPath = (path, s) => {
  // Position at fraction s of a polyline measured by its span (x and y only).
  const len = [0];
  for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const t = s * len.at(-1);
  let i = 0;
  while (i < path.length - 2 && t > len[i + 1]) i++;
  const f = (t - len[i]) / (len[i + 1] - len[i] || 1);
  return path[i].map((v, k) => v + (path[i + 1][k] - v) * f);
};

/** 2D painter for one lifting surface in one view; coordinates are (span 0..1, chord 0..1). */
class Surface {
  constructor(w, view, sign) {
    this.w = w;
    this.side = view >= 2;
    this.sign = sign;
  }

  at(s, c) {
    const a = lerpPath(this.w.le, s);
    const b = lerpPath(this.w.te, s);
    const z = a[2] + (b[2] - a[2]) * c;
    return this.side ? [z, a[1]] : [a[0] * this.sign, z];
  }

  band(s0, s1, c0 = 0, c1 = 1) {
    const n = 8;
    const pts = [];
    for (let i = 0; i <= n; i++) pts.push(this.at(s0 + ((s1 - s0) * i) / n, c0));
    for (let i = n; i >= 0; i--) pts.push(this.at(s0 + ((s1 - s0) * i) / n, c1));
    return pts;
  }

  /** Strip of constant width in metres along the leading edge. */
  edge(width) {
    const pts = [];
    const n = 8;
    for (let i = 0; i <= n; i++) pts.push(this.at(i / n, -0.05));
    for (let i = n; i >= 0; i--) {
      const s = i / n;
      const chord = lerpPath(this.w.te, s)[2] - lerpPath(this.w.le, s)[2];
      pts.push(this.at(s, width / chord));
    }
    return pts;
  }
}

function surfaces(plan, view) {
  if (view >= 2) return plan.fins.map((w) => new Surface(w, view, 1));
  return plan.wings.flatMap((w) => [new Surface(w, view, 1), new Surface(w, view, -1)]);
}

// --- patterns ---------------------------------------------------------------------------------
// Each one gets the painting state P and paints all views. The base coat is already there.

const PATTERNS = {
  /** Two-tone with a sweeping cheat line and coloured tips. */
  classic(P) {
    const { skin, plan, sec, acc, x } = P;
    skin.on(BOTTOM, (c) => P.fill(c, sec));
    skin.on('sides', (c) => {
      const y = x.belt;
      const curve = (dy) => {
        c.beginPath();
        c.moveTo(P.z0 - 1, y - 0.18 + dy);
        c.bezierCurveTo(P.z0 + P.len * 0.3, y - 0.1 + dy, P.z0 + P.len * 0.45, y - 0.12 + dy, P.z0 + P.len * 0.62, y + 0.02 + dy);
        c.bezierCurveTo(P.z0 + P.len * 0.75, y + 0.16 + dy, P.z0 + P.len * 0.8, y + 0.6 + dy, P.z0 + P.len * 0.94, y + 2.6 + dy);
      };
      curve(0);
      c.lineTo(P.z1 + 1, y + 3);
      c.lineTo(P.z1 + 1, y - 9);
      c.lineTo(P.z0 - 1, y - 9);
      c.closePath();
      c.fillStyle = css(sec);
      c.fill();
      curve(0.03);
      c.lineWidth = 0.11;
      c.strokeStyle = css(acc);
      c.stroke();
      curve(0.14);
      c.lineWidth = 0.035;
      c.stroke();
    });
    P.tips(acc, 0.86);
    P.edges(acc, 0.09, ['wing', 'tail']);
    P.nose(acc, 0.045);
  },

  /** Twin racing stripes from nose to tail. */
  racing(P) {
    const { skin, sec, acc, x } = P;
    const w = x.stripe ?? 0.2;
    skin.on('plan', (c, d, view) => {
      c.fillStyle = css(sec);
      for (const s of [1, -1]) c.fillRect(s > 0 ? w * 0.3 : -w * 1.3, P.z0 - 1, w, P.len + 2);
      c.fillStyle = css(acc);
      for (const s of [1, -1]) c.fillRect(s * w * 1.55 - w * 0.09, P.z0 - 1, w * 0.18, P.len + 2);
      P.offBodies(c, view);
      for (const f of P.surfaces(view, ['wing'])) {
        for (const [a, b, col] of [[0.56, 0.68, sec], [0.7, 0.73, acc], [0.51, 0.54, acc]]) {
          poly(c, f.band(a, b, -0.02, 1.02));
          c.fillStyle = css(col);
          c.fill();
        }
      }
    });
    skin.on('sides', (c, d, view) => {
      for (const f of P.surfaces(view)) {
        poly(c, f.band(0.42, 0.72, -0.1, 1.1));
        c.fillStyle = css(sec);
        c.fill();
        poly(c, f.band(0.76, 0.82, -0.1, 1.1));
        c.fillStyle = css(acc);
        c.fill();
      }
      c.fillStyle = css(acc);
      c.fillRect(P.z0, x.belt - 0.03, P.len, 0.05);
    });
    P.nose(sec, 0.06);
    P.roundel(css(sec), css(acc));
  },

  /** Air-superiority greys with a grinning mouth. */
  shark(P) {
    const { skin, pri, sec, acc, x } = P;
    P.blobs(sec, 0.55, 9);
    skin.on(BOTTOM, (c) => P.fill(c, mix(pri, [255, 255, 255], 0.35)));
    P.tips(acc, 0.9);
    const m = x.mouth;
    skin.on('sides', (c) => {
      c.save();
      c.translate(m.z, m.y);
      c.scale(m.w, m.h);
      // Mouth: opens at the nose, the corner curls up behind.
      const jaw = () => {
        c.beginPath();
        c.moveTo(-0.62, 0.12);
        c.bezierCurveTo(-0.2, 0.06, 0.25, 0.1, 0.62, 0.5);
        c.bezierCurveTo(0.45, -0.1, 0.15, -0.55, -0.62, -0.62);
        c.closePath();
      };
      jaw();
      c.fillStyle = '#7d1016';
      c.fill();
      c.save();
      jaw();
      c.clip();
      c.fillStyle = '#d94a4a';
      c.beginPath();
      c.ellipse(-0.35, -0.42, 0.5, 0.26, 0.15, 0, 7);
      c.fill();
      c.fillStyle = '#f7f4ea';
      for (let i = 0; i < 9; i++) {
        const z = -0.62 + i * 0.13;
        const top = 0.16 + Math.max(0, z) ** 2 * 0.9;
        poly(c, [[z, top + 0.1], [z + 0.13, top + 0.12], [z + 0.075, top - 0.27 + i * 0.012]]);
        c.fill();
        const low = -0.64 + Math.max(0, z + 0.62) ** 2 * 0.62;
        poly(c, [[z + 0.03, low - 0.12], [z + 0.15, low - 0.08], [z + 0.08, low + 0.26 - i * 0.01]]);
        c.fill();
      }
      c.restore();
      jaw();
      c.lineWidth = 0.055;
      c.strokeStyle = '#0d0d0f';
      c.stroke();
      // Angry eye.
      c.translate(m.eye?.[0] ?? 0.42, m.eye?.[1] ?? 0.95);
      c.fillStyle = '#f7f4ea';
      c.beginPath();
      c.ellipse(0, 0, 0.17, 0.2, 0, 0, 7);
      c.fill();
      c.lineWidth = 0.04;
      c.stroke();
      c.fillStyle = '#c21d1d';
      c.beginPath();
      c.ellipse(-0.05, -0.03, 0.08, 0.11, 0, 0, 7);
      c.fill();
      c.fillStyle = '#0d0d0f';
      c.beginPath();
      c.ellipse(-0.06, -0.03, 0.04, 0.06, 0, 0, 7);
      c.fill();
      poly(c, [[-0.24, 0.02], [0.24, 0.3], [0.24, 0.42], [-0.26, 0.16]]);
      c.fill();
      c.restore();
    });
  },

  /** Gradient along the fuselage with a setting sun over the wings. */
  sunset(P) {
    const { skin, pri, sec, acc } = P;
    const ramp = (c) => {
      const g = c.createLinearGradient(P.z0, 0, P.z1, 0);
      return g;
    };
    const stops = (g) => {
      g.addColorStop(0, css(acc));
      g.addColorStop(0.22, css(mix(acc, sec, 0.55)));
      g.addColorStop(0.45, css(sec));
      g.addColorStop(0.72, css(mix(sec, pri, 0.72)));
      g.addColorStop(1, css(pri));
      return g;
    };
    skin.on('plan', (c) => {
      c.fillStyle = stops(c.createLinearGradient(0, P.z0, 0, P.z1));
      c.fillRect(-20, P.z0 - 2, 40, P.len + 4);
    });
    skin.on('sides', (c) => {
      c.fillStyle = stops(ramp(c));
      c.fillRect(P.z0 - 2, -10, P.len + 4, 20);
    });
    // Sun cut by horizontal bands, one half on each wing.
    skin.on(TOP, (c, d, view) => {
      const wing = P.surfaces(view, ['wing']);
      if (!wing.length) return;
      const ref = wing[0].at(0.45, 0.55);
      c.save();
      P.offBodies(c, view);
      for (const f of wing) {
        c.save();
        poly(c, f.band(0, 1, -0.02, 1.02));
        c.clip();
        const [cx, cz] = [f.sign * ref[0], ref[1]];
        const r = 1.15;
        c.fillStyle = css(mix(acc, [255, 250, 225], 0.55));
        for (let i = 0; i < 9; i++) {
          c.save();
          c.beginPath();
          const z = cz - r + (i * 2 * r) / 9;
          c.rect(cx - r, z, 2 * r, ((2 * r) / 9) * (1 - i * 0.085));
          c.clip();
          c.beginPath();
          c.arc(cx, cz, r, 0, 7);
          c.fill();
          c.restore();
        }
        c.restore();
      }
      c.restore();
    });
    P.edges([255, 246, 225], 0.05);
    P.tips([255, 246, 225], 0.955);
  },

  /** Hard-edged splinter camouflage. */
  splinter(P) {
    const { skin, sec, acc, rng } = P;
    const third = mix(sec, acc, 0.5);
    skin.on('all', (c, d, view) => {
      if (view === BOTTOM) return;
      const [u0, u1] = view === TOP ? [-P.half, P.half] : [P.z0, P.z1];
      const [v0, v1] = view === TOP ? [P.z0, P.z1] : [P.bounds.y0, P.bounds.y1];
      const r = view >= 2 ? makeRng(P.seed + 5) : rng;
      const n = view === TOP ? 26 : 13;
      for (let i = 0; i < n; i++) {
        const cx = r.range(u0, u1);
        const cy = r.range(v0, v1);
        const a = r.range(0, 6.3);
        const l = r.range(1.0, 2.6);
        const w = r.range(0.35, 1.0);
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        const p = (x, y) => [cx + x * ca - y * sa, cy + x * sa + y * ca];
        poly(c, [p(-l, -w * 0.2), p(-l * 0.2, -w), p(l, -w * 0.45), p(l * 0.55, w * 0.7), p(-l * 0.5, w)]);
        c.fillStyle = css(i % 3 === 0 ? third : sec);
        c.fill();
      }
    });
    skin.on(BOTTOM, (c) => P.fill(c, mix(P.pri, [255, 255, 255], 0.25)));
    P.tips(acc, 0.93);
  },

  /** Low-poly triangles fading from one colour to the other. */
  mosaic(P) {
    const { skin, pri, sec, acc } = P;
    const s = 0.62;
    skin.on('all', (c, d, view) => {
      const plan = view < 2;
      const r = makeRng(P.seed + (plan ? 1 : 2));
      const across = plan ? P.half + 1 : 3.5;
      for (let i = -1; i < P.len / s + 2; i++) {
        for (let j = Math.floor(-across / s); j < across / s; j++) {
          const z = P.z0 + i * s;
          const q = j * s;
          const odd = (i + j) & 1;
          const tris = odd ? [[[z, q], [z + s, q], [z, q + s]], [[z + s, q + s], [z + s, q], [z, q + s]]] : [[[z, q], [z + s, q + s], [z, q + s]], [[z, q], [z + s, q], [z + s, q + s]]];
          for (const t of tris) {
            const f = Math.min(1, Math.max(0, (z - P.z0) / P.len + r.range(-0.22, 0.22)));
            const col = f < 0.5 ? mix(sec, pri, f * 2) : mix(pri, acc, (f - 0.5) * 2);
            poly(c, plan ? t.map(([a, b]) => [b, a]) : t);
            c.fillStyle = css(mix(col, r() < 0.5 ? [0, 0, 0] : [255, 255, 255], r.range(0, 0.1)));
            c.fill();
            c.lineWidth = 0.012;
            c.strokeStyle = c.fillStyle;
            c.stroke();
          }
        }
      }
    });
  },

  /** Big chevrons pointing forward over wings and back. */
  chevron(P) {
    const { skin, sec, acc, x } = P;
    skin.on('plan', (c) => {
      const zc = x.chevron ?? P.z0 + P.len * 0.35;
      const vee = (z, w, col) => {
        const k = 0.95;
        poly(c, [[0, z], [P.half + 1, z + (P.half + 1) * k], [P.half + 1, z + (P.half + 1) * k + w], [0, z + w], [-P.half - 1, z + (P.half + 1) * k + w], [-P.half - 1, z + (P.half + 1) * k]]);
        c.fillStyle = css(col);
        c.fill();
      };
      vee(zc, 1.5, sec);
      vee(zc + 1.72, 0.22, acc);
      vee(zc + 2.12, 0.1, sec);
      vee(zc - 0.32, 0.12, acc);
    });
    skin.on('sides', (c, d, view) => {
      for (const f of P.surfaces(view)) {
        for (const [a, b, col] of [[0.3, 0.62, sec], [0.67, 0.73, acc]]) {
          const lo = f.at(a, 0);
          const hi = f.at(b, 0);
          const e0 = f.at(a, 1);
          const e1 = f.at(b, 1);
          poly(c, [[lo[0] - 0.6, lo[1] - 0.45], [e0[0] + 0.6, e0[1] + 0.45], [e1[0] + 0.6, e1[1] + 0.45], [hi[0] - 0.6, hi[1] - 0.45]]);
          c.fillStyle = css(col);
          c.fill();
        }
      }
      poly(c, [[P.z0, x.belt + 0.05], [P.z0 + P.len * 0.5, x.belt + 0.02], [P.z0 + P.len * 0.46, x.belt - 0.16], [P.z0, x.belt - 0.05]]);
      c.fillStyle = css(acc);
      c.fill();
    });
    P.nose(sec, 0.075);
  },

  /** Dark jet with thin bright circuit lines along its edges. */
  neon(P) {
    const { skin, sec, acc, x } = P;
    P.blobs(mix(P.pri, sec, 0.12), 0.8, 7);
    skin.on('all', (c, d, view) => {
      const glow = (col, w) => {
        for (const [k, a] of [[5, 0.12], [2.6, 0.22], [1, 1]]) {
          c.lineWidth = w * k;
          c.strokeStyle = css(col, a);
          c.stroke();
        }
      };
      for (const f of P.surfaces(view)) {
        c.beginPath();
        const pts = [f.at(0, 0.12), f.at(0.88, 0.14), f.at(0.9, 0.86), f.at(0.55, 0.62), f.at(0.12, 0.62)];
        pts.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)));
        glow(sec, 0.035);
        c.beginPath();
        const q = [f.at(0.2, 0.24), f.at(0.8, 0.28)];
        c.moveTo(...q[0]);
        c.lineTo(...q[1]);
        glow(acc, 0.02);
      }
      if (view === TOP) {
        for (const s of [1, -1]) {
          c.beginPath();
          c.moveTo(0, P.z0 + 0.15);
          c.lineTo(s * 0.2, P.z0 + 1.2);
          c.lineTo(s * 0.2, x.canopy0 - 0.25);
          glow(sec, 0.03);
          c.beginPath();
          c.moveTo(s * 0.16, x.canopy1 + 0.2);
          c.lineTo(s * 0.16, P.z1 - 1.2);
          glow(acc, 0.025);
        }
      }
      if (view >= 2) {
        c.beginPath();
        c.moveTo(P.z0 + 0.2, x.belt);
        c.lineTo(P.z0 + P.len * 0.3, x.belt);
        c.lineTo(P.z0 + P.len * 0.34, x.belt + 0.16);
        c.lineTo(P.z1 - 1.2, x.belt + 0.16);
        glow(sec, 0.03);
      }
    });
  },

  /** Polished bare metal with coloured bands and an anti-glare panel. */
  bare(P) {
    const { skin, sec, acc, x } = P;
    skin.on('all', (c, d, view) => {
      if (view === TOP) {
        c.fillStyle = css([34, 38, 36]);
        c.beginPath();
        c.moveTo(-0.24, P.z0 + 0.2);
        c.lineTo(0.24, P.z0 + 0.2);
        c.lineTo(0.42, x.canopy0 + 0.5);
        c.lineTo(-0.42, x.canopy0 + 0.5);
        c.fill();
        P.coat(d, [0.7, 0]);
        d.fill(new Path2D(`M-0.24 ${P.z0 + 0.2}L0.24 ${P.z0 + 0.2}L0.42 ${x.canopy0 + 0.5}L-0.42 ${x.canopy0 + 0.5}Z`));
      }
      const paint = (path, col) => {
        poly(c, path);
        c.fillStyle = css(col);
        c.fill();
        poly(d, path);
        P.coat(d, FINISH.gloss);
        d.fill();
      };
      for (const f of P.surfaces(view, view < 2 ? ['wing'] : null)) {
        paint(f.band(0.8, 1.05, -0.1, 1.1), sec);
        paint(f.band(0.735, 0.77, -0.1, 1.1), acc);
      }
      const zb = x.band ?? P.z0 + P.len * 0.74;
      const strip = (a, b, col) => paint(view < 2 ? [[-0.95, a], [0.95, a], [0.95, b], [-0.95, b]] : [[a, x.belt - 1.3], [b, x.belt - 1.3], [b, x.belt + 0.95], [a, x.belt + 0.95]], col);
      strip(zb, zb + 0.42, sec);
      strip(zb + 0.5, zb + 0.58, acc);
      strip(zb - 0.16, zb - 0.08, acc);
      strip(P.z0 - 0.2, P.z0 + (x.noseBand ?? 0.35), sec);
    });
  },

  /** Checkerboards on tails and wing tips. */
  checker(P) {
    const { skin, sec, acc, x } = P;
    const board = (c, f, s0, s1, size) => {
      c.save();
      poly(c, f.band(s0, s1, -0.1, 1.1));
      c.clip();
      c.fillStyle = css(sec);
      c.fill();
      c.fillStyle = css(acc);
      const a = f.at(s0, 0);
      const pts = f.band(s0, s1, -0.1, 1.1);
      const min = [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1]))];
      const max = [Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
      const o = [a[0] % size, a[1] % size];
      for (let i = Math.floor(min[0] / size) - 1; i * size < max[0]; i++) {
        for (let j = Math.floor(min[1] / size) - 1; j * size < max[1]; j++) if ((i + j) & 1) c.fillRect(i * size + o[0], j * size + o[1], size, size);
      }
      c.restore();
    };
    skin.on('all', (c, d, view) => {
      c.save();
      P.offBodies(c, view);
      for (const f of P.surfaces(view)) {
        if (view >= 2) board(c, f, 0.46, 1.05, 0.24);
        else if (f.w.role === 'wing') board(c, f, 0.78, 1.05, 0.26);
      }
      c.restore();
      if (view >= 2) {
        c.fillStyle = css(sec);
        c.fillRect(P.z0, x.belt - 0.09, P.len, 0.18);
        c.fillStyle = css(acc);
        c.fillRect(P.z0, x.belt - 0.13, P.len, 0.035);
        c.fillRect(P.z0, x.belt + 0.095, P.len, 0.035);
      }
    });
    P.nose(sec, 0.06);
    P.edges(sec, 0.08);
  },

  /** Flowing ribbons from the nose, widening over wings and tail. */
  wave(P) {
    const { skin, sec, acc, x } = P;
    const cream = mix(P.pri, [255, 255, 255], 0.65);
    skin.on('all', (c, d, view) => {
      if (view === BOTTOM) return P.fill(c, sec);
      const ribbon = (offset, w0, w1, col) => {
        const signs = view === TOP ? [1, -1] : [1];
        for (const s of signs) {
          const pt = (t, k) => {
            const z = P.z0 + t * P.len;
            const o = view === TOP ? 0.05 + offset + t ** 2.1 * (P.half * 0.95) + Math.sin(t * 9) * 0.14 : x.belt - 0.35 + offset + t ** 2 * 1.6 + Math.sin(t * 8 + 0.6) * 0.1;
            const w = (w0 + (w1 - w0) * t) * k;
            return view === TOP ? [s * (o + w), z] : [z, o + w];
          };
          const pts = [];
          for (let i = 0; i <= 40; i++) pts.push(pt(i / 40, 0));
          for (let i = 40; i >= 0; i--) pts.push(pt(i / 40, 1));
          poly(c, pts);
          c.fillStyle = css(col);
          c.fill();
        }
      };
      ribbon(0.0, 0.16, 0.95, sec);
      ribbon(0.2, 0.05, 0.3, cream);
      ribbon(0.3, 0.07, 0.5, acc);
      return undefined;
    });
    P.tips(acc, 0.94);
  },

  /** Hexagons dissolving towards the tail. */
  hex(P) {
    const { skin, sec, acc } = P;
    const r = 0.26;
    skin.on('all', (c, d, view) => {
      const plan = view < 2;
      const g = makeRng(P.seed + (plan ? 3 : 4));
      const across = plan ? P.half + 0.5 : 3.2;
      for (let i = 0; i * r * 1.5 < P.len + 1; i++) {
        for (let j = Math.floor(-across / (r * 1.732)); j * r * 1.732 < across; j++) {
          const z = P.z0 + i * r * 1.5;
          const q = (j + (i & 1) / 2) * r * 1.732;
          const t = (z - P.z0) / P.len;
          const edge = plan ? Math.abs(q) / P.half : 0.4;
          if (g() > t * 0.8 + edge * 0.5 - 0.18) continue;
          c.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2;
            const p = [z + Math.cos(a) * r * 0.93, q + Math.sin(a) * r * 0.93];
            if (plan) p.reverse();
            if (k) c.lineTo(...p);
            else c.moveTo(...p);
          }
          c.fillStyle = css(g() < 0.16 ? acc : mix(sec, P.pri, g.range(0, 0.45)));
          c.fill();
        }
      }
    });
    P.edges(acc, 0.05);
  },
};

// --- shared layers ----------------------------------------------------------------------------

/** Small tile of paint grain, multiplied over everything. */
function grain(rng, size = 256) {
  const canvas = createCanvas(size, size);
  const g = canvas.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 118 + rng() * 20;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

function panelLines(P) {
  const { skin, plan, rng } = P;
  const dark = luma(P.pri) < 0.2;
  const line = (c, d, pts, w = 0.016, strength = 1) => {
    const path = new Path2D();
    pts.forEach(([a, b], i) => (i ? path.lineTo(a, b) : path.moveTo(a, b)));
    c.lineWidth = w * 3;
    c.strokeStyle = dark ? `rgba(0,0,0,${0.16 * strength})` : `rgba(20,24,30,${0.05 * strength})`;
    c.stroke(path);
    c.lineWidth = w;
    c.strokeStyle = dark ? `rgba(160,175,190,${0.17 * strength})` : `rgba(18,20,26,${0.4 * strength})`;
    c.stroke(path);
    d.lineWidth = w * 1.6;
    d.strokeStyle = `rgba(130,170,${P.metal ? 150 : 20},${strength})`;
    d.stroke(path);
  };
  const rivets = (c, d, a, b, step = 0.085) => {
    const n = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
    c.fillStyle = dark ? 'rgba(170,180,190,0.16)' : 'rgba(10,12,16,0.2)';
    for (let i = 1; i < n; i++) c.fillRect(a[0] + ((b[0] - a[0]) * i) / n - 0.007, a[1] + ((b[1] - a[1]) * i) / n - 0.007, 0.014, 0.014);
  };
  const hatch = (c, d, x, y, w, h) => {
    line(c, d, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 0.012, 0.8);
  };

  // Fuselage frames ring every body at the same z in all the views.
  for (const body of plan.bodies) {
    if (!body.lines) continue;
    const frames = [];
    for (let z = body.z0 + 0.35; z < body.z1 - 0.15; z += rng.range(0.7, 1.45)) frames.push(z);
    const tone = frames.map(() => rng.range(-1, 1));
    skin.on('all', (c, d, view) => {
      const signs = view < 2 && body.twin ? [1, -1] : [1];
      for (const s of signs) {
        frames.forEach((z, i) => {
          const q = body.at(z);
          const next = body.at(frames[i + 1] ?? body.z1);
          const zn = next.z;
          const span = view < 2 ? [q.x * s - q.w, q.x * s + q.w] : [q.y - q.b, q.y + q.t];
          const pt = (a, zz) => (view < 2 ? [a, zz] : [zz, a]);
          // Slight tone change panel by panel.
          c.fillStyle = tone[i] > 0 ? `rgba(255,255,255,${tone[i] * (P.metal ? 0.13 : 0.035)})` : `rgba(0,0,0,${-tone[i] * (P.metal ? 0.13 : 0.045)})`;
          c.beginPath();
          c.rect(...pt(span[0], z), ...(view < 2 ? [span[1] - span[0], zn - z] : [zn - z, span[1] - span[0]]));
          c.fill();
          line(c, d, [pt(span[0], z), pt(span[1], z)], 0.016);
          rivets(c, d, pt(span[0], z + 0.05), pt(span[1], z + 0.05));
          // Longerons and access doors.
          const mid = (span[0] + span[1]) / 2;
          const hh = (span[1] - span[0]) / 2;
          if (!body.nacelle) line(c, d, [pt(mid + hh * 0.12, z), pt(mid + hh * (0.12), zn)], 0.012, 0.7);
          if (hh > 0.3 && zn - z > 0.6 && i % 3 === 1) {
            const o = pt(mid + hh * (view < 2 ? -0.3 : -0.25), z + 0.14);
            const e = view < 2 ? [hh * 0.55, (zn - z) * 0.5] : [(zn - z) * 0.5, hh * 0.45];
            hatch(c, d, o[0], o[1], e[0], e[1]);
          }
        });
      }
    });
  }

  // Ribs, spars and rivet rows on the lifting surfaces.
  const ribs = Array.from({ length: 4 }, (_, i) => (i + 1) / 5 + rng.range(-0.05, 0.05));
  skin.on('all', (c, d, view) => {
    for (const f of P.surfaces(view)) {
      const small = f.w.role !== 'wing' && view < 2;
      const list = small ? ribs.filter((_, i) => i % 2) : ribs;
      c.save();
      d.save();
      const clip = f.band(0, 1, 0, 1);
      poly(c, clip);
      c.clip();
      poly(d, clip);
      d.clip();
      list.forEach((s, i) => {
        const t = ((i * 37) % 11) / 11 - 0.5;
        poly(c, f.band(s, list[i + 1] ?? 1, 0.16, 0.72));
        c.fillStyle = t > 0 ? `rgba(255,255,255,${t * (P.metal ? 0.3 : 0.09)})` : `rgba(0,0,0,${-t * (P.metal ? 0.3 : 0.1)})`;
        c.fill();
        line(c, d, [f.at(s, 0.16), f.at(s, i % 2 ? 0.72 : 1)], 0.013, 0.85);
        rivets(c, d, f.at(s + 0.012, 0.16), f.at(s + 0.012, 0.72));
      });
      for (const k of small ? [0.16] : [0.16, 0.72]) {
        line(c, d, [0, 0.25, 0.5, 0.75, 1].map((s) => f.at(s, k)), 0.014, 0.9);
        rivets(c, d, f.at(0, k + 0.025), f.at(1, k + 0.025));
      }
      // Dark gap around the moving surfaces, so they read from far away.
      for (const outline of f.w.controls) {
        const pts = outline.map((p) => (f.side ? [p[2], p[1]] : [p[0] * f.sign, p[2]]));
        c.lineWidth = 0.05;
        c.strokeStyle = dark ? 'rgba(0,0,0,0.75)' : 'rgba(14,16,20,0.55)';
        poly(c, pts);
        c.stroke();
        c.fillStyle = 'rgba(255,255,255,0.035)';
        c.fill();
      }
      c.restore();
      d.restore();
    }
  });
}

/** Stencils, warning triangles, numbers and the team badge. */
function markings(P) {
  const { skin, plan, livery, model, x } = P;
  const ink = livery.ink ?? (luma(P.pri) > 0.45 ? '#15181d' : '#f2f3f0');
  const num = livery.number ?? '07';
  const rimOf = (i) => (luma(parse(i)) > 0.5 ? 'rgba(10,12,16,0.55)' : 'rgba(255,255,255,0.65)');
  const rim = rimOf(ink);
  // Some patterns paint a coloured patch behind the fin code or the number: contrast with that.
  const onBand = luma(P.sec) > 0.45 ? '#15181d' : '#f2f3f0';
  const finInk = ['racing', 'chevron'].includes(livery.pattern) ? onBand : ink;
  const noseInk = livery.pattern === 'racing' ? onBand : ink;
  skin.on('sides', (c, d, view) => {
    const n = x.number;
    if (n) text(c, view, num, n.z, n.y, n.size, { slant: view === 2 ? 0.2 : -0.2, color: noseInk, stroke: rimOf(noseInk), width: 0.06 });
    // Fin code.
    const f = x.fin;
    if (f && livery.pattern !== 'checker') text(c, view, livery.code ?? model.code, f.z, f.y, f.size, { slant: view === 2 ? (f.slant ?? 0.35) : -(f.slant ?? 0.35), color: finInk, stroke: rimOf(finInk), width: 0.05 });
    // Pilot name and rescue arrow under the canopy.
    if (plan.canopy) {
      const z = plan.canopy.z0 + 0.95;
      const y = plan.canopy.y - 0.16;
      text(c, view, model.name.toUpperCase(), z, y, 0.1, { color: ink, weight: 700 });
      c.fillStyle = '#e3b21b';
      const zt = z + 0.62;
      poly(c, [[zt, y + 0.07], [zt + 0.14, y + 0.07], [zt + 0.07, y - 0.06]]);
      c.fill();
      c.fillStyle = '#c4261d';
      poly(c, [[zt + 0.03, y + 0.055], [zt + 0.11, y + 0.055], [zt + 0.07, y - 0.025]]);
      c.fill();
    }
    // Intake warning.
    if (x.intake) {
      const { z, y, s = 0.2 } = x.intake;
      c.fillStyle = '#c4261d';
      poly(c, [[z - s, y - s * 0.8], [z + s, y - s * 0.8], [z, y + s * 0.95]]);
      c.fill();
      c.fillStyle = '#f7f4ea';
      poly(c, [[z - s * 0.66, y - s * 0.6], [z + s * 0.66, y - s * 0.6], [z, y + s * 0.62]]);
      c.fill();
      text(c, view, '!', z, y - s * 0.16, s * 0.8, { color: '#c4261d' });
    }
  });
  skin.on('plan', (c, d, view) => {
    const wings = P.surfaces(view, ['wing']);
    for (const f of wings) {
      const right = f.sign > 0;
      const big = x.wingMark ?? { s: 0.52, c: 0.44, size: 0.62 };
      const p = f.at(big.s, big.c);
      if (view === TOP ? right : !right) text(c, view, num, p[0], p[1], big.size, { color: ink, stroke: rim, width: 0.05 });
      else badge(P, c, view, p[0], p[1], big.size * 0.62, ink);
      // Walkway and NO STEP next to the root.
      if (view === TOP) {
        const a = f.at(0.3, 0.74);
        text(c, view, 'NO STEP', a[0], a[1], 0.07, { color: '#c4261d', weight: 700 });
        const w = [f.at(0.13, 0.2), f.at(0.24, 0.24), f.at(0.24, 0.66), f.at(0.13, 0.66)];
        poly(c, w);
        c.fillStyle = 'rgba(16,18,22,0.16)';
        c.fill();
      }
    }
  });
}

/** Team badge: three wind waves in a ring. */
function badge(P, c, view, a, b, r, ink) {
  c.save();
  c.translate(a, b);
  if (view === BOTTOM) c.scale(-1, 1);
  c.beginPath();
  c.arc(0, 0, r, 0, 7);
  c.fillStyle = css(P.acc);
  c.fill();
  c.lineWidth = r * 0.16;
  c.strokeStyle = ink;
  c.stroke();
  c.beginPath();
  c.arc(0, 0, r * 0.84, 0, 7);
  c.clip();
  c.lineWidth = r * 0.2;
  c.lineCap = 'round';
  c.strokeStyle = luma(P.acc) > 0.5 ? '#15181d' : '#f7f4ea';
  for (const y of [-0.36, 0.04, 0.44]) {
    c.beginPath();
    c.moveTo(-r * 0.62, r * y);
    c.bezierCurveTo(-r * 0.2, r * (y - 0.42), r * 0.1, r * (y + 0.4), r * 0.62, r * (y - 0.08));
    c.stroke();
  }
  c.restore();
}

/** Streaks, soot, chipped leading edges and a soft light from above. */
function weathering(P) {
  const { skin, plan, rng, x } = P;
  const amount = P.livery.wear ?? 0.6;
  skin.on('all', (c, d, view) => {
    const plane = view < 2;
    const n = Math.round(150 * amount);
    for (let i = 0; i < n; i++) {
      const z = rng.range(P.z0, P.z1);
      const q = plane ? rng.range(-P.half, P.half) : rng.range(P.bounds.y0, P.bounds.y1);
      const l = rng.range(0.25, 1.3);
      const w = rng.range(0.012, 0.045);
      const a = rng.range(0.03, 0.11) * amount;
      const g = plane ? c.createLinearGradient(0, z, 0, z + l) : c.createLinearGradient(z, 0, z + l, 0);
      const tone = rng() < 0.7 ? '18,16,14' : '255,255,255';
      g.addColorStop(0, `rgba(${tone},${a})`);
      g.addColorStop(1, `rgba(${tone},0)`);
      c.fillStyle = g;
      if (plane) c.fillRect(q, z, w, l);
      else c.fillRect(z, q, l, w);
    }
    // Heat and soot around the exhausts.
    const zs = x.soot ?? P.z1 - 1.3;
    const g = plane ? c.createLinearGradient(0, zs, 0, P.z1) : c.createLinearGradient(zs, 0, P.z1, 0);
    g.addColorStop(0, 'rgba(24,18,14,0)');
    g.addColorStop(1, `rgba(24,18,14,${0.55 * amount})`);
    c.fillStyle = g;
    for (const w of x.sootWidth ?? [[-0.9, 0.9]]) {
      if (plane) c.fillRect(w[0], zs, w[1] - w[0], P.z1 - zs + 1);
      else if (w === (x.sootWidth ?? [w])[0]) c.fillRect(zs, x.belt - 1, P.z1 - zs + 1, 1.45);
    }
    P.offBodies(c, view);
    for (const f of P.surfaces(view)) {
      if (f.w.role === 'glove' || f.w.role === 'bridge') continue;
      poly(c, f.edge(0.04));
      c.fillStyle = 'rgba(200,204,208,0.4)';
      c.fill();
      poly(d, f.edge(0.045));
      d.fillStyle = 'rgba(200,90,190,0.7)';
      d.fill();
      for (let i = 0; i < 10 * amount; i++) {
        const p = f.at(rng(), rng.range(0, 0.035));
        c.fillStyle = 'rgba(205,208,212,0.7)';
        c.fillRect(p[0], p[1], rng.range(0.02, 0.09), rng.range(0.02, 0.05));
      }
    }
  });
}

// --- entry point ------------------------------------------------------------------------------

/**
 * Paints a livery. baked: result of Airframe.bake(). scale: 1 = 2048x3072 colour atlas.
 * Returns a SkinCanvas ready to become textures.
 */
export function paintLivery(model, livery, baked, scale = 1) {
  const { plan, bounds, layout } = baked;
  const skin = new SkinCanvas(layout, scale);
  const seed = hashString(`${model.id}/${livery.id}`);
  const [pri, sec, acc] = [livery.primary, livery.secondary, livery.accent].map(parse);
  const finish = FINISH[livery.finish ?? 'satin'];
  const x = { belt: 0, canopy0: bounds.z0 + 2, canopy1: bounds.z0 + 4, ...plan.extra };
  if (plan.canopy) {
    x.canopy0 = plan.canopy.z0;
    x.canopy1 = plan.canopy.z1;
  }
  const P = {
    skin, plan, bounds, livery, model, x, seed, pri, sec, acc,
    metal: livery.finish === 'metal',
    rng: makeRng(seed),
    half: bounds.x,
    z0: bounds.z0,
    z1: bounds.z1,
    len: bounds.z1 - bounds.z0,
    surfaces: (view, roles) => surfaces(plan, view).filter((f) => !roles || roles.includes(f.w.role)),
    coat(d, [rough, metal]) {
      d.fillStyle = `rgb(200,${rough * 255},${metal * 255})`;
    },
    fill(c, col) {
      c.fillStyle = css(col);
      c.fillRect(-30, -30, 60, 60);
    },
    /**
     * Keeps paint meant for wings and fins off the bodies they grow from: both share the same
     * spot of the atlas because the views are flat projections.
     */
    offBodies(c, view) {
      // The fixed glove of a swing wing covers the root of the moving panel.
      for (const f of P.surfaces(view, ['glove'])) {
        c.beginPath();
        c.rect(-40, -40, 80, 80);
        f.band(0, 1).forEach((q, i) => (i ? c.lineTo(...q) : c.moveTo(...q)));
        c.closePath();
        c.clip('evenodd');
      }
      for (const body of plan.bodies) {
        if (body.soft) continue;
        for (const s of view < 2 && body.twin ? [1, -1] : [1]) {
          c.beginPath();
          c.rect(-40, -40, 80, 80);
          const n = 24;
          const edge = (i, side) => {
            const q = body.at(body.z0 + ((body.z1 - body.z0) * i) / n);
            return view < 2 ? [q.x * s + q.w * side, q.z] : [q.z, side > 0 ? q.y + q.t : q.y - q.b];
          };
          c.moveTo(...edge(0, 1));
          for (let i = 1; i <= n; i++) c.lineTo(...edge(i, 1));
          for (let i = n; i >= 0; i--) c.lineTo(...edge(i, -1));
          c.closePath();
          c.clip('evenodd');
        }
      }
    },
    tips(col, from) {
      skin.on('all', (c, d, view) => {
        P.offBodies(c, view);
        for (const f of P.surfaces(view)) {
          if (view < 2 && f.w.role !== 'wing') continue;
          poly(c, f.band(from, 1.05, -0.1, 1.1));
          c.fillStyle = css(col);
          c.fill();
        }
      });
    },
    edges(col, width, roles) {
      skin.on('all', (c, d, view) => {
        P.offBodies(c, view);
        for (const f of P.surfaces(view, view < 2 ? roles : null)) {
          if (f.w.role === 'glove' || f.w.role === 'bridge') continue;
          poly(c, f.edge(width));
          c.fillStyle = css(col);
          c.fill();
        }
      });
    },
    nose(col, share) {
      const z = P.z0 + P.len * share;
      skin.on('all', (c, d, view) => {
        c.fillStyle = css(col);
        if (view < 2) c.fillRect(-0.9, P.z0 - 1, 1.8, z - P.z0 + 1);
        else c.fillRect(P.z0 - 1, x.belt - 1.4, z - P.z0 + 1, 2.4);
      });
    },
    roundel(fill, ring) {
      const n = x.number;
      if (!n) return;
      skin.on('sides', (c) => {
        c.beginPath();
        c.ellipse(n.z, n.y, n.size * 0.98, n.size * 0.98, 0, 0, 7);
        c.fillStyle = fill;
        c.fill();
        c.lineWidth = n.size * 0.09;
        c.strokeStyle = ring;
        c.stroke();
      });
    },
    /** Soft camouflage patches. */
    blobs(col, alpha, count) {
      skin.on('all', (c, d, view) => {
        if (view === BOTTOM) return;
        const r = makeRng(seed + (view === TOP ? 0 : 9));
        c.fillStyle = css(col, alpha);
        for (let i = 0; i < count; i++) {
          const z = r.range(P.z0, P.z1);
          const q = view === TOP ? r.range(-P.half, P.half) : r.range(bounds.y0, bounds.y1);
          c.beginPath();
          const rad = r.range(0.8, 1.7);
          for (let k = 0; k <= 28; k++) {
            const a = (k / 28) * Math.PI * 2;
            const e = rad * (0.75 + 0.22 * Math.sin(a * 2 + i) + 0.14 * Math.sin(a * 3 + i * 2));
            const p = view === TOP ? [q + Math.cos(a) * e, z + Math.sin(a) * e * 1.3] : [z + Math.cos(a) * e * 1.3, q + Math.sin(a) * e * 0.6];
            if (k) c.lineTo(...p);
            else c.moveTo(...p);
          }
          c.fill();
        }
      });
    },
  };

  skin.on('all', (c, d) => {
    P.fill(c, pri);
    P.coat(d, finish);
    d.fillRect(-30, -30, 60, 60);
  });
  PATTERNS[livery.pattern ?? 'classic'](P);
  panelLines(P);
  markings(P);
  weathering(P);

  // Paint grain over the whole atlas.
  const { c } = skin;
  c.save();
  c.globalCompositeOperation = 'overlay';
  c.globalAlpha = P.metal ? 0.9 : 0.5;
  c.fillStyle = c.createPattern(grain(P.rng), 'repeat');
  c.fillRect(0, 0, skin.color.width, skin.color.height);
  c.restore();
  return skin;
}

export const PATTERN_IDS = Object.keys(PATTERNS);
