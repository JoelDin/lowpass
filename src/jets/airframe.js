// Collects the parts of one aircraft while a model file describes it. The result is plain data
// (geometry + a drawing plan for the skin) shared by every livery of that model.
import { Vector2, Vector3 } from 'three';
import { VoxelOcclusion, box, buildGeometry, ellipsoid, facets, loft, mirror, sectionAt, tube, warp, wing } from './geo.js';
import { SkinLayout } from './skin.js';

const lin = (hex) => [16, 8, 0].map((s) => Math.pow(((hex >> s) & 255) / 255, 2.2));

export class Airframe {
  constructor(detail = 1) {
    this.detail = detail;
    this.skin = []; // painted parts
    this.moving = []; // { name, sign, parts, pivot, axis, parent }
    this.metal = [];
    this.dark = [];
    this.glass = [];
    this.nozzles = [];
    this.lights = [];
    this.plan = { bodies: [], wings: [], fins: [], canopy: null, extra: {} };
  }

  seg(n) {
    return Math.max(6, Math.round((n * this.detail) / 2) * 2);
  }

  // --- painted shapes -------------------------------------------------------------------------

  /** Lofted body. mirror: also build it on the other side. */
  body(stations, { seg = 32, sub = 4, mirror: twin = false, front = true, back = true, crease = 40, lines = true, warp: bend } = {}) {
    let soup = loft(stations, { seg: this.seg(seg), sub: Math.max(2, Math.round(sub * this.detail)), front, back });
    if (bend) soup = warp(soup, bend);
    this.skin.push({ soup, crease });
    if (twin) this.skin.push({ soup: mirror(soup), crease });
    this.plan.bodies.push({ at: sectionAt(stations), z0: stations[0].z, z1: stations.at(-1).z, twin, lines });
    return this;
  }

  /** Flat-panelled body, see facets() in geo.js. */
  facets(stations) {
    this.skin.push({ soup: facets(stations), crease: 4 });
    return this;
  }

  add(soup, { crease = 38, view = 'auto', mirror: twin = false } = {}) {
    this.skin.push({ soup, crease, view });
    if (twin) this.skin.push({ soup: mirror(soup), crease, view });
    return this;
  }

  /**
   * Wing, tailplane, canard or fin, on both sides unless `single`.
   * kind 'plan' is painted from above, 'side' from the side. `role` names it for the painter.
   */
  wing(sections, { kind = 'plan', role = 'wing', single = false, controls = [], group = null, ...opts } = {}) {
    const w = wing(sections, { controls, chord: Math.max(5, Math.round(9 * this.detail)), ...opts });
    const crease = 32;
    const put = (soup, sign) => {
      const part = { soup, crease, view: kind };
      if (group) group.parts[sign > 0 ? 0 : 1].push(part);
      else this.skin.push(part);
    };
    put(w.soup, 1);
    if (!single) put(mirror(w.soup), -1);
    for (const c of w.controls) {
      for (const sign of single ? [1] : [1, -1]) {
        this.moving.push({
          name: c.name,
          sign: single ? 0 : sign,
          parts: [{ soup: sign > 0 ? c.soup : mirror(c.soup), crease, view: kind }],
          pivot: [c.pivot[0] * sign, c.pivot[1], c.pivot[2]],
          // Mirrored axis: positive angles always lower the trailing edge.
          axis: sign > 0 ? c.axis : [c.axis[0], -c.axis[1], -c.axis[2]],
          parent: group ? group.names[sign > 0 ? 0 : 1] : null,
        });
      }
    }
    const surface = { role, ...w.outline, controls: w.controls.map((c) => c.outline), single };
    (kind === 'side' ? this.plan.fins : this.plan.wings).push(surface);
    return surface;
  }

  /** All-moving surface (tailplane, canard): the whole wing turns around x at `pivotZ`. */
  slab(sections, name, pivotZ, opts = {}) {
    const w = wing(sections, { chord: Math.max(5, Math.round(9 * this.detail)), ...opts });
    const root = sections[0];
    const tip = sections.at(-1);
    const l = Math.hypot(tip.x - root.x, tip.y - root.y);
    const axis = [(tip.x - root.x) / l, (tip.y - root.y) / l, 0];
    for (const sign of [1, -1]) {
      this.moving.push({
        name,
        sign,
        parts: [{ soup: sign > 0 ? w.soup : mirror(w.soup), crease: 32, view: opts.kind ?? 'plan' }],
        pivot: [root.x * sign, root.y, pivotZ],
        axis: sign > 0 ? axis : [axis[0], -axis[1], 0],
        parent: null,
      });
    }
    (opts.kind === 'side' ? this.plan.fins : this.plan.wings).push({ role: opts.role ?? 'tail', ...w.outline, controls: [], single: false });
  }

  /** Pair of groups that swing around a vertical pivot (variable-geometry wings). */
  swing(pivot, angle) {
    const g = { names: ['swingR', 'swingL'], parts: [[], []] };
    for (const [i, sign] of [[0, 1], [1, -1]]) {
      this.moving.push({ name: g.names[i], sign, parts: g.parts[i], pivot: [pivot[0] * sign, pivot[1], pivot[2]], axis: [0, 1, 0], parent: null, swing: angle });
    }
    return g;
  }

  // --- details --------------------------------------------------------------------------------

  /** Air intake: painted lips around a dark duct. Stations describe the opening, front first. */
  duct(stations, { depth = 1.6, shrink = 0.55, lip = 0.9, rake = null, mirror: twin = true, seg = 24, splitter = false } = {}) {
    const f = stations[0];
    const k = (s, m) => ({ ...s, w: s.w * m, t: (s.t ?? s.h ?? s.w) * m, b: (s.b ?? s.h ?? s.w) * m });
    const bend = rake ?? ((p) => p);
    const outer = warp(loft(stations, { seg: this.seg(seg), sub: 3, front: false, back: true }), bend);
    // Thin rounded lip: three nested rings, pushed into shape by their index.
    const nested = [1, (1 + lip) / 2, lip].map((m, i) => ({ ...k(f, m), z: i }));
    const push = [0, -0.035, 0.03];
    const shaped = warp(loft(nested, { seg: this.seg(seg), sub: 1, front: false, back: false, inward: true }), ([x, y, i]) => bend([x, y, f.z + push[Math.round(i)]]));
    const inner = warp(loft([{ ...k(f, lip), z: f.z + 0.03 }, { ...k(f, lip * 0.93), z: f.z + depth * 0.4 }, { ...k(f, lip * shrink), z: f.z + depth }], { seg: this.seg(seg), sub: 3, front: false, back: true, inward: true }), bend);
    const fade = (x, y, z) => {
      const g = Math.max(0.004, 0.16 * Math.pow(Math.max(0, 1 - (z - f.z) / depth), 2.2));
      return [g, g * 1.02, g * 1.06];
    };
    for (const m of twin ? [false, true] : [false]) {
      const go = (s) => (m ? mirror(s) : s);
      this.skin.push({ soup: go(outer), crease: 40 });
      this.skin.push({ soup: go(shaped), crease: 75 });
      this.dark.push({ soup: go(inner), crease: 50, color: fade });
    }
    if (splitter) this.add(box(f.x - f.w - 0.03, f.y, f.z + 0.35, 0.03, (f.t ?? f.h) * 1.9, 0.9), { mirror: twin });
    this.plan.bodies.push({ at: sectionAt(stations), z0: f.z, z1: stations.at(-1).z, twin, lines: true, nacelle: true });
    return this;
  }

  /** Round, petalled afterburner nozzle at z (its hinge); positions the flame too. */
  nozzle({ x = 0, y = 0, z, r, len = 0.9, exit = 0.82, petals = 16, tone = 0x857d74 }) {
    const n = petals * (this.detail > 0.8 ? 4 : 2);
    const steel = lin(tone);
    const make = (cx) => {
      const profile = (list, wave) => {
        const rings = list.map(([rr, zz]) => Array.from({ length: n }, (_, j) => {
          const a = (j / n) * Math.PI * 2;
          const q = (j % (n / petals)) / (n / petals);
          const g = 1 - wave * (q === 0 ? 1 : 0);
          return [cx + Math.cos(a) * rr * g, y + Math.sin(a) * rr * g, zz];
        }));
        const out = [];
        for (let i = 0; i < rings.length - 1; i++) {
          for (let j = 0; j < n; j++) {
            const k = (j + 1) % n;
            const [a, b, c, d] = [rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]];
            out.push(...a, ...b, ...c, ...a, ...c, ...d);
          }
        }
        return out;
      };
      const petal = [cx, y, z + 0.05, z + len];
      const collar = profile([[r * 0.9, z - 0.1], [r * 0.975, z - 0.08], [r * 0.975, z + 0.1], [r * 0.95, z + 0.12]], 0);
      const outer = profile([[r * 0.95, z + 0.1], [r * 0.95, z + len * 0.45], [r * exit, z + len], [r * (exit - 0.035), z + len + 0.01]], 0.035);
      const inner = profile([[r * (exit - 0.035), z + len + 0.01], [r * 0.86, z + len * 0.45], [r * 0.8, z], [r * 0.74, z - 0.8]], 0.02);
      const shade = (fromTip) => (px, py, pz) => {
        const t = Math.min(1, Math.max(0, (pz - z) / len));
        const a = Math.atan2(py - y, px - cx);
        const alt = 0.82 + 0.18 * Math.sign(Math.sin((a * petals) / 2)) * (fromTip ? 1 : 0.2);
        const heat = fromTip ? t * t : 0;
        // Steel turning straw, then blue-grey towards the hot edge.
        return [steel[0] * alt * (1 - 0.45 * heat), steel[1] * alt * (1 - 0.52 * heat), steel[2] * alt * (1 - 0.38 * heat)];
      };
      this.metal.push({ soup: collar, crease: 30, color: shade(false) });
      this.metal.push({ soup: outer, crease: 26, color: shade(true), petal });
      this.metal.push({ soup: inner, crease: 40, color: () => [0.05, 0.045, 0.045], petal, hot: true });
    };
    make(x);
    if (x) make(-x);
    for (const s of x ? [1, -1] : [1]) {
      this.nozzles.push({ position: new Vector3(x * s, y, z + len), size: new Vector2(r * exit, r * exit), depth: len + 0.75, throat: r * 0.76 });
    }
    return this;
  }

  /** Flat slot exhaust (stealth and spaceplane). */
  slot({ x = 0, y = 0, z, w, h, depth = 1.2, lip = 0.05 }) {
    for (const s of x ? [1, -1] : [1]) {
      const st = (zz, k) => ({ z: zz, x: x * s, y, w: w * k, h: h * k, n: 7 });
      const inner = loft([st(z - depth, 0.8), st(z, 1)], { seg: this.seg(28), sub: 3, front: false, back: false, inward: true });
      const rim = loft([{ ...st(z - 0.3, 1), w: w + lip, h: h + lip }, { ...st(z, 1), w: w + lip, h: h + lip }], { seg: this.seg(28), sub: 1, front: false, back: false });
      const edge = [];
      const a = loft([{ ...st(z - 0.001, 1), w: w + lip, h: h + lip }, { ...st(z, 1) }], { seg: this.seg(28), sub: 1, front: false, back: false });
      edge.push(...a);
      this.metal.push({ soup: rim, crease: 30, color: [0.16, 0.15, 0.15] });
      this.metal.push({ soup: edge, crease: 30, color: [0.14, 0.12, 0.11] });
      this.metal.push({ soup: inner, crease: 40, color: (px, py, pz) => { const g = 0.02 + 0.05 * Math.max(0, 1 - (z - pz) / depth); return [g, g * 0.92, g * 0.88]; }, hot: true });
      this.nozzles.push({ position: new Vector3(x * s, y, z), size: new Vector2(w, h), depth: depth * 0.85, throat: 1, flat: true });
    }
    return this;
  }

  /**
   * Cockpit: canopy glass, frames, tub, seats and pilots.
   * stations: canopy loft (y = sill, t = height of the bubble).
   */
  cockpit(stations, { seats = [], tint = 0x2b3a44, frames = [], frameColor = 0x15181b } = {}) {
    const at = sectionAt(stations);
    const z0 = stations[0].z;
    const z1 = stations.at(-1).z;
    // The main body must not poke through the cockpit floor.
    const hull = this.skin[0].soup;
    for (let i = 0; i < hull.length; i += 3) {
      const z = hull[i + 2];
      if (z <= z0 || z >= z1) continue;
      const s = at(z);
      if (Math.abs(hull[i]) < s.w + 0.02) hull[i + 1] = Math.min(hull[i + 1], s.y - 0.03);
    }
    this.glass.push({ soup: loft(stations, { seg: this.seg(26), sub: Math.max(3, Math.round(6 * this.detail)), arc: [0, Math.PI] }), crease: 60 });
    // Dark deck just under the glass, so the body colour never shows inside.
    const deck = [];
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      const za = z0 + ((z1 - z0) * i) / steps;
      const zb = z0 + ((z1 - z0) * (i + 1)) / steps;
      const a = at(za);
      const b = at(zb);
      const p = [[-a.w * 0.985, a.y, za], [a.w * 0.985, a.y, za], [b.w * 0.985, b.y, zb], [-b.w * 0.985, b.y, zb]].map(([x, y, z]) => [x, y + 0.012, z]);
      deck.push(...p[0], ...p[2], ...p[1], ...p[0], ...p[3], ...p[2]);
    }
    const cloth = lin(0x14171a);
    this.dark.push({ soup: deck, crease: 20, color: cloth });
    // Painted coaming that carries the glass.
    this.skin.push({ soup: loft(stations.map((q) => ({ ...q, w: q.w + 0.03, t: 0.008, b: 0.2, n: 2.6 })), { seg: this.seg(26), sub: 4 }), crease: 45 });
    // Sill rail and hoops.
    const rail = Array.from({ length: 25 }, (_, i) => {
      const s = at(z0 + ((z1 - z0) * i) / 24);
      return [s.w, s.y + 0.005, s.z];
    });
    const railSoup = tube(rail, 0.022, 5);
    const c = lin(frameColor);
    this.dark.push({ soup: railSoup, crease: 60, color: c }, { soup: mirror(railSoup), crease: 60, color: c });
    for (const z of frames) {
      const s = at(z);
      const hoop = Array.from({ length: 17 }, (_, i) => {
        const a = (i / 16) * Math.PI;
        const e = 2 / s.nt;
        return [Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * s.w * 1.004, s.y + Math.abs(Math.sin(a)) ** e * s.t * 1.004, z];
      });
      this.dark.push({ soup: tube(hoop, 0.026, 6), crease: 60, color: c });
    }
    for (const seat of seats) this.#pilot(at(seat.z), seat);
    this.plan.canopy = { z0, z1, w: at((z0 + z1) / 2).w, y: at((z0 + z1) / 2).y };
    this.glassTint = tint;
    return this;
  }

  #pilot(s, { z, helmet = 0xe8e6df, visor = 0x0c0a08, scale = 1 }) {
    const y = s.y;
    const k = scale;
    const put = (soup, color, crease = 50) => this.dark.push({ soup, crease, color: lin(color) });
    const head = y + 0.33 * k;
    put(ellipsoid(0, head, z, 0.135 * k, 0.15 * k, 0.16 * k, 14, 9), helmet);
    put(ellipsoid(0, head + 0.012 * k, z - 0.045 * k, 0.122 * k, 0.085 * k, 0.128 * k, 14, 7), visor);
    put(ellipsoid(0, head - 0.09 * k, z - 0.12 * k, 0.05 * k, 0.055 * k, 0.07 * k, 8, 6), 0x2a2d2f);
    put(ellipsoid(0, y + 0.06 * k, z + 0.03 * k, 0.25 * k, 0.16 * k, 0.15 * k, 12, 6), 0x4c5138);
    put(ellipsoid(0.2 * k, y + 0.02, z - 0.14 * k, 0.07 * k, 0.08 * k, 0.2 * k, 8, 5), 0x4c5138);
    put(ellipsoid(-0.2 * k, y + 0.02, z - 0.14 * k, 0.07 * k, 0.08 * k, 0.2 * k, 8, 5), 0x4c5138);
    // Seat with its headbox and yellow handles, then the instrument hood and the HUD.
    put(box(0, y + 0.2 * k, z + 0.27 * k, 0.4 * k, 0.5 * k, 0.12 * k, 0.9), 0x1d2022, 20);
    put(box(0, y + 0.4 * k, z + 0.26 * k, 0.3 * k, 0.16 * k, 0.18 * k, 0.8), 0x2c3033, 20);
    put(box(0, y + 0.03, z - 0.62 * k, Math.min(0.5, s.w * 1.2), 0.24 * k, 0.34 * k, 0.55), 0x111315, 20);
  }

  /** Navigation light: kind 'red' | 'green' | 'white' | 'strobe' | 'beacon'. joint: name of the moving part it rides on. */
  light(x, y, z, kind, size = 1, joint = null) {
    this.lights.push({ position: [x, y, z], kind, size, joint });
    return this;
  }

  tipLights(x, y, z) {
    return this.light(x, y, z, 'green').light(-x, y, z, 'red').light(x, y, z + 0.25, 'strobe', 1.5).light(-x, y, z + 0.25, 'strobe', 1.5);
  }

  /** Blade aerial, pitot tube and similar bits in bare metal. */
  probe(points, r, color = 0x8a8d90) {
    this.metal.push({ soup: tube(points, r, 6), crease: 60, color: lin(color) });
    return this;
  }

  /** Bakes everything; livery independent. */
  bake() {
    const painted = [this.skin, ...this.moving.map((m) => m.parts)].flat();
    const b = { x: 0, y0: Infinity, y1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const { soup } of painted) {
      for (let i = 0; i < soup.length; i += 3) {
        b.x = Math.max(b.x, Math.abs(soup[i]));
        b.y0 = Math.min(b.y0, soup[i + 1]);
        b.y1 = Math.max(b.y1, soup[i + 1]);
        b.z0 = Math.min(b.z0, soup[i + 2]);
        b.z1 = Math.max(b.z1, soup[i + 2]);
      }
    }
    const layout = new SkinLayout(b);
    const unwrap = (view, x, y, z) => layout.unwrap(view, x, y, z);
    const occlusion = new VoxelOcclusion([...painted, ...this.metal].map((p) => p.soup));
    const geo = {
      skin: buildGeometry(this.skin, { unwrap, occlusion }),
      metal: buildGeometry(this.metal, { petals: true }),
      dark: buildGeometry(this.dark),
      glass: this.glass.length ? buildGeometry(this.glass) : null,
    };
    const moving = this.moving.map(({ parts, ...m }) => ({ ...m, geometry: buildGeometry(parts, { unwrap, occlusion, origin: m.pivot }) }));
    return { geo, moving, layout, plan: this.plan, nozzles: this.nozzles, lights: this.lights, bounds: b, glassTint: this.glassTint };
  }
}
