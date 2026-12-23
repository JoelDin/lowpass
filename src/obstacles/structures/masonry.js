// Stone and concrete: arch viaduct, dam, road bridge and its half-collapsed cousin.
import { Vector3 } from 'three';
import { Mover, Opening, Wall } from '../colliders.js';
import {
  archFor, boxShape, foamRing, railing, streetLamp, stoneColor, concreteColor, rubble,
  ASPHALT, DARK, PAINTS, RED, WHITE, WARM, WARN,
} from './parts.js';

/** One row of arches: faces, soffits, ring stones and pilasters. */
function* arcade(m, { bays, x0, x1, bottom, top, thick, ring, color, rng, plinths = true }) {
  const T = thick / 2;
  const t = m.tile;
  // A face at x..x2 between two heights, on both sides of the wall.
  const faces = (xa, ya, xb, yb) => {
    for (const side of [1, -1]) {
      const z = T * side;
      const lowA = ya < bottom + 4 ? 0.7 : 1;
      const q = m.vert(xa, ya, z, 0, 0, side, xa / t, ya / t, lowA);
      m.vert(xb, yb, z, 0, 0, side, xb / t, yb / t, lowA);
      m.vert(xb, top, z, 0, 0, side, xb / t, top / t, 0.92);
      m.vert(xa, top, z, 0, 0, side, xa / t, top / t, 0.92);
      if (side > 0) {
        m.face(q, q + 1, q + 2);
        m.face(q, q + 2, q + 3);
      } else {
        m.face(q, q + 2, q + 1);
        m.face(q, q + 3, q + 2);
      }
    }
  };
  let from = x0;
  for (const o of bays) {
    const l = o.x - o.half;
    const r = o.x + o.half;
    m.tint(color);
    faces(from, bottom, l, bottom);
    // Faces above the arch, and the curved ceiling.
    const N = 16;
    let px = l;
    let py = o.top(l);
    for (let k = 1; k <= N; k++) {
      const a = Math.PI * (1 - k / N);
      const x = o.x + Math.cos(a) * o.half;
      const y = o.top(x);
      faces(px, py, x, y);
      m.quad(px, py, T, px, py, -T, x, y, -T, x, y, T, { shade: 0.62 });
      px = x;
      py = y;
    }
    // Inner sides of the piers.
    const y0 = Math.max(bottom, o.bottom);
    const s = o.top(l);
    m.quad(l, y0, T, l, y0, -T, l, s, -T, l, s, T, { v: y0, shade: 0.55, shadeTop: 0.75 });
    m.quad(r, y0, -T, r, y0, T, r, s, T, r, s, -T, { v: y0, shade: 0.55, shadeTop: 0.75 });
    // Ring of wedge stones, a little proud of the wall.
    if (ring > 0) {
      const stones = Math.max(9, Math.round(o.half * 0.9)) | 1;
      const reach = Math.asin(Math.min(1, o.half / o.r));
      const R = o.r + ring / 2;
      for (let k = 0; k < stones; k++) {
        const a = -reach + ((k + 0.5) / stones) * reach * 2;
        const key = k === stones >> 1;
        m.tint(color, (key ? 1.25 : k % 2 ? 1.1 : 0.94) * rng.range(0.95, 1.05));
        const out = new Vector3(Math.sin(a), Math.cos(a), 0);
        const along = new Vector3(Math.cos(a), -Math.sin(a), 0);
        const h = ring * (key ? 1.35 : 1);
        m.box(o.x + out.x * (R + (h - ring) / 2), o.yc + out.y * (R + (h - ring) / 2), 0, ((reach * 2 * R) / stones) * 0.965, h, thick + (key ? 1.5 : 0.8), { x: along, y: out });
      }
    }
    from = r;
    yield;
  }
  m.tint(color);
  faces(from, bottom, x1, bottom);
  m.quad(x0, top, T, x1, top, T, x1, top, -T, x0, top, -T);
  if (!plinths) return;
  for (let i = 1; i < bays.length; i++) {
    const a = bays[i - 1];
    const b = bays[i];
    const l = a.x + a.half;
    const w = b.x - b.half - l;
    const x = l + w / 2;
    m.tint(color, 1.02);
    // Pilaster up the pier, band where the arches start.
    m.box(x, (bottom + top) / 2, 0, w * 0.52, top - bottom, thick + 2.2);
    m.tint(color, 1.15);
    m.box(x, a.spring, 0, w + 0.1, 1.1, thick + 1.4);
  }
}

export function viaduct(site, rng, { needW, needH, easy }) {
  const span = needW + rng.range(3, 8);
  const pier = rng.range(6.5, 8);
  const pitch = span + pier;
  const thick = rng.range(9, 11);
  const [wl, wr] = site.water(0);
  if (wr - wl < needW + 8) return null;
  // The main arch stands in open water; the rest of the row follows from it.
  const mid = (wl + wr) / 2;
  const slack = Math.max(0, (wr - wl - span) / 2 - 2);
  const mainX = mid + rng.range(-1, 1) * Math.min(slack, pitch * 0.5) * (easy ? 0.3 : 1);
  const main = archFor(mainX, span, needW, needH, { roundness: 0.92, extra: rng.range(0, 5) });
  const low = main.crown + 4.5; // top of the first row
  const tall = !easy && rng.chance(0.55);
  const upperH = rng.range(15, 19);
  const deck = tall ? low + upperH : low + rng.range(0, 3);
  const x0 = Math.max(site.reach(-1, deck) - 14, -170);
  const x1 = Math.min(site.reach(1, deck) + 14, 170);

  const bays = [];
  const first = Math.ceil((x0 + span * 0.3 - mainX) / pitch);
  const last = Math.floor((x1 - span * 0.3 - mainX) / pitch);
  for (let i = first; i <= last; i++) {
    const x = mainX + i * pitch;
    if (site.ground(x) > main.crown - 8) continue;
    bays.push(new Opening({ x, half: span / 2, crown: main.crown, rise: main.rise }));
  }
  const colliders = [new Wall(x0, x1, -12, low, 0, thick / 2, bays)];
  const upper = [];
  const small = pitch / 3;
  if (tall) {
    for (let x = mainX + Math.ceil((x0 + 4 - mainX) / small) * small; x < x1 - 4; x += small) {
      if (site.ground(x) > deck - 7) continue;
      upper.push(new Opening({ x, half: small / 2 - 1.7, crown: deck - 3.4, bottom: low + 0.2 }));
    }
    colliders.push(new Wall(x0, x1, low - 0.5, deck, 0, thick / 2 - 1.4, upper));
  }
  const piers = [];
  for (let i = 1; i < bays.length; i++) {
    const x = (bays[i - 1].x + bays[i].x) / 2;
    const foot = site.foot(x);
    if (foot > 4) continue;
    piers.push({ x, foot });
    colliders.push(boxShape(x, 0, 0, pier + 1.6, 6, thick + 3));
  }
  // Parapet and the lamps on top.
  colliders.push(boxShape((x0 + x1) / 2, deck + 1, 0, x1 - x0, 2.6, thick + 1.6));

  const lamps = [];
  const open = (x, y) => bays.some((o) => o.dist(x, y) < 0);
  const side = bays.find((o) => Math.abs(Math.abs(o.x - mainX) - pitch) < 1 && o.x - span / 2 > wl && o.x + span / 2 < wr);
  return {
    kind: 'bridge',
    z0: -thick / 2,
    z1: thick / 2,
    colliders,
    lamps,
    openings: [{ z: 0, z0: -thick / 2, kind: 'bridge', inside: open }],
    route: [{ x: mainX, y: 4 + needH * 0.5, z: 0 }],
    risky: side ? [{ x: side.x, y: 6, z: 0 }] : null,
    *build(kit, pal) {
      const m = kit.mesh.stone;
      const vr = kit.rng;
      const color = stoneColor(pal);
      yield* arcade(m, { bays, x0, x1, bottom: -10, top: low, thick, ring: 1.7, color, rng: vr });
      const band = (y, w) => {
        m.tint(color, 1.18);
        m.box((x0 + x1) / 2, y, 0, x1 - x0, 1.1, thick + w);
        m.tint(color, 0.85);
        const n = Math.floor((x1 - x0) / 2.6);
        for (let i = 0; i < n; i++) for (const s of [-1, 1]) m.box(x0 + (i + 0.5) * 2.6, y - 0.95, s * (thick / 2 + w * 0.22), 0.9, 0.9, w * 0.5);
      };
      band(low, 2.4);
      yield;
      if (tall) {
        yield* arcade(m, { bays: upper, x0, x1, bottom: low, top: deck, thick: thick - 2.8, ring: 0.8, color, rng: vr, plinths: false });
        band(deck, 1.2);
        yield;
      }
      // Parapets with posts over every pier.
      for (const s of [-1, 1]) {
        const z = s * (thick / 2 + (tall ? -0.4 : 0.4));
        m.tint(color, 1.02);
        m.box((x0 + x1) / 2, deck + 1.1, z, x1 - x0, 1.4, 0.7);
        m.tint(color, 1.2);
        m.box((x0 + x1) / 2, deck + 1.9, z, x1 - x0, 0.3, 1);
        for (const o of bays) {
          const x = o.x + pitch / 2;
          if (x > x1) continue;
          m.tint(color, 1.12);
          m.box(x, deck + 1.5, z, 2.2, 2.6, 1.5);
          m.box(x, deck + 3.1, z, 1.7, 0.8, 1.1, { taper: 0.4 });
          kit.mesh.steel.tint(DARK);
          kit.mesh.steel.box(x, deck + 4.6, z, 0.18, 2.6, 0.18);
          kit.mesh.glow.tint(WARM);
          kit.mesh.glow.box(x, deck + 6.1, z, 0.6, 0.8, 0.6, { taper: 0.6 });
          if (s > 0) lamps.push({ x, y: deck + 6.1, z, size: 6, color: 0xffb867, blink: 0 });
        }
      }
      yield;
      for (const { x } of piers) {
        m.tint(color, 0.95);
        m.box(x, -3.5, 0, pier + 1.6, 13, thick + 3, { low: 0.7 });
        m.tint(color, 1.12);
        m.box(x, 3.2, 0, pier + 2.1, 0.7, thick + 3.6);
        // Pointed cutwaters split the current.
        const k = Math.SQRT1_2;
        for (const s of [-1, 1]) {
          m.tint(color, 1);
          m.box(x, -3.2, s * (thick / 2 + 1.5), pier * 0.8, 12.4, pier * 0.8, { x: new Vector3(k, 0, k), y: new Vector3(0, 1, 0) });
          m.box(x, 4, s * (thick / 2 + 1.5), pier * 0.8, 2, pier * 0.8, { x: new Vector3(k, 0, k), y: new Vector3(0, 1, 0), taper: 0.1 });
        }
        foamRing(kit.mesh.foam, x, 0, pier / 2 + 1, thick / 2 + 5, 5);
      }
    },
  };
}

// ---------------------------------------------------------------- road bridges

/** Road deck on piers from xa to xb: haunched girder, kerbs, railings, lamps. */
function roadDeck(kit, lamps, { xa, xb, yb, piers, width, color, foot }) {
  const c = kit.mesh.concrete;
  const top = yb + 2.6;
  const W = width / 2;
  const mid = (xa + xb) / 2;
  const len = xb - xa;
  c.tint(color, 0.8);
  c.box(mid, yb + 1.1, 0, len, 2.2, width * 0.55);
  c.tint(color, 1.05);
  c.box(mid, yb + 2.35, 0, len, 0.5, width);
  c.tint(color, 1.2);
  for (const s of [-1, 1]) c.box(mid, top + 0.2, s * (W - 0.25), len, 0.9, 0.5);
  kit.mesh.concrete.tint(ASPHALT);
  c.box(mid, top + 0.03, 0, len, 0.1, width - 1.2);
  kit.mesh.paint.tint(WHITE);
  for (let x = xa + 2; x < xb - 3; x += 6) kit.mesh.paint.box(x + 1.4, top + 0.1, 0, 2.8, 0.04, 0.25);
  const st = kit.mesh.steel;
  st.tint(PAINTS.cream, 0.5);
  for (const s of [-1, 1]) railing(st, xa, xb, top + 0.6, s * (W - 0.25), { step: 3.2, height: 1 });
  st.tint(DARK, 2);
  let side = 1;
  for (let x = xa + 8; x < xb - 6; x += 24) {
    streetLamp(st, kit.mesh.glow, lamps, x, top, side * (W - 0.5), -side * 2.2);
    side = -side;
  }
  for (const x of piers) {
    const y0 = foot(x);
    c.tint(color, 0.95);
    for (const s of [-1, 1]) c.box(x, (y0 + yb - 1.6) / 2, s * width * 0.27, 3, yb - 1.6 - y0, 2.6, { low: 0.75 });
    c.tint(color, 1.08);
    c.box(x, yb - 0.9, 0, 3.8, 1.8, width * 0.86);
    c.tint(color, 0.8);
    // Haunches: the girder gets deeper where it rests.
    for (const s of [-1, 1]) c.beam(x + s * 1, yb - 0.4, 0, x + s * 8, yb + 0.7, 0, width * 0.55, 1.1);
    if (y0 < 1) {
      c.tint(color, 0.85);
      c.box(x, -3.4, 0, 5.4, 11, width * 0.9, { low: 0.7 });
      foamRing(kit.mesh.foam, x, 0, 2.7, width * 0.45, 4.5);
    }
  }
}

/** Piers left and right of a main span, then at regular steps to the walls. */
function pierRow(from0, to0, wl, wr, step) {
  const piers = [];
  for (let x = from0; x > wl - 4; x -= step) piers.push(x);
  for (let x = to0; x < wr + 4; x += step) piers.push(x);
  return piers;
}

function pierShapes(site, piers, yb, width) {
  const out = [];
  for (const x of piers) {
    out.push(boxShape(x, (yb - 9) / 2, 0, 3, yb + 9, width * 0.72));
    if (site.foot(x) < 1) out.push(boxShape(x, -3.4, 0, 5.4, 11, width * 0.9));
  }
  return out;
}

/** Cars and lorries crossing a road bridge, each a small moving obstacle on top. */
function traffic(rng, x0, x1, y, colliders, lamps) {
  const list = [];
  const count = rng.int(4, 7);
  const loop = x1 - x0 + 30;
  for (let i = 0; i < count; i++) {
    const dir = i % 2 ? 1 : -1;
    const lorry = rng.chance(0.35);
    const z = dir * 2.6;
    const body = new Mover(boxShape(0, y + (lorry ? 1.7 : 0.8), z, lorry ? 9 : 4.4, lorry ? 3.4 : 1.6, 2.2), 45);
    const beam = { x: 0, y: y + 0.8, z: z + 0.4, size: 4, color: 0xfff2d0, blink: 0 };
    colliders.push(body);
    lamps.push(beam);
    list.push({ dir, z, body, beam, lorry, speed: dir * rng.range(11, 14), start: ((i + rng() * 0.6) / count) * loop, paint: rng.pick(['red', 'blue', 'cream', 'yellow', 'green']), mesh: null });
  }
  return {
    animate(time) {
      for (const c of list) {
        const x = x0 - 15 + ((((c.start + time * c.speed) % loop) + loop) % loop);
        c.body.moveTo(x, 0, c.speed);
        c.beam.x = x + c.dir * (c.lorry ? 4.6 : 2.3);
        if (c.mesh) c.mesh.position.x = x;
      }
    },
    build(kit) {
      for (const c of list) {
        c.mesh = kit.part(`${c.lorry ? 'lorry' : 'car'}-${c.paint}`, (m, glow) => (c.lorry ? buildLorry : buildCar)(m, glow, PAINTS[c.paint]));
        c.mesh.position.set(0, y, c.z);
        c.mesh.rotation.y = c.dir > 0 ? 0 : Math.PI;
        kit.group.add(c.mesh);
      }
    },
  };
}

function wheelPair(m, x) {
  m.tint(DARK);
  for (const z of [-0.95, 0.95]) m.tube([{ x, y: 0.42, z: z - 0.14, r: 0.42 }, { x, y: 0.42, z: z + 0.14, r: 0.42 }], 8, { capStart: true, capEnd: true });
}

function buildCar(m, glow, color) {
  wheelPair(m, -1.4);
  wheelPair(m, 1.4);
  m.tint(color, 1.2);
  m.box(0, 0.75, 0, 4.4, 0.7, 2);
  m.tint(DARK, 2);
  m.box(-0.25, 1.35, 0, 2.6, 0.7, 1.8, { taper: 0.78 });
  m.tint(color, 1.2);
  m.box(-0.25, 1.72, 0, 1.9, 0.08, 1.4);
  glow.tint(WHITE, 4);
  for (const z of [-0.7, 0.7]) glow.box(2.21, 0.8, z, 0.06, 0.22, 0.4);
  glow.tint(WARN, 0.6);
  for (const z of [-0.7, 0.7]) glow.box(-2.21, 0.85, z, 0.06, 0.2, 0.4);
}

function buildLorry(m, glow, color) {
  for (const x of [-3.4, -2.3, 3]) wheelPair(m, x);
  m.tint(color, 1.2);
  m.box(3.4, 1.7, 0, 2, 2.4, 2.2, { taper: 0.94 });
  m.tint(WHITE);
  m.box(-1.1, 2, 0, 6.6, 2.8, 2.3);
  m.tint(color);
  m.box(-1.1, 2, 0, 6.64, 0.7, 2.34);
  m.tint(DARK, 2);
  m.box(4.3, 2.1, 0, 0.2, 0.9, 1.9);
  glow.tint(WHITE, 4);
  for (const z of [-0.8, 0.8]) glow.box(4.42, 1, z, 0.06, 0.25, 0.4);
  glow.tint(WARN, 0.6);
  for (const z of [-0.9, 0.9]) glow.box(-4.42, 0.9, z, 0.06, 0.25, 0.3);
}

export function roadBridge(site, rng, { needW, needH, easy }) {
  const [wl, wr] = site.water(0);
  if (wr - wl < needW + 8) return null;
  const width = 12;
  const yb = 2.6 + needH + rng.range(easy ? 5 : 0.5, easy ? 9 : 5);
  const span = needW + 6.5 + rng.range(0, 10);
  const room = Math.max(0, (wr - wl - span) / 2);
  const mainX = (wl + wr) / 2 + rng.range(-1, 1) * room * (easy ? 0.2 : 0.8);
  const piers = pierRow(mainX - span / 2, mainX + span / 2, wl, wr, Math.max(span * 0.75, 28));
  const x0 = site.reach(-1, yb + 3) - 12;
  const x1 = site.reach(1, yb + 3) + 12;
  const colliders = [
    boxShape((x0 + x1) / 2, yb + 1.7, 0, x1 - x0, 3.4, width),
    ...pierShapes(site, piers, yb, width),
  ];
  const lamps = [];
  const cars = traffic(rng, x0, x1, yb + 2.7, colliders, lamps);
  return {
    kind: 'bridge',
    animate: cars.animate,
    z0: -width / 2,
    z1: width / 2,
    colliders,
    lamps,
    openings: [{ z: 0, z0: -width / 2, kind: 'bridge', inside: (x, y) => y < yb }],
    route: [{ x: mainX, y: 3 + needH * 0.5, z: 0 }],
    risky: [{ x: mainX, y: yb + 11, z: 0 }],
    *build(kit, pal) {
      const color = concreteColor(pal);
      roadDeck(kit, lamps, { xa: x0, xb: x1, yb, piers, width, color, foot: (x) => site.foot(x) });
      yield;
      cars.build(kit);
      // Clearance boards over the main span: red and white, easy to read from afar.
      const p = kit.mesh.paint;
      const n = 12;
      for (let i = 0; i < n; i++) {
        p.tint(i % 2 ? WHITE : RED);
        const w = (span - 4) / n;
        p.box(mainX - span / 2 + 2 + (i + 0.5) * w, yb + 0.5, width / 2 + 0.15, w, 1.3, 0.25);
      }
      for (const s of [-1, 1]) {
        const x = mainX + s * (span / 2 - 1);
        kit.mesh.glow.tint(WARN);
        kit.mesh.glow.box(x, yb + 0.5, width / 2 + 0.3, 0.8, 0.8, 0.3);
        lamps.push({ x, y: yb + 0.5, z: width / 2 + 0.6, size: 7, color: 0xff4020, blink: 1.2 });
      }
    },
  };
}

export function brokenBridge(site, rng, { needW }) {
  const [wl, wr] = site.water(0);
  const gap = needW + rng.range(5, 11);
  if (wr - wl < gap + 6) return null;
  const width = 13;
  const yb = rng.range(15, 24);
  const slack = (wr - wl - gap) / 2 - 2;
  const gx = (wl + wr) / 2 + rng.range(-1, 1) * Math.max(0, slack);
  const l = gx - gap / 2;
  const r = gx + gap / 2;
  const x0 = site.reach(-1, yb + 3) - 12;
  const x1 = site.reach(1, yb + 3) + 12;
  const left = [];
  const right = [];
  for (let x = l - 9; x > wl - 4; x -= 30) left.push(x);
  for (let x = r + 9; x < wr + 4; x += 30) right.push(x);
  const colliders = [];
  // A slab hangs from the edge of one of the stumps, its end in the water.
  const side = rng.sign();
  const edge = side > 0 ? r : l;
  const drop = Math.atan2(yb + 4, 13) * side;
  const slabLen = Math.hypot(yb + 5, 13);
  // It leans away from the gap, under its own half of the bridge.
  const slab = { x: edge + side * 6.5, y: (yb - 3) / 2, len: slabLen, roll: -drop };
  if (x0 < l - 2) colliders.push(boxShape((x0 + l) / 2, yb + 1.7, 0, l - x0, 3.4, width));
  if (x1 > r + 2) colliders.push(boxShape((r + x1) / 2, yb + 1.7, 0, x1 - r, 3.4, width));
  colliders.push(...pierShapes(site, [...left, ...right], yb, width));
  colliders.push(boxShape(slab.x, slab.y, 0, slabLen, 1.6, width * 0.8, { roll: slab.roll }));
  const lamps = [];
  return {
    kind: 'gap',
    z0: -width / 2,
    z1: width / 2,
    colliders,
    lamps,
    openings: [
      { z: 0, z0: -width / 2, kind: 'gap', inside: (x, y) => x > l && x < r && y < yb + 9 },
      { z: 0, z0: -width / 2, kind: 'bridge', inside: (x, y) => (x <= l || x >= r) && y < yb },
    ],
    route: [{ x: gx, y: yb, z: 0 }],
    risky: null,
    *build(kit, pal) {
      const color = concreteColor(pal);
      const vr = kit.rng;
      const c = kit.mesh.concrete;
      const foot = (x) => site.foot(x);
      if (x0 < l - 2) roadDeck(kit, lamps, { xa: x0, xb: l, yb, piers: left, width, color, foot });
      yield;
      if (x1 > r + 2) roadDeck(kit, lamps, { xa: r, xb: x1, yb, piers: right, width, color, foot });
      yield;
      // Torn edges: chunks and bent reinforcing bars.
      for (const [x, s] of [[l, 1], [r, -1]]) {
        for (let i = 0; i < 9; i++) {
          const z = (i / 8 - 0.5) * (width - 1);
          c.tint(color, vr.range(0.6, 0.95));
          const y = yb + vr.range(0.3, 2.4);
          c.box(x + s * vr.range(-0.3, 1), y, z, vr.range(1.2, 3), vr.range(0.6, 1.8), vr.range(1, 2.4), { x: new Vector3(Math.cos(i), Math.sin(i) * 0.4, 0.3).normalize(), y: new Vector3(-Math.sin(i) * 0.4, Math.cos(i), 0).normalize() });
          kit.mesh.steel.tint(PAINTS.rust, 0.8);
          const bx = x + s * vr.range(1.4, 3.2);
          kit.mesh.steel.beam(x, yb + 1.6, z, bx, yb + vr.range(0.6, 2.4), z + vr.range(-0.4, 0.4), 0.13);
          kit.mesh.steel.beam(bx, yb + vr.range(0.8, 2.2), z, bx + s * vr.range(0.3, 1), yb - vr.range(0, 1.8), z, 0.13);
        }
        kit.mesh.glow.tint(WARN);
        kit.mesh.glow.box(x - s * 1.5, yb + 5, width / 2 - 0.5, 0.7, 0.7, 0.7);
        kit.mesh.steel.tint(PAINTS.yellow);
        kit.mesh.steel.box(x - s * 1.5, yb + 3.7, width / 2 - 0.5, 0.25, 2.4, 0.25);
        lamps.push({ x: x - s * 1.5, y: yb + 5, z: width / 2 - 0.5, size: 8, color: 0xff4020, blink: 0.9 });
        // Barrier: striped boards across the road.
        for (let i = 0; i < 8; i++) {
          kit.mesh.paint.tint(i % 2 ? WHITE : RED);
          kit.mesh.paint.box(x - s * 3, yb + 3.7, (i / 7 - 0.5) * (width - 2), 0.25, 0.9, (width - 2) / 8 + 0.1);
        }
      }
      const along = new Vector3(Math.cos(slab.roll), Math.sin(slab.roll), 0);
      const up = new Vector3(-Math.sin(slab.roll), Math.cos(slab.roll), 0);
      c.tint(color, 0.95);
      c.box(slab.x, slab.y, 0, slabLen, 1.8, width * 0.9, { x: along, y: up });
      c.tint(ASPHALT);
      c.box(slab.x + up.x, slab.y + up.y, 0, slabLen * 0.98, 0.3, width * 0.78, { x: along, y: up });
      const wx = edge + side * 13;
      rubble(c, wx - side * 2, 0, 0, 7, 9, vr, color);
      foamRing(kit.mesh.foam, wx - side * 2, 0, 6, 7, 5);
    },
  };
}

// ------------------------------------------------------------------------- dam

export function dam(site, rng, { needW, needH }) {
  const [wl, wr] = site.water(0);
  const half = needW / 2 + rng.range(2.5, 6);
  if (wr - wl < half * 2 + 10) return null;
  const crown = 3 + needH + rng.range(3, 9);
  const top = crown + rng.range(15, 26);
  const thick = 15;
  const slack = (wr - wl) / 2 - half - 7;
  const gx = (wl + wr) / 2 + rng.range(-1, 1) * Math.max(0, slack * 0.8);
  const x0 = Math.max(site.reach(-1, top) - 14, -190);
  const x1 = Math.min(site.reach(1, top) + 14, 190);
  const gate = new Opening({ x: gx, half, crown, rise: 0 });
  const tower = 7;
  const colliders = [
    new Wall(x0, x1, -12, top, 0, thick / 2, [gate]),
    ...[-1, 1].map((s) => boxShape(gx + s * (half + tower / 2), top / 2, 0, tower, top + 16, thick + 6)),
    boxShape(gx, top + 5, 0, half * 2 + tower * 2, 6, 9),
  ];
  // Spillways: water pouring from round outlets either side.
  const spouts = [];
  for (let x = gx + half + 18; x < wr - 2; x += 17) spouts.push(x);
  for (let x = gx - half - 18; x > wl + 2; x -= 17) spouts.push(x);
  const spoutY = Math.min(crown * 0.62, 17);
  const lamps = [];
  return {
    kind: 'dam',
    z0: -thick / 2,
    z1: thick / 2,
    colliders,
    lamps,
    openings: [{ z: 0, z0: -thick / 2, kind: 'dam', inside: (x, y) => gate.dist(x, y) < 0 }],
    route: [{ x: gx, y: 3 + needH * 0.5, z: 0 }],
    risky: null,
    *build(kit, pal) {
      const c = kit.mesh.concrete;
      const color = concreteColor(pal);
      const T = thick / 2;
      // Face: slightly sloping panels between buttresses. The slope only adds at the foot.
      const panel = (xa, xb) => {
        if (xb - xa < 0.5) return;
        const n = Math.max(1, Math.round((xb - xa) / 8));
        for (let i = 0; i < n; i++) {
          const a = xa + ((xb - xa) * i) / n;
          const b = xa + ((xb - xa) * (i + 1)) / n;
          c.tint(color, i % 2 ? 0.96 : 1.03);
          c.quad(a, -10, T + 3.5, b, -10, T + 3.5, b, top, T, a, top, T, { u: a, v: -10, shade: 0.72 });
          c.quad(b, -10, -T - 3.5, a, -10, -T - 3.5, a, top, -T, b, top, -T, { u: a, v: -10, shade: 0.72 });
        }
        const count = Math.floor((xb - xa) / 17);
        for (let i = 0; i <= count; i++) {
          const x = Math.min(xb - 1, xa + 9 + i * 17);
          c.tint(color, 1.1);
          for (const s of [-1, 1]) c.beam(x, -10, s * (T + 5.5), x, top - 5, s * (T + 0.2), 2.2, 2.6);
        }
      };
      panel(x0, gx - half);
      panel(gx + half, x1);
      yield;
      // Above the gate, its sides and ceiling.
      c.tint(color);
      for (const s of [1, -1]) {
        const a = gx - half * s;
        const b = gx + half * s;
        c.quad(a, crown, s * T, b, crown, s * T, b, top, s * T, a, top, s * T, { u: a, v: crown });
      }
      c.quad(gx - half, crown, -T, gx + half, crown, -T, gx + half, crown, T, gx - half, crown, T, { shade: 0.5 });
      // Crest: walkway, corbels, railing.
      c.tint(color, 1.15);
      c.box((x0 + x1) / 2, top + 0.6, 0, x1 - x0, 1.2, thick + 3);
      c.tint(color, 0.85);
      for (let x = x0 + 2; x < x1; x += 4.5) for (const s of [-1, 1]) c.box(x, top - 0.8, s * (T + 0.7), 1.2, 1.8, 1.6);
      kit.mesh.steel.tint(PAINTS.cream, 0.6);
      for (const s of [-1, 1]) railing(kit.mesh.steel, x0, x1, top + 1.2, s * (T + 1), { step: 4 });
      yield;
      // Gate towers with the lifted steel gate and its hoist between them.
      for (const s of [-1, 1]) {
        const x = gx + s * (half + tower / 2);
        c.tint(color, 1.08);
        c.box(x, (top + 8 - 10) / 2, 0, tower, top + 18, thick + 6, { low: 0.72 });
        c.tint(color, 1.25);
        c.box(x, top + 8.4, 0, tower + 1.6, 1, thick + 7.6);
        c.tint(color, 0.9);
        for (let y = 8; y < top; y += 11) c.box(x, y, 0, tower + 0.5, 0.8, thick + 6.6);
        for (let y = top - 4; y > 8; y -= 6.5) {
          kit.mesh.glow.tint(WARM, 0.6);
          kit.mesh.glow.box(x, y, thick / 2 + 3.05, 1.1, 2, 0.12);
        }
        // Striped edges mark the way through.
        for (let i = 0; i < 9; i++) {
          kit.mesh.paint.tint(i % 2 ? PAINTS.yellow : DARK);
          kit.mesh.paint.box(gx + s * (half + 0.45), 2 + ((crown - 3) * (i + 0.5)) / 9, thick / 2 + 3.1, 1.1, (crown - 3) / 9, 0.3);
        }
        kit.mesh.glow.tint(WARN);
        kit.mesh.glow.box(x, top + 9.6, 0, 1, 1.3, 1);
        lamps.push({ x, y: top + 9.6, z: 0, size: 12, color: 0xff3018, blink: 1.4 });
        lamps.push({ x: gx + s * half, y: crown, z: thick / 2 + 3.6, size: 7, color: 0xffa040, blink: 0 });
        foamRing(kit.mesh.foam, x, 0, tower / 2, thick / 2 + 3, 5);
      }
      const st = kit.mesh.steel;
      st.tint(PAINTS.teal, 1.1);
      st.box(gx, top + 5, 0, half * 2, 5, 6);
      st.box(gx, crown + 3.4, T + 1.2, half * 2, 6.8, 1.6);
      st.tint(PAINTS.teal, 1.5);
      for (let i = 0; i <= 6; i++) st.box(gx - half + (i * half * 2) / 6, crown + 3.4, T + 2.2, 0.6, 6.8, 0.6);
      for (const y of [crown + 0.4, crown + 3.4, crown + 6.4]) st.box(gx, y, T + 2.2, half * 2, 0.6, 0.6);
      st.tint(DARK, 2);
      for (const s of [-0.6, 0.6]) st.box(gx + s * half, (crown + 7 + top + 3) / 2, T + 1, 0.35, top - crown - 4, 0.35);
      yield;
      const w = kit.mesh.falls;
      for (const x of spouts) {
        c.tint(color, 1.2);
        c.tube([{ x, y: spoutY, z: T, r: 3.1 }, { x, y: spoutY, z: T + 5.5, r: 3.1 }], 12, { capEnd: true });
        c.tint(DARK, 0.6);
        c.tube([{ x, y: spoutY, z: T + 5.5, r: 2.3 }, { x, y: spoutY, z: T + 5.6, r: 2.3 }], 12, { capEnd: true });
        // A curved sheet of water, thrown forward and falling.
        const fall = Math.sqrt((2 * spoutY) / 10);
        w.sheet(8, 10, (u, v, o) => {
          const t = v * fall;
          const a = (u - 0.5) * Math.PI;
          const r = 2.1 + v * 1.6;
          o.x = x + Math.sin(a) * r;
          o.y = spoutY - 5 * t * t - 1.2 + Math.cos(a) * r * 0.9;
          o.z = T + 5.5 + t * 8;
        });
        fixFallUv(w, 9, 11, spoutY * 1.3);
        foamRing(kit.mesh.foam, x, T + 5.5 + fall * 8, 0.7, 0.7, 9, 1.3, 3);
      }
      // Cables of light along the crest at night.
      for (let x = x0 + 10; x < x1; x += 26) {
        st.tint(DARK, 2);
        streetLamp(st, kit.mesh.glow, lamps, x, top + 1.2, T, -2.5, 5);
      }
    },
  };
}

/** Falls want uv = (across, metres down): rewrite the ones of the last sheet. */
function fixFallUv(m, w, rows, metres) {
  const first = m.nv - w * rows;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < w; i++) {
      m.s.uv[(first + j * w + i) * 2] = i / (w - 1);
      m.s.uv[(first + j * w + i) * 2 + 1] = (j / (rows - 1)) * metres;
    }
  }
}
