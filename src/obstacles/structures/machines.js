// Things that turn, float and sail: wind turbines, hot-air balloons, a container ship.
import { Color } from 'three';
import { Capsule, Ellipsoid, Mover, Rotor } from '../colliders.js';
import { clamp, lerp } from '../../core/rng.js';
import { boxShape, foamRing, DARK, PAINTS, RED, WARM, WARN, WHITE } from './parts.js';
import { container } from './steelwork.js';

// --------------------------------------------------------------- wind turbines

const BLADE = 29;

export function turbines(site, rng, { needW, needH, level }) {
  const count = rng.int(2, 3);
  const step = 74;
  const colliders = [];
  const list = [];
  const lamps = [];
  const route = [];
  let side = rng.sign();
  for (let i = 0; i < count; i++) {
    const z = -i * step;
    const [l, r] = site.water(z);
    const width = r - l;
    if (width < needW + 14) return null;
    // Off centre, so one side always has room to pass next to the tower.
    const room = Math.max(0, width / 2 - 6);
    const off = Math.min(room, Math.max(0, needW + 6 - width / 2) + rng.range(2, 14));
    const x = (l + r) / 2 + side * off;
    const hub = Math.max(BLADE + 9, 3 + needH * 0.8 + BLADE + rng.range(-6, 6));
    const y0 = site.foot(x, z);
    const speed = rng.sign() * lerp(0.55, 1.05, level) * rng.range(0.85, 1.15);
    const rotor = new Rotor(x, hub, z + 4.4, BLADE, { speed, phase: rng() * 6, root: 1.05, tip: 0.35, part: i * 2 + 1 });
    colliders.push(new Capsule(x, y0, z, x, hub, z, 2.1, 1.3, i * 2), boxShape(x, hub, z + 0.5, 3, 3.2, 8, { part: i * 2 }), rotor);
    if (y0 < 1) colliders.push(boxShape(x, -2, z, 8, 9.4, 8, { part: i * 2 }));
    list.push({ x, z, y0, hub, rotor, phase: rotor.angle, mesh: null });
    lamps.push({ x, y: hub + 2.6, z: z - 2, size: 11, color: 0xff3018, blink: 1.5 });
    const lane = side > 0 ? (l + x - 2) / 2 : (r + x + 2) / 2;
    route.push({ x: lane, y: 5 + needH * 0.35, z });
    side = -side;
  }
  return {
    kind: 'turbine',
    z0: -(count - 1) * step - 5,
    z1: 7,
    parts: count * 2,
    colliders,
    lamps,
    openings: list.map((t, i) => ({ z: t.z + 4.4, z0: t.z, part: i * 2 + 1, kind: 'turbine', inside: (x, y) => Math.hypot(x - t.x, y - t.hub) < BLADE })),
    route,
    risky: list.map((t) => ({ x: t.x + rng.sign() * 13, y: Math.max(8, t.hub - 14), z: t.z + 4.4 })).slice(0, 1),
    animate(time) {
      for (const t of list) {
        t.rotor.angle = (t.phase + time * t.rotor.speed) % (Math.PI * 2);
        if (t.mesh) t.mesh.rotation.z = t.rotor.angle;
      }
    },
    *build(kit, pal) {
      const p = kit.mesh.paint;
      for (const t of list) {
        const rings = [];
        for (let k = 0; k <= 6; k++) rings.push({ x: t.x, y: lerp(Math.max(t.y0, 2), t.hub, k / 6), z: t.z, r: lerp(2.3, 1.4, k / 6) });
        p.tint(WHITE);
        p.tube(rings, 18);
        for (let k = 0; k < 2; k++) {
          p.tint(RED);
          const y = 7 + k * 5;
          p.tube([{ x: t.x, y, z: t.z, r: 2.32 - k * 0.1 }, { x: t.x, y: y + 2.4, z: t.z, r: 2.28 - k * 0.1 }], 18);
        }
        // Nacelle: rounded box behind the rotor.
        p.tint(WHITE, 1.05);
        p.tube([[-4.6, 1.1], [-4.2, 1.7], [0, 1.95], [3, 1.8], [3.7, 1.4]].map(([z, r]) => ({ x: t.x, y: t.hub, z: t.z + z, r })), 14, { capStart: true, capEnd: true });
        p.tint(RED);
        p.box(t.x, t.hub, t.z - 2, 4, 0.5, 3);
        kit.mesh.glow.tint(WARN);
        kit.mesh.glow.box(t.x, t.hub + 2.4, t.z - 2, 0.6, 0.8, 0.6);
        if (t.y0 < 1) {
          kit.mesh.concrete.tint(PAINTS.yellow, 0.9);
          kit.mesh.concrete.cylinder(t.x, -9, 2.6, t.z, 4.2, 4, 16);
          kit.mesh.steel.tint(PAINTS.yellow);
          for (let a = 0; a < 10; a++) kit.mesh.steel.box(t.x + Math.cos(a * 0.628) * 3.7, 3.2, t.z + Math.sin(a * 0.628) * 3.7, 0.14, 1.3, 0.14);
          foamRing(kit.mesh.foam, t.x, t.z, 4.1, 4.1, 5, 2.4);
        }
        t.mesh = kit.part('rotor', buildRotor);
        t.mesh.position.set(t.x, t.hub, t.z + 4.4);
        kit.group.add(t.mesh);
        yield;
      }
    },
  };
}

/** Three airfoil blades and a nose cone, turning about z. */
function buildRotor(m) {
  m.tint(WHITE, 1.1);
  m.tube([[-0.9, 1.5], [0.2, 1.45], [1.2, 1], [1.9, 0.1]].map(([z, r]) => ({ x: 0, y: 0, z, r })), 14, { capStart: true });
  for (let b = 0; b < 3; b++) {
    const a = (b * Math.PI * 2) / 3;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const rows = 14;
    m.sheet(10, rows, (u, v, o) => {
      const r = 0.8 + v * (BLADE - 0.8);
      const t = u * Math.PI * 2;
      // Round at the root, widest at a fifth, tapering and untwisting to the tip.
      const chord = v < 0.2 ? lerp(0.75, 1.75, v / 0.2) : lerp(1.75, 0.42, (v - 0.2) / 0.8);
      const thick = lerp(0.7, 0.09, Math.pow(v, 0.55));
      const twist = lerp(0.55, 0.05, v);
      const px = Math.cos(t) * chord + (v > 0.05 ? chord * 0.25 : 0);
      const pz = Math.sin(t) * thick;
      const x = px * Math.cos(twist) - pz * Math.sin(twist);
      const z = px * Math.sin(twist) + pz * Math.cos(twist);
      o.x = c * x - s * r;
      o.y = s * x + c * r;
      o.z = z;
      const red = (v > 0.72 && v < 0.82) || v > 0.92;
      m.tint(red ? RED : WHITE, red ? 1.2 : 1.1);
    }, { flip: true, scale: 6 });
  }
}

// -------------------------------------------------------------------- balloons

const SCHEMES = [
  [0xd8352a, 0xf6e7c8], [0xf0a422, 0x9b2a1f], [0x2a6fb0, 0xf4efe0], [0x3f9a6b, 0xf3c546], [0x7b3f98, 0xf2a65a], [0xe8638c, 0xfdf0d8],
];

export function balloons(site, rng, { needW, needH, level }) {
  const count = rng.int(4, 6) + Math.round(level * 2);
  const step = 50;
  const colliders = [];
  const list = [];
  const route = [];
  let side = rng.sign();
  for (let i = 0; i < count; i++) {
    const z = -i * step;
    const [l, r] = site.water(z);
    const size = rng.range(0.85, 1.15);
    const R = 13 * size;
    const width = r - l;
    const low = i % 2 === 0;
    let x;
    let y; // centre of the envelope
    if (low) {
      // Low ones block one side of the river and leave the other one free.
      const slack = width - needW - R * 2 - 6;
      const inset = R + (slack < 0 ? slack : rng() * slack * 0.7);
      x = side > 0 ? r - inset : l + inset;
      y = rng.range(30, 38);
      side = -side;
    } else {
      x = lerp(l + 6, r - 6, rng());
      y = 5 + needH + 17 + R + rng.range(0, 24);
    }
    const envelope = new Mover(new Ellipsoid(0, 0, z, R * 0.97, R * 1.08, R * 0.97, i), 5);
    const basket = new Mover(boxShape(0, -R * 1.62, z, 2.6, 2.4, 2.6, { part: i }), 5);
    colliders.push(envelope, basket);
    list.push({ x, y, z, R, size, envelope, basket, phase: rng() * 6, rate: rng.range(0.35, 0.6), scheme: rng.int(0, SCHEMES.length - 1), mesh: null, lamp: { x, y: y - R * 1.35, z, size: 7, color: 0xffa040, blink: 0 } });
    route.push({ x: low ? (x > (l + r) / 2 ? (l + x - R) / 2 : (r + x + R) / 2) : x * 0.5, y: low ? 14 : 8, z });
  }
  return {
    kind: 'balloon',
    z0: -(count - 1) * step - 12,
    z1: 12,
    parts: count,
    colliders,
    lamps: list.map((b) => b.lamp),
    openings: [],
    route,
    risky: null,
    animate(time) {
      for (const b of list) {
        const a = time * b.rate + b.phase;
        const x = b.x + Math.sin(a * 0.7) * 1.4;
        const y = b.y + Math.sin(a) * 2.2;
        b.envelope.moveTo(x, y, 0, Math.cos(a) * 2.2 * b.rate);
        b.basket.moveTo(x, y, 0, Math.cos(a) * 2.2 * b.rate);
        b.lamp.x = x;
        b.lamp.y = y - b.R * 1.35;
        b.lamp.size = 5 + 4 * Math.max(0, Math.sin(time * 1.3 + b.phase * 3)); // burner
        if (b.mesh) {
          b.mesh.position.set(x, y, b.z);
          b.mesh.rotation.y = b.phase + time * 0.05;
        }
      }
    },
    *build(kit) {
      for (const b of list) {
        b.mesh = kit.part(`balloon-${b.scheme}`, (m, glow) => buildBalloon(m, glow, SCHEMES[b.scheme], b.scheme));
        b.mesh.scale.setScalar(b.size);
        kit.group.add(b.mesh);
        yield;
      }
    },
  };
}

function buildBalloon(m, glow, [one, two], pattern) {
  const R = 13;
  const A = new Color(one);
  const B = new Color(two);
  const gores = 24;
  const rows = 22;
  // Envelope: round on top, drawn in to the mouth. Each gore bulges a little.
  m.sheet(gores * 3, rows, (u, v, o) => {
    const t = v * Math.PI * 0.86;
    const g = u * gores;
    const bulge = 1 + 0.035 * Math.abs(Math.sin(g * Math.PI));
    const r = Math.sin(t) * R * (v > 0.62 ? 1 - (v - 0.62) * 0.35 : 1) * bulge;
    const a = u * Math.PI * 2;
    o.x = Math.cos(a) * r;
    o.y = Math.cos(t) * R * 1.12 - (v > 0.62 ? (v - 0.62) * 5 : 0);
    o.z = Math.sin(a) * r;
    const k = Math.floor(g) % gores;
    const row = Math.floor(v * rows);
    let on;
    if (pattern % 3 === 0) on = k % 4 < 2;
    else if (pattern % 3 === 1) on = (Math.floor(k / 2) + Math.floor(row / 3)) % 2 === 0;
    else on = (row > 7 && row < 11) || row < 3 || (row > 13 && k % 4 < 2);
    m.tint(on ? A : B);
    o.s = lerp(1.05, 0.7, v);
  });
  m.tint(DARK, 3);
  const mouth = Math.cos(Math.PI * 0.86) * R * 1.12 - 1.9;
  for (const [x, z] of [[1.1, 1.1], [-1.1, 1.1], [1.1, -1.1], [-1.1, -1.1]]) m.beam(x * 1.7, mouth + 0.6, z * 1.7, x, -R * 1.62 + 1, z, 0.1);
  const wicker = new Color(0.36, 0.19, 0.08);
  m.tint(wicker);
  m.box(0, -R * 1.62, 0, 2.6, 2.2, 2.6, { taper: 1.12 });
  m.tint(wicker, 1.6);
  m.box(0, -R * 1.62 + 1.15, 0, 3.1, 0.3, 3.1);
  for (const y of [-0.6, 0, 0.6]) m.box(0, -R * 1.62 + y, 0, 2.95, 0.12, 2.95);
  m.tint(DARK, 2);
  m.box(0, mouth - 1.4, 0, 0.8, 0.5, 0.8);
  // Two people out for a quiet morning.
  m.tint(PAINTS.blue);
  m.box(-0.5, -R * 1.62 + 1.6, 0.4, 0.6, 1, 0.5);
  m.tint(PAINTS.red);
  m.box(0.6, -R * 1.62 + 1.6, -0.3, 0.6, 1, 0.5);
  m.tint(new Color(0.6, 0.36, 0.24));
  m.box(-0.5, -R * 1.62 + 2.35, 0.4, 0.4, 0.45, 0.4);
  m.box(0.6, -R * 1.62 + 2.35, -0.3, 0.4, 0.45, 0.4);
  glow.tint(WARM);
  glow.tube([{ x: 0, y: mouth - 1, z: 0, r: 0.35 }, { x: 0, y: mouth + 1.6, z: 0, r: 0.05 }], 6);
}

// ------------------------------------------------------------------------ ship

export function ship(site, rng, { needW }) {
  const L = 128;
  const beam = 19;
  let l = -Infinity;
  let r = Infinity;
  for (let z = 8; z >= -L - 8; z -= 17) {
    const [a, b] = site.water(z);
    l = Math.max(l, a);
    r = Math.min(r, b);
  }
  if (r - l < beam + needW + 14) return null;
  const side = rng.sign();
  const x = side > 0 ? r - beam / 2 - 5 : l + beam / 2 + 5;
  const deck = 9;
  const colliders = [];
  const bays = [];
  const stern = -L;
  // Bow to stern along -z: the ship sails towards the player.
  colliders.push(boxShape(x, 1, (stern - 22) / 2, beam, deck * 2 - 2, L - 22));
  colliders.push(new Capsule(x, 1, -26, x, 3, -4, beam / 2 - 1, 2), new Capsule(x, 8, -24, x, 9.5, -1, 5, 1.4));
  for (let i = 0; i < 6; i++) {
    const z = -30 - i * 12.6;
    const h = rng.int(2, 4);
    const stacks = [0, 1, 2].map(() => clamp(h - (rng.chance(0.3) ? 1 : 0), 1, 4));
    bays.push({ z, stacks });
    stacks.forEach((n, k) => colliders.push(boxShape(x + (k - 1) * 5.3, deck + (n * 5.4) / 2, z, 5.2, n * 5.4, 12)));
  }
  const houseZ = stern + 14;
  const roof = deck + 28;
  colliders.push(boxShape(x, (deck + roof) / 2, houseZ, beam - 3, roof - deck, 9), boxShape(x, roof - 3, houseZ + 1, beam + 4, 4, 6), new Capsule(x, roof, houseZ, x, roof + 10, houseZ, 0.6));
  const lamps = [
    { x, y: roof + 10, z: houseZ, size: 10, color: 0xff3018, blink: 1.5 },
    { x: x - beam / 2 - 1.8, y: roof - 2, z: houseZ + 4, size: 7, color: 0x30ff70, blink: 0 },
    { x: x + beam / 2 + 1.8, y: roof - 2, z: houseZ + 4, size: 7, color: 0xff3018, blink: 0 },
    { x, y: deck + 8, z: -9, size: 8, color: 0xfff0d0, blink: 0 },
  ];
  const lane = side > 0 ? (l + x - beam / 2) / 2 : (r + x + beam / 2) / 2;
  const hull = rng.pick(['blue', 'green', 'red']);
  return {
    kind: 'ship',
    z0: stern - 2,
    z1: 2,
    colliders,
    lamps,
    openings: [],
    route: [0, -45, -90, -128].map((z) => ({ x: lane, y: 9, z })),
    risky: [0, -45, -90].map((z) => ({ x: x - side * (beam / 2 + 7.5), y: 12, z })),
    *build(kit) {
      const p = kit.mesh.paint;
      const color = PAINTS[hull];
      // Hull: sections from the raked bow to the square stern.
      const half = (t) => (beam / 2) * Math.pow(clamp(t / 0.2, 0, 1), 0.55);
      for (const s of [1, -1]) {
        p.sheet(28, 7, (u, v, o) => {
          const y = lerp(-6, deck + (u < 0.18 ? (0.18 - u) * 14 : 0), v);
          const rake = (1 - v) * (u < 0.2 ? (0.2 - u) * 28 : 0);
          const flare = lerp(0.78, 1, v);
          o.x = x + s * half(u) * (u < 0.3 ? lerp(flare, 1, u / 0.3) : 1);
          o.y = y;
          o.z = -1 - rake - u * (L - 1);
          p.tint(y < 2.2 ? PAINTS.red : y < 3 ? WHITE : color, y < 2.2 ? 0.8 : 1);
        }, { flip: s < 0 });
      }
      p.tint(color, 0.9);
      p.quad(x - beam / 2, -6, stern, x - beam / 2, deck, stern, x + beam / 2, deck, stern, x + beam / 2, -6, stern);
      p.tint(PAINTS.rust, 0.9);
      p.sheet(2, 12, (u, v, o) => {
        o.x = x + (u * 2 - 1) * half(v) * 0.99;
        o.y = deck - 0.6 + (v < 0.18 ? (0.18 - v) * 14 : 0);
        o.z = -1.5 - v * (L - 1.6);
      });
      yield;
      const colors = Object.values(PAINTS);
      for (const b of bays) {
        b.stacks.forEach((n, k) => {
          for (let j = 0; j < n; j++) container(p, x + (k - 1) * 5.3, deck + 2.7 + j * 5.4, b.z, colors[Math.floor(kit.rng() * colors.length)], 'z');
        });
        yield;
      }
      // Deck house, bridge wings, funnel, mast.
      p.tint(WHITE);
      p.box(x, (deck + roof) / 2, houseZ, beam - 3, roof - deck, 9);
      p.box(x, roof - 3, houseZ + 1, beam + 4, 0.6, 6);
      p.box(x, roof - 0.8, houseZ + 1, beam - 1, 0.6, 9);
      p.tint(WHITE, 0.85);
      for (let y = deck + 4; y < roof - 4; y += 4) p.box(x, y, houseZ, beam - 2, 0.4, 10);
      kit.mesh.glow.tint(WARM, 0.35);
      for (let y = deck + 2; y < roof - 6; y += 4) for (let i = -3; i <= 3; i++) kit.mesh.glow.box(x + i * 2.1, y, houseZ, 1, 1.1, 9.1);
      kit.mesh.glow.tint(new Color(0.25, 0.5, 0.6), 1.2);
      kit.mesh.glow.box(x, roof - 1.9, houseZ + 1, beam - 1.6, 1.5, 6.5);
      p.tint(color);
      p.box(x, roof - 2, houseZ - 7, 5, 10, 4, { taper: 0.85 });
      p.tint(PAINTS.yellow);
      p.box(x, roof, houseZ - 7, 5, 1.6, 4.1);
      const st = kit.mesh.steel;
      st.tint(WHITE, 0.8);
      st.cylinder(x, roof, roof + 10, houseZ, 0.4, 0.15, 8);
      st.box(x, roof + 6, houseZ, 6, 0.25, 0.25);
      st.box(x, roof + 8, houseZ + 0.4, 3.4, 0.5, 0.3);
      st.cylinder(x, deck + 1, deck + 8, -9, 0.3, 0.15, 8);
      kit.mesh.glow.tint(WARN);
      kit.mesh.glow.box(x, roof + 10, houseZ, 0.6, 0.6, 0.6);
      st.tint(WHITE, 0.6);
      for (const s of [-1, 1]) {
        for (let z = -28; z > stern + 2; z -= 5) st.box(x + s * (beam / 2 - 0.2), deck + 0.7, z, 0.12, 1.4, 0.12);
        st.box(x + s * (beam / 2 - 0.2), deck + 1.4, (stern - 26) / 2, 0.16, 0.16, L - 30);
      }
      foamRing(kit.mesh.foam, x, -L / 2, beam / 2, L / 2, 5, 1.8);
      foamRing(kit.mesh.foam, x, -8, 5, 9, 8, 1.6);
    },
  };
}
