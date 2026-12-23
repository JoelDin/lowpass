// Steel: suspension bridge, railway truss with its train, cable cars, tower cranes.
import { Capsule, Mover } from '../colliders.js';
import {
  boxShape, concreteColor, foamRing, lattice, railing, rodsAlong, stoneColor, streetLamp,
  ASPHALT, DARK, PAINTS, RED, WARM, WARN, WHITE,
} from './parts.js';

const RED_LIGHT = 0xff3018;

// ----------------------------------------------------------- suspension bridge

export function suspension(site, rng, { needW, needH }) {
  const [wl, wr] = site.water(0);
  if (wr - wl < needW + 14) return null;
  const yb = 3 + needH + rng.range(2, 12); // underside of the deck
  const deck = yb + 3.8;
  const width = 15;
  const Z = width / 2 + 0.6; // the two cable planes
  const mid = (wl + wr) / 2;
  const tx = Math.max(needW / 2 + 5, Math.min((wr - wl) / 2 - 3, rng.range(38, 58)));
  const towerTop = deck + Math.min(46, Math.max(24, tx * 0.62));
  const lowest = deck + 5;
  const x0 = site.reach(-1, deck) - 12;
  const x1 = site.reach(1, deck) + 12;
  const cable = (x) => {
    const u = (x - mid) / tx;
    if (Math.abs(u) <= 1) return lowest + (towerTop - lowest) * u * u;
    const end = u < 0 ? x0 + 6 : x1 - 6;
    const from = mid + Math.sign(u) * tx;
    const t = Math.min(1, (x - from) / (end - from || 1));
    return towerTop + (deck + 1 - towerTop) * t - Math.sin(t * Math.PI) * 2;
  };
  const colliders = [boxShape((x0 + x1) / 2, yb + 1.9, 0, x1 - x0, 3.8, width)];
  const legs = [];
  for (const s of [-1, 1]) {
    const x = mid + s * tx;
    for (const z of [-Z, Z]) {
      const y0 = site.foot(x, z);
      legs.push({ x, z, y0 });
      colliders.push(boxShape(x, (y0 + towerTop) / 2, z, 4, towerTop - y0, 3));
    }
    colliders.push(boxShape(x, towerTop - 3, 0, 3, 4, Z * 2));
    colliders.push(boxShape(x, deck + (towerTop - deck) * 0.48, 0, 2.6, 3, Z * 2));
    if (site.ground(x) < 1) colliders.push(boxShape(x, -3, 0, 9, 10, width + 8));
  }
  const line = [];
  for (let k = 0; k <= 12; k++) line.push(mid - tx + (k / 12) * tx * 2);
  const path = [{ x: x0 + 6 }, { x: (x0 + 6 + mid - tx) / 2 }, ...line.map((x) => ({ x })), { x: (x1 - 6 + mid + tx) / 2 }, { x: x1 - 6 }];
  for (const q of path) q.y = cable(q.x);
  for (const z of [-Z, Z]) colliders.push(...rodsAlong(path.map((q) => ({ ...q, z, r: 0.5 })), 1));
  // Hangers are far apart, so a brave pilot can thread them.
  const hangers = [];
  const count = Math.max(2, Math.round((tx * 2) / 24));
  for (let i = 1; i < count; i++) hangers.push(mid - tx + (i * tx * 2) / count);
  for (const x of hangers) for (const z of [-Z, Z]) if (cable(x) > deck + 7) colliders.push(new Capsule(x, deck, z, x, cable(x), z, 0.24));
  const lamps = [];
  for (const s of [-1, 1]) lamps.push({ x: mid + s * tx, y: towerTop + 4.5, z: 0, size: 13, color: RED_LIGHT, blink: 1.6 });
  const paint = rng.pick(['orange', 'orange', 'teal', 'red', 'cream']);
  return {
    kind: 'bridge',
    z0: -Z - 1,
    z1: Z + 1,
    colliders,
    lamps,
    openings: [
      { z: 0, z0: -Z, kind: 'bridge', inside: (x, y) => y < yb },
      { z: 0, z0: -Z, kind: 'cables', inside: (x, y) => y > deck && Math.abs(x - mid) < tx && y < cable(x) },
    ],
    route: [{ x: mid + rng.range(-0.4, 0.4) * tx, y: 3 + needH * 0.45, z: 0 }],
    risky: [{ x: mid + rng.sign() * tx * 0.62, y: deck + 9, z: 0 }],
    *build(kit, pal) {
      const color = PAINTS[paint];
      const st = kit.mesh.steel;
      const c = kit.mesh.concrete;
      const mx = (x0 + x1) / 2;
      const len = x1 - x0;
      // Stiffening truss of the deck.
      for (const z of [-width / 2, width / 2]) {
        st.tint(color);
        st.box(mx, yb + 0.35, z, len, 0.7, 0.7);
        st.box(mx, yb + 3.3, z, len, 0.8, 0.8);
        st.tint(color, 0.82);
        const n = Math.round(len / 5.5);
        for (let i = 0; i < n; i++) {
          const a = x0 + (i / n) * len;
          const b = x0 + ((i + 1) / n) * len;
          st.beam(a, i % 2 ? yb + 3 : yb + 0.5, z, b, i % 2 ? yb + 0.5 : yb + 3, z, 0.4);
          st.box(b, yb + 1.8, z, 0.35, 2.8, 0.35);
        }
      }
      yield;
      st.tint(color, 0.55);
      const cross = Math.round(len / 5.5);
      for (let i = 0; i <= cross; i++) st.box(x0 + (i / cross) * len, yb + 0.7, 0, 0.5, 0.9, width);
      c.tint(concreteColor(pal), 0.7);
      c.box(mx, yb + 2.9, 0, len, 0.7, width - 1);
      c.tint(ASPHALT);
      c.box(mx, yb + 3.4, 0, len, 0.35, width - 2.6);
      kit.mesh.paint.tint(WHITE);
      for (let x = x0; x < x1; x += 7) kit.mesh.paint.box(x + 1.5, yb + 3.6, 0, 3, 0.05, 0.3);
      st.tint(color, 1.05);
      for (const s of [-1, 1]) railing(st, x0, x1, deck, s * (width / 2), { step: 4 });
      yield;
      // Towers: two tapered legs, art-deco cross beams, saddles for the cables.
      for (const { x, z, y0 } of legs) {
        st.tint(color);
        const steps = [[y0 < 1 ? 1 : y0, deck, 4.6, 3.6], [deck, deck + (towerTop - deck) * 0.5, 4, 3.1], [deck + (towerTop - deck) * 0.5, towerTop, 3.5, 2.7]];
        for (const [a, b, sx, sz] of steps) {
          st.tint(color);
          st.box(x, (a + b) / 2, z, sx * 0.72, b - a, sz, { low: 0.85 });
          st.tint(color, 1.12);
          for (const s of [-1, 1]) st.box(x + s * sx * 0.38, (a + b) / 2, z, sx * 0.24, b - a, sz * 0.7, { low: 0.85 });
          st.box(x, b - 0.3, z, sx + 0.5, 0.8, sz + 0.5);
        }
        st.tint(color, 1.2);
        st.box(x, towerTop + 0.9, z, 4.4, 1.8, 2.4, { taper: 0.6 });
        kit.mesh.glow.tint(WARN);
      }
      for (const s of [-1, 1]) {
        const x = mid + s * tx;
        for (const [y, h] of [[towerTop - 3, 4], [deck + (towerTop - deck) * 0.48, 3], [yb - 3, 3]]) {
          st.tint(color, 0.95);
          st.box(x, y, 0, 2, h, Z * 2 - 2);
          st.tint(color, 1.15);
          for (let i = -3; i <= 3; i++) st.box(x, y, i * 1.8, 2.5, h * 0.8, 0.45);
          st.box(x, y + h / 2, 0, 2.7, 0.4, Z * 2 - 2);
        }
        st.box(x, towerTop + 0.8, 0, 0.3, 6.6, 0.3);
        kit.mesh.glow.tint(WARN);
        kit.mesh.glow.box(x, towerTop + 4.5, 0, 0.9, 0.9, 0.9);
        if (site.ground(x) < 1) {
          c.tint(concreteColor(pal), 1);
          c.box(x, -3, 0, 9, 10, width + 8, { low: 0.7 });
          c.tint(concreteColor(pal), 1.2);
          c.box(x, 2.1, 0, 7.5, 0.6, width + 6.5);
          foamRing(kit.mesh.foam, x, 0, 4.5, width / 2 + 4, 6);
        }
      }
      yield;
      // Main cables with clamps, and the hangers.
      for (const z of [-Z, Z]) {
        st.tint(color, 0.9);
        const smooth = [];
        for (let k = 0; k <= 4; k++) smooth.push(x0 + 6 + ((mid - tx - x0 - 6) * k) / 4);
        for (let k = 1; k <= 28; k++) smooth.push(mid - tx + (k / 28) * tx * 2);
        for (let k = 1; k <= 4; k++) smooth.push(mid + tx + ((x1 - 6 - mid - tx) * k) / 4);
        st.tube(smooth.map((x) => ({ x, y: cable(x), z, r: 0.5 })), 7);
        for (const x of hangers) {
          st.tint(WHITE, 0.7);
          st.tube([{ x, y: deck - 0.5, z, r: 0.24 }, { x, y: cable(x), z, r: 0.24 }], 5);
          st.tint(color, 1.2);
          st.box(x, cable(x), z, 1.3, 1.5, 1.4);
          st.box(x, deck + 0.2, z, 1, 1.4, 1);
        }
      }
      // A string of small lights along the cables.
      kit.mesh.glow.tint(WARM);
      for (let k = 0; k <= 16; k++) {
        const x = mid - tx + (k / 16) * tx * 2;
        kit.mesh.glow.box(x, cable(x) + 0.75, Z, 0.45, 0.45, 0.45);
        if (k % 2) lamps.push({ x, y: cable(x) + 0.75, z: Z, size: 3.2, color: 0xffc070, blink: 0 });
      }
      kit.mesh.steel.tint(DARK, 2);
      for (let x = x0 + 10; x < x1; x += 30) streetLamp(st, kit.mesh.glow, lamps, x, deck, -width / 2 + 0.6, 2.4, 6);
    },
  };
}

// --------------------------------------------------------------- railway truss

const WAGON = 14;

export function railway(site, rng, { needW, needH }) {
  const [wl, wr] = site.water(0);
  const span = needW + 8 + rng.range(0, 12);
  if (wr - wl < needW + 10) return null;
  const yb = 3 + needH + rng.range(1, 9);
  const depth = 8.5;
  const width = 7;
  const top = yb + depth;
  const mid = (wl + wr) / 2;
  const mainX = mid + rng.range(-1, 1) * Math.max(0, (wr - wl - span) / 2 - 2) * 0.7;
  const x0 = site.reach(-1, top + 3) - 6;
  const x1 = site.reach(1, top + 3) + 6;
  const piers = [];
  for (let x = mainX - span / 2; x > wl - 14; x -= span) piers.push(x);
  for (let x = mainX + span / 2; x < wr + 14; x += span) piers.push(x);
  const colliders = [boxShape((x0 + x1) / 2, (yb + top) / 2, 0, x1 - x0, depth, width)];
  for (const x of piers) {
    const y0 = site.foot(x);
    if (y0 > yb - 4) continue;
    colliders.push(boxShape(x, (Math.max(y0, 3) + yb) / 2, 0, 4.4, yb - Math.max(y0, 3), 8));
    if (y0 < 3) colliders.push(boxShape(x, -2, 0, 7, 10.6, 13));
  }
  const wagons = rng.int(5, 8);
  const length = (wagons + 1) * (WAGON + 1);
  const dir = rng.sign();
  const speed = rng.range(17, 24);
  const loop = x1 - x0 + length + 40;
  const phase = rng() * loop;
  const train = new Mover(boxShape(0, top + 2.9, 0, length - 1, 4.6, 3.2), 50);
  colliders.push(train);
  const lamps = [];
  const head = { x: 0, y: top + 2.4, z: 2, size: 9, color: 0xfff0c8, blink: 0 };
  lamps.push(head);
  const paint = rng.pick(['rust', 'green', 'red', 'teal']);
  const livery = rng.pick(['red', 'blue', 'green', 'yellow']);
  let cars = null;
  return {
    kind: 'bridge',
    z0: -width / 2 - 1,
    z1: width / 2 + 1,
    colliders,
    lamps,
    openings: [{ z: 0, z0: -width / 2, kind: 'bridge', inside: (x, y) => y < yb }],
    route: [{ x: mainX, y: 3 + needH * 0.45, z: 0 }],
    risky: null,
    animate(time) {
      const s = (time * speed + phase) % loop;
      const front = dir > 0 ? x0 - 20 + s : x1 + 20 - s;
      const center = front - (dir * length) / 2;
      train.moveTo(center, 0, dir * speed, 0);
      head.x = front;
      // Hidden inside the mountain most of the time it is off the bridge.
      if (cars) for (let i = 0; i < cars.length; i++) {
        const x = front - dir * (i + 0.5) * (WAGON + 1);
        cars[i].position.x = x;
        cars[i].visible = x > x0 - 10 && x < x1 + 10;
      }
      head.size = front > x0 && front < x1 ? 9 : 0;
    },
    *build(kit, pal) {
      const st = kit.mesh.steel;
      const color = PAINTS[paint];
      const len = x1 - x0;
      const n = Math.round(len / 8);
      const px = (i) => x0 + (i / n) * len;
      for (const z of [-width / 2 + 0.3, width / 2 - 0.3]) {
        st.tint(color, 1.05);
        st.box((x0 + x1) / 2, yb + 0.4, z, len, 0.8, 0.7);
        st.box((x0 + x1) / 2, top - 0.4, z, len, 0.8, 0.8);
        for (let i = 0; i < n; i++) {
          st.tint(color, 0.85);
          const up = i % 2 === 0;
          st.beam(px(i), up ? yb + 0.6 : top - 0.6, z, px(i + 1), up ? top - 0.6 : yb + 0.6, z, 0.55, 0.65);
          st.box(px(i), (yb + top) / 2, z, 0.45, depth - 1, 0.45);
          // Gusset plates where the bars meet.
          st.tint(color, 1.1);
          st.box(px(i), up ? yb + 0.9 : top - 0.9, z + Math.sign(z) * 0.32, 1.9, 1.6, 0.14);
        }
        yield;
      }
      st.tint(color, 0.6);
      for (let i = 0; i <= n; i++) {
        st.box(px(i), yb + 0.4, 0, 0.45, 0.6, width - 0.8);
        st.box(px(i), top - 0.4, 0, 0.45, 0.7, width - 0.8);
        if (i < n) st.beam(px(i), yb + 0.4, i % 2 ? -3 : 3, px(i + 1), yb + 0.4, i % 2 ? 3 : -3, 0.3);
      }
      // Track.
      const w = kit.mesh.concrete;
      w.tint(PAINTS.rust, 0.4);
      const ties = Math.floor(len / 1.6);
      for (let i = 0; i < ties; i++) w.box(x0 + i * 1.6, top + 0.12, 0, 0.5, 0.25, 3.4);
      st.tint(WHITE, 0.45);
      for (const z of [-0.85, 0.85]) st.box((x0 + x1) / 2, top + 0.38, z, len, 0.28, 0.16);
      st.tint(color, 0.9);
      for (const s of [-1, 1]) railing(st, x0, x1, top, s * (width / 2 + 0.2), { step: 4, height: 1.3 });
      yield;
      // Piers: lattice towers on stone feet.
      const stone = kit.mesh.stone;
      const sc = stoneColor(pal);
      for (const x of piers) {
        const y0 = site.foot(x);
        if (y0 > yb - 4) continue;
        st.tint(color, 0.95);
        lattice(st, x, Math.max(y0, 3), 0, x, yb, 0, 8, 4.6, { bar: 0.42, panel: 5, endW: 6, endH: 3 });
        if (y0 < 3) {
          stone.tint(sc);
          stone.box(x, -2, 0, 7, 10.6, 13, { low: 0.7, taper: 0.92 });
          stone.tint(sc, 1.2);
          stone.box(x, 3.4, 0, 7.4, 0.7, 13.2);
          foamRing(kit.mesh.foam, x, 0, 3.5, 6.5, 5);
        }
        yield;
      }
      // Stone portals where the line enters the rock.
      for (const s of [-1, 1]) {
        const x = site.reach(s, top - 3);
        stone.tint(sc, 1.1);
        for (const z of [-4.2, 4.2]) stone.box(x + s * 4, top + 2, z, 11, 13, 2.4);
        stone.box(x + s * 4, top + 9.2, 0, 11.6, 2.6, 11.4);
        stone.tint(sc, 1.3);
        stone.box(x - s * 1.4, top + 8, 0, 1.2, 1.4, 12);
      }
      const engine = kit.part(`engine-${livery}`, (m, glow) => buildEngine(m, glow, PAINTS[livery]));
      engine.rotation.y = dir > 0 ? 0 : Math.PI;
      cars = [engine];
      for (let i = 0; i < wagons; i++) {
        const kind = ['tank', 'box', 'gondola'][Math.floor(kit.rng() * 3)];
        cars.push(kit.part(`wagon-${kind}`, (m) => buildWagon(m, kind)));
      }
      for (const car of cars) {
        car.position.set(-9999, top + 0.5, 0);
        kit.group.add(car);
      }
    },
  };
}

function wheels(m) {
  m.tint(DARK);
  m.box(0, 0.75, 0, WAGON - 1, 0.35, 2.3);
  for (const x of [-4.6, -3, 3, 4.6]) for (const z of [-0.95, 0.95]) m.tube([{ x, y: 0.5, z: z - 0.15, r: 0.5 }, { x, y: 0.5, z: z + 0.15, r: 0.5 }], 9, { capStart: true, capEnd: true });
}

function buildEngine(m, glow, color) {
  wheels(m);
  m.tint(color);
  m.box(-1, 2.6, 0, 11.4, 3.2, 2.7);
  m.box(5.2, 1.9, 0, 2.2, 1.9, 2.7);
  m.tint(color, 1.25);
  m.box(-1, 4.3, 0, 11, 0.3, 2.2);
  m.tint(WHITE);
  m.box(-0.2, 2.1, 0, 13, 0.4, 2.76);
  m.tint(DARK, 2);
  for (let i = 0; i < 4; i++) m.box(-5 + i * 1.7, 4.6, 0, 1.1, 0.4, 1.5);
  glow.tint(WARM, 0.5);
  glow.box(3.6, 3.4, 0, 1.6, 0.9, 2.74);
  glow.box(4.72, 3.4, 0, 0.1, 0.9, 2.1);
  glow.tint(WHITE, 5);
  for (const z of [-0.8, 0.8]) glow.box(6.33, 1.9, z, 0.12, 0.45, 0.5);
}

function buildWagon(m, kind) {
  wheels(m);
  if (kind === 'tank') {
    m.tint(WHITE, 0.62);
    m.tube([{ x: -6.2, y: 2.4, z: 0, r: 1 }, { x: -5.8, y: 2.4, z: 0, r: 1.45 }, { x: 5.8, y: 2.4, z: 0, r: 1.45 }, { x: 6.2, y: 2.4, z: 0, r: 1 }], 14, { capStart: true, capEnd: true });
    m.tint(PAINTS.yellow);
    m.box(0, 2.4, 0, 0.5, 2.96, 2.96);
    m.tint(DARK, 3);
    m.cylinder(0, 3.7, 4.3, 0, 0.5, 0.5, 10);
  } else if (kind === 'box') {
    m.tint(PAINTS.rust, 1.1);
    m.box(0, 2.6, 0, 12.8, 3.2, 2.7);
    m.tint(PAINTS.rust, 0.7);
    for (let x = -6; x <= 6; x += 1.5) m.box(x, 2.6, 0, 0.18, 3.1, 2.86);
    m.box(0, 4.3, 0, 13, 0.2, 2.5);
  } else {
    m.tint(PAINTS.blue);
    m.box(0, 1.9, 0, 12.8, 1.8, 2.7);
    m.tint(PAINTS.blue, 0.7);
    for (let x = -6; x <= 6; x += 2) m.box(x, 1.9, 0, 0.2, 1.8, 2.9);
    m.tint(DARK, 1.4);
    for (let i = 0; i < 5; i++) m.box(-4.8 + i * 2.4, 2.9, 0, 2.3, 0.9, 2.1, { taper: 0.25 });
  }
}

// ------------------------------------------------------------------ cable cars

export function cableway(site, rng, { needW, needH, level }) {
  const lines = level > 0.35 ? 2 : 1;
  const colliders = [];
  const lamps = [];
  const ropes = [];
  const cabins = [];
  const paint = rng.pick(['red', 'yellow', 'blue', 'orange']);
  let z = 0;
  for (let i = 0; i < lines; i++) {
    const y = i === 0 ? rng.range(26, 36) + needH * 0.5 : rng.range(56, 70);
    const xl = site.reach(-1, y, z) - 4;
    const xr = site.reach(1, y, z) + 4;
    const sag = (xr - xl) * 0.05;
    const heightAt = (x) => {
      const t = (x - xl) / (xr - xl);
      return y + 6 - sag * 4 * t * (1 - t);
    };
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const x = xl + ((xr - xl) * k) / 10;
      pts.push({ x, y: heightAt(x), z, r: 0.3 });
    }
    colliders.push(...rodsAlong(pts, 1));
    // Cabins keep a gap wide enough to fly between them.
    const gap = Math.max(needW + 9, (xr - xl) / 3.2);
    const count = Math.max(2, Math.ceil((xr - xl) / gap));
    const speed = rng.sign() * rng.range(3.5, 6);
    const phase = rng() * gap;
    for (let k = 0; k < count; k++) {
      const m = new Mover(boxShape(0, -5.2, z, 5.6, 3.6, 3.2, { part: cabins.length + 1 }), 12);
      cabins.push({ m, xl, gap, speed, start: phase + k * gap, loop: count * gap, xr, heightAt, z, mesh: null });
      colliders.push(m);
    }
    ropes.push({ pts, xl, xr, y, z, heightAt });
    z -= 46;
  }
  return {
    kind: 'cable',
    z0: z + 40,
    z1: 4,
    parts: cabins.length + 1,
    colliders,
    lamps,
    openings: ropes.map((r) => ({ z: r.z, z0: r.z - 2, kind: 'cable', inside: (x, y) => y < r.heightAt(x) - 1 })),
    route: [{ x: 0, y: 5 + needH * 0.4, z: 0 }],
    risky: null,
    animate(time) {
      for (const c of cabins) {
        const s = (((c.start + time * c.speed) % c.loop) + c.loop) % c.loop;
        const x = c.xl + s;
        const slope = (c.heightAt(x + 0.5) - c.heightAt(x - 0.5)) * c.speed;
        c.m.moveTo(x, c.heightAt(x), c.speed, slope);
        if (c.mesh) {
          c.mesh.position.set(x, c.heightAt(x), c.z);
          c.mesh.rotation.z = Math.sin(time * 0.9 + c.start) * 0.05;
          c.mesh.visible = x < c.xr;
        }
        // Cabins past the far station wait inside the mountain.
        if (x > c.xr) c.m.moveTo(x, 900);
      }
    },
    *build(kit, pal) {
      const st = kit.mesh.steel;
      for (const r of ropes) {
        const smooth = [];
        for (let k = 0; k <= 30; k++) {
          const x = r.xl + ((r.xr - r.xl) * k) / 30;
          smooth.push({ x, y: r.heightAt(x), z: r.z, r: 0.24 });
        }
        st.tint(DARK, 2.5);
        st.tube(smooth, 6);
        // Marker balls, like on real aerial cables, so you see the line in time.
        const n = Math.round((r.xr - r.xl) / 13);
        for (let k = 1; k < n; k++) {
          const x = r.xl + ((r.xr - r.xl) * k) / n;
          const y = r.heightAt(x);
          kit.mesh.paint.tint(k % 2 ? PAINTS.orange : WHITE, 1.3);
          const b = [];
          for (let q = 0; q <= 6; q++) b.push({ x: x - Math.cos((q / 6) * Math.PI) * 0.95, y, z: r.z, r: Math.max(0.02, Math.sin((q / 6) * Math.PI) * 0.95) });
          kit.mesh.paint.tube(b, 10);
          if (k % 2) lamps.push({ x, y, z: r.z, size: 4, color: 0xff5028, blink: 1.1 });
        }
        for (const s of [-1, 1]) station(kit, pal, site, s, r, PAINTS[paint], lamps);
        yield;
      }
      for (const c of cabins) {
        c.mesh = kit.part(`cabin-${paint}`, (m, glow) => buildCabin(m, glow, PAINTS[paint]));
        kit.group.add(c.mesh);
      }
    },
  };
}

function station(kit, pal, site, s, rope, paint, lamps) {
  const x = s < 0 ? rope.xl + 3 : rope.xr - 3;
  const c = kit.mesh.concrete;
  const base = site.ground(x + s * 3, rope.z);
  const y = rope.heightAt(x);
  c.tint(concreteColor(pal), 1.05);
  c.box(x + s * 3, (base - 8 + y - 6) / 2, rope.z, 9, y - 6 - base + 8, 11);
  c.tint(concreteColor(pal), 1.3);
  c.box(x + s * 2.5, y - 6.3, rope.z, 12, 0.8, 13);
  const st = kit.mesh.steel;
  st.tint(paint);
  for (const z of [-4.5, 4.5]) for (const q of [-3, 5]) st.box(x + s * q, y - 2, rope.z + z, 0.6, 8, 0.6);
  kit.mesh.paint.tint(paint, 1.1);
  kit.mesh.paint.box(x + s * 1.5, y + 2.3, rope.z, 13, 0.7, 12, { taper: 0.92 });
  kit.mesh.glow.tint(WARM);
  kit.mesh.glow.box(x + s * 1, y + 1.8, rope.z, 9, 0.2, 1);
  lamps.push({ x, y: y + 1.4, z: rope.z, size: 9, color: 0xffb867, blink: 0 });
}

function buildCabin(m, glow, color) {
  m.tint(DARK, 2);
  m.beam(0, 0, 0, 0, -3.4, 0, 0.3, 0.3);
  m.box(0, 0.1, 0, 2.6, 0.5, 0.6);
  for (const x of [-0.9, 0.9]) m.tube([{ x, y: 0.35, z: -0.25, r: 0.42 }, { x, y: 0.35, z: 0.25, r: 0.42 }], 10, { capStart: true, capEnd: true });
  m.tint(color, 1.2);
  m.box(0, -3.5, 0, 5, 0.4, 2.8, { taper: 0.8 });
  m.tint(color);
  m.box(0, -6.2, 0, 5.6, 1.5, 3.2);
  m.box(0, -7.1, 0, 5.2, 0.4, 2.8);
  m.tint(WHITE);
  m.box(0, -5.75, 0, 5.66, 0.28, 3.26);
  for (const x of [-2.7, -0.9, 0.9, 2.7]) for (const z of [-1.5, 1.5]) m.box(x, -4.6, z, 0.2, 1.9, 0.2);
  glow.tint(WARM, 0.32);
  glow.box(0, -4.6, 0, 5.3, 1.7, 2.9);
}

// ---------------------------------------------------------------- tower cranes

export function cranes(site, rng, { needW, needH, level }) {
  const [wl, wr] = site.water(0);
  if (wr - wl < needW + 16) return null;
  const count = level > 0.3 ? 2 : 1;
  const colliders = [];
  const lamps = [];
  const list = [];
  let side = rng.sign();
  for (let i = 0; i < count; i++) {
    const z = -i * 58;
    const [l, r] = site.water(z);
    const bank = side < 0 ? l : r;
    const x = bank + side * 2;
    const y0 = site.foot(x, z);
    const jibY = rng.range(48, 66) + needH * 0.3 + i * 7;
    const reach = Math.min((r - l) * 0.86, 78);
    // The load hangs over the river, and leaves the other side open.
    const free = needW + 8;
    const loadX = bank - side * Math.max(16, Math.min(r - l - free - 6, reach * rng.range(0.35, 0.8)));
    const loadY = rng.range(12, 20);
    const part = i * 2;
    colliders.push(boxShape(x, (y0 + jibY + 8) / 2, z, 3.4, jibY + 8 - y0, 3.4, { part }));
    colliders.push(boxShape(x - (side * (reach - 16)) / 2, jibY + 1.2, z, reach + 16, 2.8, 2.4, { part }));
    const load = new Mover(boxShape(0, 0, z, 24, 4, 3.4, { part: part + 1 }), 8);
    const rope = new Mover(new Capsule(0, 3, z, 0, jibY - loadY, z, 0.3, 0.3, part + 1), 8);
    colliders.push(load, rope);
    lamps.push({ x, y: jibY + 12.6, z, size: 13, color: RED_LIGHT, blink: 1.3 }, { x: x - side * reach, y: jibY + 3, z, size: 9, color: RED_LIGHT, blink: 1.3 });
    list.push({ x, z, y0, jibY, reach, side, loadX, loadY, load, rope, mesh: null, swing: rng.range(2, 4), rate: rng.range(0.5, 0.8), phase: rng() * 6 });
    side = -side;
  }
  const paint = rng.pick(['yellow', 'red', 'orange']);
  const cargo = rng.pick(['orange', 'yellow', 'teal', 'red']);
  return {
    kind: 'crane',
    z0: -(count - 1) * 58 - 3,
    z1: 3,
    parts: count * 2,
    colliders,
    lamps,
    openings: list.map((c, i) => ({ z: c.z, z0: c.z - 3, part: i * 2 + 1, kind: 'crane', inside: (x, y) => y < c.jibY && (x - c.x) * c.side < 0 && Math.abs(x - c.x) < c.reach })),
    route: list.map((c) => {
      const edge = c.loadX - c.side * 14;
      const [l, r] = site.water(c.z);
      return { x: (edge + (c.side < 0 ? r : l)) / 2, y: 4 + needH * 0.45, z: c.z };
    }),
    risky: [{ x: list[0].loadX, y: 4.5, z: 0 }],
    animate(time) {
      for (const c of list) {
        const x = c.loadX + Math.sin(time * c.rate + c.phase) * c.swing;
        const v = Math.cos(time * c.rate + c.phase) * c.swing * c.rate;
        c.load.moveTo(x, c.loadY, v);
        c.rope.moveTo(x, c.loadY, v);
        if (c.mesh) {
          c.mesh.position.set(x, c.loadY, c.z);
          c.mesh.rotation.z = -Math.sin(time * c.rate + c.phase) * 0.06;
        }
      }
    },
    *build(kit, pal) {
      const st = kit.mesh.steel;
      const color = PAINTS[paint];
      for (const c of list) {
        const { x, z, jibY, reach, side: s } = c;
        st.tint(color);
        lattice(st, x, c.y0, z, x, jibY, z, 3.4, 3.4, { bar: 0.36, panel: 3.6 });
        yield;
        lattice(st, x, jibY + 1.2, z, x - s * reach, jibY + 1.2, z, 2.2, 2.6, { bar: 0.3, panel: 3.4, endW: 1.4, endH: 1.4 });
        lattice(st, x, jibY + 1.2, z, x + s * 16, jibY + 1.2, z, 2.2, 2.2, { bar: 0.3, panel: 3.4 });
        // Top of the mast and its stays.
        lattice(st, x, jibY + 2, z, x, jibY + 12, z, 2.4, 2.4, { bar: 0.3, panel: 3, endW: 0.6, endH: 0.6 });
        st.tint(DARK, 2);
        st.beam(x, jibY + 12, z, x - s * reach * 0.72, jibY + 2.6, z, 0.24);
        st.beam(x, jibY + 12, z, x + s * 15, jibY + 2.4, z, 0.24);
        yield;
        const con = kit.mesh.concrete;
        con.tint(concreteColor(pal), 0.9);
        for (let i = 0; i < 3; i++) con.box(x + s * (12 + i * 1.7), jibY - 0.4, z, 1.5, 4.4, 2.6);
        con.box(x, c.y0 + 2, z, 8, 7, 8, { low: 0.7 });
        if (c.y0 < 1) foamRing(kit.mesh.foam, x, z, 4, 4, 4);
        kit.mesh.paint.tint(WHITE);
        kit.mesh.paint.box(x - s * 2.8, jibY - 0.6, z + 1.8, 2.4, 2.6, 2);
        kit.mesh.glow.tint(WARM, 0.5);
        kit.mesh.glow.box(x - s * 3.1, jibY - 0.4, z + 2.1, 2, 1.3, 1.7);
        // Red and white end of the jib.
        for (let i = 0; i < 4; i++) {
          kit.mesh.paint.tint(i % 2 ? WHITE : RED);
          kit.mesh.paint.box(x - s * (reach - 1 - i * 2), jibY + 1.2, z, 2, 1.7, 1.7);
        }
        kit.mesh.glow.tint(WARN);
        kit.mesh.glow.box(x, jibY + 12.4, z, 0.8, 0.8, 0.8);
        kit.mesh.glow.box(x - s * reach, jibY + 2.6, z, 0.6, 0.6, 0.6);
        st.tint(DARK, 2);
        st.box(c.loadX, jibY - 0.6, z, 3, 0.9, 2.4);
        c.mesh = kit.part(`cargo-${cargo}`, (m, glow) => buildCargo(m, glow, PAINTS[cargo]));
        // One shared rope model, stretched to this crane.
        const rope = kit.part('rope', (m) => m.tint(DARK, 2).tube([{ x: 0, y: 0, z: 0, r: 0.2 }, { x: 0, y: 1, z: 0, r: 0.2 }], 5));
        rope.position.y = 6.4;
        rope.scale.y = jibY - c.loadY - 6.4;
        c.mesh.add(rope);
        kit.group.add(c.mesh);
      }
    },
  };
}

/** A 24 m piece of lattice girder in slings, on its way to some other bridge. */
function buildCargo(m, glow, color) {
  m.tint(color);
  lattice(m, -12, 0, 0, 12, 0, 0, 3.1, 3.6, { bar: 0.42, panel: 3.4 });
  m.tint(color, 1.2);
  for (const x of [-12, 12]) m.box(x, 0, 0, 0.5, 4, 3.5);
  for (let i = 0; i < 4; i++) {
    m.tint(i % 2 ? WHITE : RED);
    for (const s of [-1, 1]) m.box(s * (11.2 - i * 0.9), 0, 0, 0.9, 3.9, 3.4);
  }
  m.tint(DARK, 2);
  for (const x of [-7, 7]) for (const z of [-1.5, 1.5]) m.beam(x, 1.9, z, 0, 6.4, 0, 0.2);
  m.tint(PAINTS.yellow);
  m.box(0, 6.8, 0, 1.6, 1.4, 1.1);
  glow.tint(WARN);
  for (const x of [-12.3, 12.3]) glow.box(x, 1.6, 0, 0.3, 0.7, 0.9);
}

/** 12 x 5.4 x 5 m corrugated box, a bit bigger than life. */
export function container(m, x, y, z, color, along = 'x') {
  const L = along === 'x';
  const sx = L ? 12 : 5;
  const sz = L ? 5 : 12;
  m.tint(color, 0.8);
  m.box(x, y, z, sx - 0.3, 5.1, sz - 0.3);
  m.tint(color, 1.15);
  for (let i = -5; i <= 5; i++) {
    if (L) m.box(x + i * 1.02, y, z, 0.45, 4.9, sz);
    else m.box(x, y, z + i * 1.02, sx, 4.9, 0.45);
  }
  m.tint(color, 0.6);
  for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(x + (a * (sx - 0.3)) / 2, y, z + (b * (sz - 0.3)) / 2, 0.45, 5.4, 0.45);
  for (const v of [-2.5, 2.5]) m.box(x, y + v, z, sx, 0.4, sz);
}
