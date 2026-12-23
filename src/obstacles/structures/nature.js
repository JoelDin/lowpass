// Rock: natural arches, slaloms of needles rising from the river, roofed canyon.
import { Capsule, Tunnel } from '../colliders.js';
import { Color } from 'three';
import { clamp, lerp, noise1, noise2, smoothstep } from '../../core/rng.js';
import { archFor, crag, foamRing, lump, rodsAlong, rubble, tuft } from './parts.js';

/** Bushes a little brighter than the turf they grow on. */
const leafColor = (pal) => new Color().copy(pal.ground).lerp(pal.ground2 ?? pal.ground, 0.45).multiplyScalar(1.35);

// The rock material has the colours of the biome; what the mesher paints is only shade.
const LIGHT = new Color(1, 1, 1);

// ---------------------------------------------------------------- natural arch

/** Points of a leaning half-ellipse from one foot to the other. */
function archCurve(c, a, h, z, lean, rFoot, rTop, seed, steps = 16) {
  const pts = [];
  for (let k = 0; k <= steps; k++) {
    const t = Math.PI * (1 - k / steps);
    const up = Math.pow(Math.sin(t), 0.85);
    const wide = Math.pow(1 - Math.sin(t), 1.6);
    pts.push({
      x: c + Math.cos(t) * a + noise1(k * 0.6, seed) * 1.6 * up,
      y: -9 + (h + 9) * up,
      z: z + lean * up + noise1(k * 0.5 + 40, seed) * 2.2,
      r: lerp(rTop, rFoot, wide) * (1 + noise1(k * 0.8 + 9, seed) * 0.1),
    });
  }
  return pts;
}

export function rockArch(site, rng, { needW, needH }) {
  const [wl, wr] = site.water(0);
  const water = wr - wl;
  const rTop = rng.range(5, 7.5);
  const rFoot = rng.range(9, 13);
  const maxA = Math.min(water / 2 + 7, 50);
  const minA = needW / 2 + rFoot * 1.1 + 3;
  if (maxA < minA) return null;
  const a = rng.range(Math.max(minA, maxA * 0.72), maxA);
  const slack = Math.max(0, water / 2 - a + 6);
  const c = (wl + wr) / 2 + rng.range(-1, 1) * slack;
  // High enough for the box that has to fit under it.
  const inner = a - rFoot * 0.75;
  const k = clamp(needW / 2 / inner, 0, 0.93);
  const h = (3.5 + needH) / Math.pow(1 - k * k, 0.42) + rTop * 1.2 + rng.range(2, 12);
  const seed = Math.floor(rng() * 1e6);
  const lean = rng.range(-6, 6);
  const curves = [archCurve(c, a, h, 0, lean, rFoot, rTop, seed)];
  // A smaller arch joins the big one to the wall when the river is wide.
  const s = Math.abs(wr - c - a) > Math.abs(c - a - wl) ? 1 : -1;
  const foot = c + s * a;
  const wall = site.reach(s, h * 0.45);
  const rest = Math.abs(wall - foot);
  if (rest > 34) {
    const half = rest / 2;
    curves.push(archCurve(foot + s * half, half, h * rng.range(0.55, 0.72), 0, -lean * 0.5, rFoot * 0.8, rTop * 0.8, seed + 5, 12));
  }
  const colliders = curves.flatMap((pts) => [...rodsAlong(pts, 0.9), ...rodsAlong(crest(pts), 1)]);
  const under = (pts) => (x, y) => {
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      if (x >= p.x && x < q.x) return y < p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x || 1);
    }
    return false;
  };
  return {
    kind: 'arch',
    z0: -rFoot,
    z1: rFoot,
    colliders,
    lamps: [],
    openings: curves.map((pts) => ({ z: 0, z0: -rTop - 3, kind: 'arch', inside: under(pts) })),
    route: [{ x: c, y: 3 + needH * 0.5, z: 0 }],
    risky: curves[1] ? [{ x: foot + (s * rest) / 2, y: 7, z: 0 }] : null,
    *build(kit, pal) {
      const m = kit.mesh.rock;
      const leaves = leafColor(pal);
      const segs = kit.quality === 'low' ? 16 : 30;
      for (const pts of curves) {
        // Finer steps along the curve than the collider has.
        const fine = refine(pts, kit.quality === 'low' ? 2 : 4);
        const tallest = Math.max(...pts.map((q) => q.y));
        m.tint(LIGHT);
        m.tube(fine, segs, {
          bump: (t, i, r) => {
            const q = fine[i];
            const cs = Math.cos(t); // along the river
            const sn = -Math.sin(t); // away from the opening
            // Square-ish section, with a broken mass of rock on the outer side.
            const boxy = Math.pow(cs ** 4 + sn ** 4, -0.2);
            const high = smoothstep(0.35, 1, q.y / tallest);
            const mass = Math.max(0, sn) * (0.22 + high * (0.25 + 0.85 * crag(q.x * 0.06, 2.2, cs * 0.6, seed + 3)));
            const y = q.y + sn * r;
            const ledge = 0.09 * terrace(y * 0.16 + noise1(q.x * 0.05, seed) * 1.5);
            return r * (0.86 * boxy + mass + ledge + 0.32 * crag(cs * 1.9 + q.x * 0.1, y * 0.07, sn * 1.3 + q.x * 0.06, seed) - 0.02);
          },
          shade: (t) => 0.72 + 0.28 * Math.max(0, -Math.sin(t)),
        });
        yield;
        for (const q of [pts[0], pts[pts.length - 1]]) {
          if (site.ground(q.x) > 6) continue;
          rubble(m, q.x, 0.5, q.z, rFoot * 1.5, 11, kit.rng);
          foamRing(kit.mesh.foam, q.x, q.z, q.r * 1.35, q.r * 1.35, 7);
        }
        const top = crest(pts);
        for (let i = 4; i < top.length - 4; i++) {
          const q = top[i];
          for (let k = 0; k < 2; k++) tuft(kit.mesh.leaf, q.x + kit.rng.range(-3, 3), q.y + q.r * 0.9, q.z + kit.rng.range(-3, 3), kit.rng.range(1.6, 4), leaves, kit.rng);
        }
        yield;
      }
    },
  };
}

/** The mass of rock on the outer side of an arch, as a second and thinner chain. */
function crest(pts) {
  const tallest = Math.max(...pts.map((q) => q.y));
  return pts.map((q, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const out = q.r * lerp(0.15, 0.55, smoothstep(0.35, 1, q.y / tallest));
    return { x: q.x - ((b.y - a.y) / len) * out, y: q.y + ((b.x - a.x) / len) * out, z: q.z, r: q.r * 0.75 };
  });
}

/** Stair profile in [0, 1]: flat treads with quick risers. */
function terrace(v) {
  const f = v - Math.floor(v);
  return smoothstep(0.55, 0.95, f) - smoothstep(0, 0.1, f) + 1;
}

/** Catmull-Rom subdivision of a chain of {x,y,z,r}. */
function refine(pts, n) {
  const out = [];
  const at = (i) => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const q = {};
      for (const c of ['x', 'y', 'z', 'r']) {
        q[c] = 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t * t * t);
      }
      out.push(q);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

// --------------------------------------------------------------------- needles

export function needles(site, rng, { needW, level }) {
  const rows = rng.int(5, 7);
  const step = rng.range(46, 56);
  const length = (rows - 1) * step;
  const colliders = [];
  const list = [];
  const route = [];
  const openings = [];
  const slope = lerp(0.12, 0.26, level);
  const period = step * 4;
  const amp = (slope * period) / (Math.PI * 2);
  let part = 1;
  let side = rng.sign();
  const phase = rng() * 6.28;
  const add = (x, z, r, height, row) => {
    const g = site.ground(x, z);
    if (g > 14) return null;
    const lean = rng.range(-0.05, 0.05) * height;
    const leanZ = rng.range(-0.05, 0.05) * height;
    const pts = [];
    const n = Math.max(5, Math.round(height / 9));
    const seed = Math.floor(rng() * 1e6);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      // Undercut at the water, waists and shoulders, blunt tip.
      const shape = lerp(1, 0.4, Math.pow(t, 0.8)) * (1 + 0.16 * noise1(k * 0.9, seed)) * (t < 0.99 ? 1 : 0.5);
      pts.push({ x: x + lean * t * t, y: -9 + (height + 9) * t, z: z + leanZ * t * t, r: r * shape });
    }
    colliders.push(...rodsAlong(pts, 0.92, part));
    list.push({ pts, x, z, r, height, seed, part, row });
    return part++;
  };
  for (let i = 0; i < rows; i++) {
    const z = -i * step;
    const [l, r] = site.water(z);
    const width = r - l;
    if (width < needW + 12) return null;
    const mid = (l + r) / 2;
    const rad = rng.range(5.5, 8.5) * clamp(width / 90, 0.75, 1.15);
    const swing = Math.min(amp, Math.max(0, width / 2 - needW / 2 - 4));
    const path = mid + Math.sin((z / period) * Math.PI * 2 + phase) * swing;
    route.push({ x: path, y: 11, z });
    // One needle close to the line, on alternating sides; it pushes you around it.
    const close = path + side * (needW / 2 + rad * 1.15 + rng.range(0.5, 3));
    const p = add(close, z, rad, rng.range(48, 92), i);
    // Others fill the rest of the river, never inside the lane.
    const far = path - side * (needW / 2 + rad * 1.4 + rng.range(5, 16));
    if (rng.chance(0.75)) add(far, z + rng.range(-9, 9), rad * rng.range(0.6, 0.95), rng.range(22, 60), i);
    const wide = path + side * (needW / 2 + rad * 3.4 + needW * 0.9);
    if (width > 110) add(wide, z + rng.range(-9, 9), rad * rng.range(0.6, 1), rng.range(20, 70), i);
    if (p && i % 2 === 1) openings.push({ z, z0: z - rad, part: p, kind: 'needles', inside: (x, y) => Math.abs(x - path) < needW / 2 + 8 && y < 45 });
    side = -side;
  }
  return {
    kind: 'needles',
    z0: -length - 12,
    z1: 12,
    parts: part,
    colliders,
    lamps: [],
    openings,
    route,
    risky: null,
    *build(kit, pal) {
      const m = kit.mesh.rock;
      const leaves = leafColor(pal);
      const segs = kit.quality === 'low' ? 14 : 26;
      for (const s of list) {
        const fine = refine(s.pts, kit.quality === 'low' ? 2 : 4);
        m.tint(LIGHT, kit.rng.range(0.85, 1.1));
        m.tube(fine, segs, {
          capEnd: true,
          bump: (t, i, r) => {
            const q = fine[i];
            const cs = Math.cos(t);
            const sn = Math.sin(t);
            const c4 = Math.cos(t * 1 + q.y * 0.012 + s.seed);
            const s4 = Math.sin(t * 1 + q.y * 0.012 + s.seed);
            const boxy = Math.pow(c4 ** 4 + s4 ** 4, -0.2);
            const ledge = 0.13 * terrace(q.y * 0.11 + noise1(q.y * 0.05, s.seed) * 1.5 + cs * 0.12);
            const flute = 0.16 * Math.abs(noise2(cs * 2.4 + 9, sn * 2.4 + q.y * 0.012, s.seed));
            return r * (0.84 * boxy + 0.4 * crag(cs * 1.7, q.y * 0.05, sn * 1.7, s.seed) + ledge - flute);
          },
        });
        const top = s.pts[s.pts.length - 1];
        const under = s.pts[s.pts.length - 2];
        for (let k = 0; k < 3; k++) tuft(kit.mesh.leaf, top.x + kit.rng.range(-1, 1) * top.r, top.y + 0.6, top.z + kit.rng.range(-1, 1) * top.r, top.r * kit.rng.range(0.9, 1.5), leaves, kit.rng);
        for (const a of [0.8, 2.3]) tuft(kit.mesh.leaf, under.x + Math.cos(a) * under.r, under.y + kit.rng.range(-3, 5), under.z + Math.sin(a) * under.r, under.r * kit.rng.range(0.4, 0.7), leaves, kit.rng);
        rubble(m, s.x, 0, s.z, s.r * 1.4, 6, kit.rng);
        foamRing(kit.mesh.foam, s.x, s.z, s.r * 1.15, s.r * 1.15, 6, 2.2);
        yield;
      }
    },
  };
}

// ---------------------------------------------------------------------- tunnel

export function tunnel(site, rng, { needW, needH, level }) {
  const sections = rng.int(1, 3);
  const openGap = 34;
  const parts = [];
  let z = 0;
  const half = needW / 2 + rng.range(5, 8);
  const roof = rng.range(24, 40);
  for (let i = 0; i < sections; i++) {
    const len = sections === 1 ? rng.range(80, 130) : rng.range(46, 72);
    parts.push({ z1: z, z0: z - len });
    z -= len + openGap;
  }
  const end = parts[parts.length - 1].z0;
  // The passage follows the middle of the free water, smoothly.
  const knots = [];
  for (let q = 20; q >= end - 20; q -= 20) {
    const [l, r] = site.water(q);
    if (r - l < half * 2 - 6) return null;
    knots.push((l + r) / 2);
  }
  for (let pass = 0; pass < 4; pass++) for (let i = 1; i < knots.length - 1; i++) knots[i] = (knots[i - 1] + knots[i] * 2 + knots[i + 1]) / 4;
  const center = (q) => {
    const t = clamp((20 - q) / 20, 0, knots.length - 1.001);
    const i = Math.floor(t);
    return lerp(knots[i], knots[i + 1], t - i);
  };
  // Too bent to fly through? Then this is not the place.
  for (let i = 1; i < knots.length; i++) if (Math.abs(knots[i] - knots[i - 1]) > lerp(6, 9, level)) return null;
  const opening = archFor(0, half * 2, needW, needH, { roundness: 0.85, floor: 4 });
  const top = opening.crown + roof;
  const seed = Math.floor(rng() * 1e6);
  const colliders = [];
  const spikes = [];
  for (const s of parts) {
    let outer = 0;
    for (let q = s.z1; q >= s.z0; q -= 15) outer = Math.max(outer, site.reach(1, top + 8, q) - center(q), center(q) - site.reach(-1, top + 8, q));
    s.outer = Math.min(outer + 12, 190);
    colliders.push(new Tunnel({ z0: s.z0, z1: s.z1, top, outer: s.outer, opening, center }));
    // Stalactites near the sides of the ceiling, where they do not close the way.
    const n = Math.round((s.z1 - s.z0) / 9);
    for (let i = 0; i < n; i++) {
      const u = rng.sign() * rng.range(needW / 2 + 1, half - 1);
      const sz = rng.range(s.z0 + 5, s.z1 - 5);
      const x = center(sz) + u;
      const y = opening.top(u) + 1;
      const long = rng.range(3, 7);
      spikes.push({ x, y, z: sz, r: rng.range(0.8, 1.5), long });
      colliders.push(new Capsule(x, y, sz, x, y - long * 0.9, sz, 0.8, 0.15));
    }
  }
  const lamps = [];
  const glowColor = rng.pick([[0.25, 2.6, 3.2, 0x40e0ff], [2.2, 0.7, 3.4, 0xb070ff], [0.5, 3, 1.2, 0x60ffa0]]);
  return {
    kind: 'tunnel',
    z0: end,
    z1: 0,
    colliders,
    lamps,
    openings: [{ z: 0, zEnd: end, z0: end, kind: 'tunnel', inside: (x, y, q) => opening.dist(x - center(q), y) < 0 }],
    route: Array.from({ length: Math.ceil(-end / 40) + 1 }, (_, i) => {
      const q = Math.max(end, -i * 40);
      return { x: center(q), y: 4 + needH * 0.5, z: q };
    }),
    risky: null,
    *build(kit, pal) {
      const m = kit.mesh.rock;
      const leaves = leafColor(pal);
      const rich = kit.quality !== 'low';
      // Outline of the opening by a parameter 0..1, from the left foot over the crown.
      const legs = opening.spring + 9;
      const arc = Math.asin(Math.min(1, opening.half / opening.r));
      const total = legs * 2 + arc * 2 * opening.r;
      const outline = (t, o) => {
        const s = t * total;
        if (s < legs) return set(o, -opening.half, -9 + s, -1, 0);
        if (s > total - legs) return set(o, opening.half, -9 + total - s, 1, 0);
        const a = -arc + (s - legs) / opening.r;
        return set(o, Math.sin(a) * opening.r, opening.yc + Math.cos(a) * opening.r, Math.sin(a), Math.cos(a));
      };
      const skyline = (x, q) => top + 3 + lump(x * 0.045, q * 0.045, 3.1, seed) * 6 + lump(x * 0.16, q * 0.16, 9.1, seed) * 2;
      const o = { x: 0, y: 0, nx: 0, ny: 0 };
      for (const s of parts) {
        const len = s.z1 - s.z0;
        // Walls and ceiling of the passage: rock only bulges inwards from the collider.
        m.tint(LIGHT, 0.85);
        m.sheet(rich ? 34 : 22, Math.round(len / (rich ? 4 : 7)), (u, v, p) => {
          const q = s.z1 - v * len;
          outline(u, o);
          const lip = smoothstep(0, 0.08, v) * smoothstep(1, 0.92, v);
          const b = (0.2 + 2.1 * crag(o.x * 0.13, o.y * 0.13, q * 0.13, seed)) * (0.35 + 0.65 * lip);
          p.x = center(q) + o.x - o.nx * b;
          p.y = o.y - o.ny * b;
          p.z = q;
          p.s = lerp(1, 0.62, lip);
        }, { flip: true });
        yield;
        // Both faces, from the edge of the opening out to the canyon walls.
        for (const f of [1, -1]) {
          const q0 = f > 0 ? s.z1 : s.z0;
          m.tint(LIGHT);
          m.sheet(rich ? 84 : 40, rich ? 26 : 12, (u, v, p) => {
            outline(u, o);
            // Ray from the middle of the opening to the edge of the block.
            const cy = opening.spring * 0.6;
            const dx = o.x;
            const dy = o.y - cy;
            const k = Math.min(s.outer / Math.max(Math.abs(dx), 0.01), dy > 0 ? (top + 2 - cy) / dy : (cy + 9) / Math.max(-dy, 0.01));
            const e = Math.pow(v, 1.25);
            let x = lerp(o.x, dx * k, e);
            let y = lerp(o.y, cy + dy * k, e);
            const b0 = 0.2 + 2.1 * crag(o.x * 0.13, o.y * 0.13, q0 * 0.13, seed);
            x -= o.nx * b0 * 0.35 * (1 - v);
            y -= o.ny * b0 * 0.35 * (1 - v);
            const wx = center(q0) + x;
            const edge = smoothstep(0.75, 1, v) * (dy > 0 ? smoothstep(0.2, 0.9, y / top) : 0);
            y = lerp(y, skyline(wx, q0), v >= 0.999 && dy > 0 && k * dy > top - cy - 1 ? 1 : 0);
            // Buttresses and gullies running down, cut by ledges.
            const free = smoothstep(0, 0.1, v) * (1 - edge);
            const rib = 1 - Math.abs(noise2(wx * 0.055, y * 0.012, seed + f));
            const ledge = terrace(y * 0.075 + noise1(wx * 0.03, seed) * 1.6);
            const swell = Math.sin(Math.min(1, v * 1.15) * Math.PI) * 4 + free * (rib * rib * 9 + ledge * 2.6 + crag(wx * 0.09, y * 0.07, 5, seed + f) * 5);
            p.x = wx;
            p.y = y;
            p.z = q0 + f * swell;
            p.s = lerp(0.7, 1, smoothstep(0, 0.2, v)) * (0.72 + 0.28 * rib);
          }, { flip: f < 0 });
          yield;
        }
        // Top, with bushes.
        m.tint(LIGHT);
        m.sheet(rich ? 30 : 16, Math.max(4, Math.round(len / 9)), (u, v, p) => {
          p.z = s.z1 - v * len;
          p.x = center(p.z) + lerp(-s.outer, s.outer, u);
          p.y = skyline(p.x, p.z);
        });
        for (let i = 0; i < len / 3; i++) {
          const q = kit.rng.range(s.z0 + 3, s.z1 - 2);
          const x = center(q) + kit.rng.range(-1, 1) * Math.min(s.outer, 70);
          tuft(kit.mesh.leaf, x, skyline(x, q), q, kit.rng.range(2.4, 6), leaves, kit.rng);
        }
        yield;
        // Vines hanging over the entrance.
        for (let i = 0; i < 26; i++) {
          const u = kit.rng.range(-0.95, 0.95) * opening.half;
          const y = opening.top(u);
          const leaf = kit.mesh.leaf;
          leaf.tint(leaves, kit.rng.range(0.5, 0.9));
          leaf.tube([{ x: center(s.z1) + u, y: y + 4, z: s.z1 + 3.4, r: 0.6 }, { x: center(s.z1) + u, y: y - kit.rng.range(-1, 2), z: s.z1 + 2.2, r: 0.08 }], 5);
          if (i % 2) tuft(leaf, center(s.z1) + u, y + kit.rng.range(3, 7), s.z1 + 4, kit.rng.range(1.2, 2.8), leaves, kit.rng);
        }
        // Glowing crystals light the way inside.
        const g = kit.mesh.glow;
        for (let q = s.z1 - 9; q > s.z0 + 5; q -= 15) {
          for (const side of [-1, 1]) {
            const x = center(q) + side * (opening.half - 0.9);
            const y = kit.rng.range(4, 13);
            for (let i = 0; i < 5; i++) {
              g.tint(new Color(glowColor[0], glowColor[1], glowColor[2]), kit.rng.range(0.25, 0.7));
              g.beam(x + side * 0.8, y + kit.rng.range(-0.6, 0.6), q + kit.rng.range(-0.8, 0.8), x - side * kit.rng.range(0.6, 2.4), y + kit.rng.range(-0.8, 2.6), q + kit.rng.range(-1.6, 1.6), 0.55, 0.55, { taper: 1 });
            }
            lamps.push({ x: x - side * 1.2, y: y + 0.6, z: q, size: 14, color: glowColor[3], blink: 0 });
          }
        }
        yield;
      }
      for (const p of spikes) {
        m.tint(LIGHT, 0.75);
        m.tube([{ x: p.x, y: p.y + 1.5, z: p.z, r: p.r * 1.5 }, { x: p.x, y: p.y - p.long * 0.4, z: p.z, r: p.r * 0.75 }, { x: p.x, y: p.y - p.long, z: p.z, r: 0.08 }], 7);
      }
    },
  };
}

function set(o, x, y, nx, ny) {
  o.x = x;
  o.y = y;
  o.nx = nx;
  o.ny = ny;
  return o;
}
