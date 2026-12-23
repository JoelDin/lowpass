import { describe, expect, it } from 'vitest';
import { Group, Scene, Vector3 } from 'three';
import { Canyon } from '../src/world/canyon.js';
import { makeRng } from '../src/core/rng.js';
import { MODES } from '../src/core/modes.js';
import { Flight, tuning } from '../src/core/Flight.js';
import { Autopilot } from '../src/core/Autopilot.js';
import { Box, Capsule, Ellipsoid, Opening, Rotor, Sphere, Wall } from '../src/obstacles/colliders.js';
import { Obstacles } from '../src/obstacles/Obstacles.js';
import { ROCK_HIT } from '../src/obstacles/Rocks.js';
import { Site } from '../src/obstacles/site.js';
import { nominalSpeed, neededHeight, neededWidth, visible } from '../src/obstacles/spawner.js';
import { TYPES } from '../src/obstacles/structures/index.js';

const SEEDS = [7, 42, 1234];

function create(seed = 7, options = {}) {
  const o = new Obstacles({ scene: new Scene(), canyon: new Canyon(seed), quality: 'low' });
  o.configure({ pickups: 0, ...options });
  return o;
}

/** Structures of one type at several places, as the spawner would make them. */
function* samples(type, level, wanted = 5) {
  const { design } = TYPES[type];
  let found = 0;
  for (const seed of SEEDS) {
    const canyon = new Canyon(seed);
    const rng = makeRng(seed);
    for (let d = 2000, n = 0; d < 90000 && n < wanted; d += 390) {
      const site = new Site(canyon, d);
      const blueprint = design(site, makeRng(Math.floor(rng() * 1e9)), { level, easy: false, needW: neededWidth(level), needH: neededHeight(level) });
      if (!blueprint) continue;
      n++;
      found++;
      yield { site, blueprint, seed, d };
    }
  }
  expect(found, `${type} never fits`).toBeGreaterThan(6);
}

const clear = (blueprint, x, y, z, t = 0) => blueprint.colliders.reduce((m, c) => Math.min(m, c.dist(x, y, z, t)), Infinity);

/** Is a w x h window centred at x, y free of structure and ground at local z? */
function windowFree(site, blueprint, x, y, w, h, z) {
  for (let i = 0; i <= 6; i++) {
    for (let j = 0; j <= 5; j++) {
      const px = x + (i / 6 - 0.5) * w;
      const py = y + (j / 5 - 0.5) * h;
      if (clear(blueprint, px, py, z) <= 0 || site.ground(px, z) > py) return false;
    }
  }
  return true;
}

describe('colliders', () => {
  it('measure distances', () => {
    expect(new Sphere(0, 0, 0, 2).dist(5, 0, 0)).toBeCloseTo(3);
    expect(new Capsule(0, 0, 0, 0, 10, 0, 1).dist(4, 5, 0)).toBeCloseTo(3);
    expect(new Capsule(0, 0, 0, 0, 10, 0, 1, 2).dist(0, 14, 0)).toBeCloseTo(2);
    expect(new Box(0, 0, 0, 1, 2, 3).dist(4, 6, 0)).toBeCloseTo(5);
    expect(new Box(0, 0, 0, 1, 2, 3).dist(0, 0, 0)).toBeLessThan(0);
    expect(new Ellipsoid(0, 0, 0, 5, 6, 5).dist(8, 0, 0)).toBeCloseTo(3, 0);
  });

  it('turn boxes the same way as the meshes', () => {
    const roll = 0.6;
    const box = new Box(0, 0, 0, 10, 1, 1, { roll });
    expect(box.dist(Math.cos(roll) * 9, Math.sin(roll) * 9, 0)).toBeLessThan(0);
    expect(box.dist(Math.cos(roll) * 9, -Math.sin(roll) * 9, 0)).toBeGreaterThan(5);
  });

  it('cut arches out of walls', () => {
    const o = new Opening({ x: 0, half: 15, crown: 30 });
    const wall = new Wall(-60, 60, 0, 40, 0, 5, [o]);
    expect(wall.dist(0, 10, 0)).toBeCloseTo(15);
    expect(wall.dist(0, 25, 0)).toBeCloseTo(5);
    expect(wall.dist(20, 10, 0)).toBeLessThan(0);
    expect(wall.dist(14, 28, 0)).toBeLessThan(0);
    expect(wall.dist(30, 10, 9)).toBeCloseTo(4);
  });

  it('predict where the blades will be', () => {
    const r = new Rotor(0, 0, 0, 20, { speed: 1 });
    expect(r.dist(0, 15, 0)).toBeLessThan(0);
    expect(r.dist(0, 15, 0, Math.PI / 3)).toBeGreaterThan(5);
  });
});

describe('structures', () => {
  for (const type of Object.keys(TYPES)) {
    it(`${type} always leaves a way through`, () => {
      for (const level of [0.2, 0.95]) {
        const w = level < 0.5 ? 24 : 17;
        const h = level < 0.5 ? 18 : 13;
        for (const { site, blueprint, seed, d } of samples(type, level)) {
          blueprint.animate?.(12.3);
          let offset = null;
          for (let z = blueprint.z1; z >= blueprint.z0; z -= 4) {
            // The window may drift sideways along a long obstacle, but only slowly.
            let next = null;
            const c = site.center(z);
            const from = offset ?? 0;
            search: for (let r = 0; r <= (offset === null ? 90 : 3); r += 1.5) {
              for (const s of r ? [1, -1] : [1]) {
                for (let y = h / 2 + 2; y < 100; y += 4) {
                  if (windowFree(site, blueprint, c + from + s * r, y, w, h, z)) {
                    next = from + s * r;
                    break search;
                  }
                }
              }
            }
            expect(next, `${type} closed at seed ${seed}, d ${d}, z ${z}, level ${level}`).not.toBeNull();
            offset = next;
          }
          // The suggested line is free, not just some line.
          for (const p of blueprint.route) expect(clear(blueprint, p.x, p.y, p.z), `${type} route ${seed} ${d}`).toBeGreaterThan(5);
        }
      }
    });
  }

  it('bridges can be passed underneath', () => {
    for (const type of ['road', 'viaduct', 'suspension', 'railway', 'arch', 'dam']) {
      for (const { site, blueprint } of samples(type, 0.95)) {
        const p = blueprint.route[0];
        for (let z = blueprint.z1; z >= blueprint.z0; z -= 2) {
          expect(windowFree(site, blueprint, p.x, 3.5 + 6.5, 17, 13, z), type).toBe(true);
        }
        expect(blueprint.openings[0].inside(p.x, p.y, 0)).toBe(true);
      }
    }
  });

  it('builds meshes without broken numbers, and shares models', () => {
    const o = create(7, { structures: 0, rocks: 0 });
    for (const type of Object.keys(TYPES)) {
      const { value } = samples(type, 0.5).next();
      const group = new Group();
      for (const _ of o.kit.construct(value.blueprint, group, makeRng(1), o.palette(0)));
      let triangles = 0;
      group.traverse((m) => {
        if (!m.geometry) return;
        for (const name of ['position', 'normal', 'color', 'uv']) {
          expect(m.geometry.attributes[name].array.every(Number.isFinite), `${type} ${name}`).toBe(true);
        }
        triangles += m.geometry.index.count / 3;
      });
      expect(triangles, type).toBeGreaterThan(500);
      expect(triangles, type).toBeLessThan(90000);
    }
  });
});

/** Flies the middle line (or a given one) and feeds the obstacles like the game does. */
function fly(o, { from = 0, to, speed = 120, dt = 1 / 60, line = () => [0, 20], onFrame }) {
  const position = new Vector3();
  const velocity = new Vector3(0, 0, -speed);
  const points = [new Vector3(), new Vector3(), new Vector3()];
  let time = 0;
  for (let d = from; d < to; d += speed * dt) {
    time += dt;
    const [u, y] = line(d);
    position.set(o.canyon.centerX(d) + u, y, -d);
    o.update(dt, { position, velocity, d, time, difficulty: 0 });
    points[0].copy(position);
    points[1].copy(position).x -= 5;
    points[2].copy(position).x += 5;
    onFrame?.(o, { d, time, position, points });
    o.events.length = 0;
  }
}

describe('spawner', () => {
  const plan = (seed, options) => {
    const o = create(seed, options);
    o.spawner.advance(40000);
    return o;
  };

  it('is the same for the same seed, whatever the player does', () => {
    const list = (o) => o.structures.map((s) => [s.type, s.site.d.toFixed(3), s.seed]);
    const a = plan(99);
    const b = plan(99);
    expect(list(a)).toEqual(list(b));
    expect(a.waitingRocks.map((r) => r.seed)).toEqual(b.waitingRocks.map((r) => r.seed));
    expect(list(plan(100))).not.toEqual(list(a));
    b.reset(b.canyon);
    b.spawner.advance(40000);
    expect(list(b)).toEqual(list(a));
  });

  it('starts empty, then with an easy bridge, and never repeats a type in a row', () => {
    for (const seed of SEEDS) {
      const o = plan(seed);
      expect(o.structures[0].type).toBe('road');
      expect(o.structures[0].dNear).toBeGreaterThan(590);
      for (const r of o.waitingRocks) expect(r.d).toBeGreaterThan(600);
      for (let i = 1; i < o.structures.length; i++) {
        expect(o.structures[i].type).not.toBe(o.structures[i - 1].type);
        expect(o.structures[i].dNear - o.structures[i - 1].dFar).toBeGreaterThan(1.5 * nominalSpeed(o.structures[i].dNear));
      }
      expect(new Set(o.structures.map((s) => s.type)).size).toBeGreaterThanOrEqual(10);
    }
  });

  it('gives time to see each structure and to reach its way in', () => {
    for (const seed of SEEDS) {
      const o = plan(seed);
      const at = (s, p) => {
        const d = -s.site.worldZ(p.x, p.z);
        return { d, u: s.site.worldX(p.x, p.z) - o.canyon.centerX(d), y: p.y };
      };
      for (let i = 1; i < o.structures.length; i++) {
        const [a, b] = [o.structures[i - 1], o.structures[i]];
        expect(visible(o.canyon, b.site.d)).toBe(true);
        const from = at(a, a.blueprint.route.at(-1));
        const to = at(b, b.blueprint.route[0]);
        const seconds = (to.d - from.d) / nominalSpeed(to.d);
        // Rocks in between may move the line, hence a bit more than the spawner asks for.
        expect(Math.abs(to.u - from.u) / seconds).toBeLessThan(48);
        expect(Math.abs(to.y - from.y) / seconds).toBeLessThan(38);
      }
    }
  });

  it('respects the densities of every mode', () => {
    for (const mode of MODES) {
      const o = plan(5, mode.obstacles);
      if (!mode.obstacles.rocks) expect(o.waitingRocks.length).toBe(0);
      else expect(o.waitingRocks.length).toBeGreaterThan(10);
      expect(o.structures.length).toBeGreaterThanOrEqual(5);
      expect(o.waitingItems.some((w) => w.gate)).toBe(!!mode.obstacles.gates);
    }
    const none = plan(5, { rocks: 0, structures: 0, gates: 0, pickups: 0 });
    expect(none.structures.length + none.waitingRocks.length + none.waitingItems.length).toBe(0);
  });

  it('rocks leave a lane open in every row', () => {
    const o = plan(11, { rocks: 3, structures: 0.2 });
    const rows = Map.groupBy(o.waitingRocks, (r) => r.d);
    for (const [d, rocks] of rows) {
      const { site } = rocks[0];
      const [l, r] = site.water(0);
      const need = 17;
      let open = false;
      for (let x = l + need / 2; x <= r - need / 2; x += 1) {
        if (rocks.every((k) => Math.abs(k.x - x) > k.radius + need / 2)) open = true;
      }
      expect(open, `row at ${d}`).toBe(true);
    }
  });
});

describe('collisions', () => {
  it('cannot be tunnelled through at 220 m/s and 30 fps', () => {
    const o = create(7, { rocks: 0 });
    o.spawner.advance(5000);
    const deck = o.structures[0]; // the road bridge
    const y = deck.colliders[0].cy;
    let hits = 0;
    for (let phase = 0; phase < 7; phase++) {
      let hit = null;
      const start = deck.dNear - 60 + phase;
      o.previousCount = 0;
      for (let d = start; d < deck.dFar + 40 && !hit; d += 220 / 30) {
        hit = o.collide([new Vector3(o.canyon.centerX(d), y, -d)], 0.8).hit;
      }
      if (!hit) continue;
      hits++;
      expect(hit.type).toBe('road');
      expect(hit.normal.z).toBeGreaterThan(0.7);
      expect(-hit.point.z).toBeGreaterThan(deck.dNear - 1);
      expect(-hit.point.z).toBeLessThan(deck.dNear + 6);
    }
    expect(hits).toBe(7);
  });

  it('reports each near thing once, with its true distance', () => {
    const o = create(7, { rocks: 0 });
    o.spawner.advance(5000);
    const s = o.structures[0];
    const { cy, hy } = s.colliders[0];
    const under = cy - hy - 6;
    const { hit, near } = o.collide([new Vector3(s.site.worldX(s.blueprint.route[0].x, 0), under, s.site.worldZ(s.blueprint.route[0].x, 0))], 1);
    expect(hit).toBeNull();
    expect(near.length).toBe(1);
    expect(near[0].dist).toBeCloseTo(5, 1);
    expect(o.probe(new Vector3(s.site.worldX(s.blueprint.route[0].x, 0), under, s.site.worldZ(s.blueprint.route[0].x, 0)))).toBeCloseTo(6, 1);
    expect(o.probe(new Vector3(0, 20, 5000))).toBe(Infinity);
  });

  it('fires pass, gates and pickups exactly once', () => {
    const o = create(7, { rocks: 0, gates: 1, pickups: 1 });
    const passes = [];
    const gates = [];
    let pickups = 0;
    const line = (d) => {
      const s = o.structures.find((q) => q.dFar > d - 5);
      const p = s?.blueprint.route[0];
      return p ? [s.site.worldX(p.x, p.z) - o.canyon.centerX(d), p.y] : [0, 20];
    };
    fly(o, {
      to: 20000,
      line,
      onFrame: (q, { points }) => {
        q.collide(points, 1);
        for (const e of q.events) {
          if (e.type === 'pass') passes.push(e);
          if (e.type === 'gate' || e.type === 'gateMissed') gates.push(e.index);
          if (e.type === 'pickup') pickups++;
        }
      },
    });
    expect(passes.length).toBeGreaterThan(8);
    expect(new Set(passes.map((p) => `${p.id}/${p.kind}`)).size).toBeGreaterThan(8);
    for (const p of passes) expect(p.clearance).toBeGreaterThanOrEqual(0);
    expect(gates).toEqual(gates.map((_, i) => i));
    expect(gates.length).toBeGreaterThan(30);
    expect(pickups).toBeGreaterThan(5);
  });

  it('rocks land just before the jet arrives, at any speed', () => {
    for (const speed of [85, 150, 220]) {
      const o = create(3, { rocks: 2, structures: 0 });
      const landed = [];
      let warned = 0;
      fly(o, {
        to: 9000,
        speed,
        line: () => [0, 60],
        onFrame: (q, { d }) => {
          for (const e of q.events) {
            if (e.type === 'rockWarning') {
              warned++;
              const rock = q.rocks.list.find((r) => r.state === 2 && Math.hypot(r.x - e.position.x, r.z - e.position.z) < 1);
              if (rock.d > 1300) expect((rock.d - d) / speed).toBeGreaterThan(3.5);
            }
            if (e.type === 'rockfall' && e.position.y === 0 && e.position.z < -1300) landed.push((-e.position.z - d) / speed);
          }
        },
      });
      expect(warned).toBeGreaterThan(10);
      expect(landed.length).toBeGreaterThan(10);
      for (const t of landed) {
        expect(t).toBeGreaterThan(-0.2);
        expect(t).toBeLessThan(1.9);
      }
    }
  });

  it('rocks are where probe says they will be', () => {
    const o = create(3, { rocks: 3, structures: 0 });
    let checked = 0;
    let pending = null;
    fly(o, {
      to: 6000,
      line: () => [0, 60],
      onFrame: (q, { time }) => {
        if (pending && time >= pending.time) {
          const { rock } = pending;
          expect(Math.hypot(rock.x - pending.at.x, rock.y - pending.at.y, rock.z - pending.at.z)).toBeLessThan(9);
          pending = null;
          checked++;
        }
        const rock = !pending && q.rocks.list.find((r) => r.state === 3 && r.time < r.fall - 0.7);
        if (!rock) return;
        const at = new Vector3();
        q.rocks.locate(rock, rock.time + 0.5 * rock.rate, at);
        expect(q.probe(at, 0.5)).toBeLessThan(-rock.radius * ROCK_HIT + 0.01);
        pending = { rock, at, time: time + 0.5 };
      },
    });
    expect(checked).toBeGreaterThan(5);
  });

  it('clearAround removes what is dangerous', () => {
    const o = create(7);
    o.spawner.advance(3000);
    const { d } = o.structures[2].site;
    o.clearAround(d, 200);
    for (const s of o.structures) expect(s.dFar < d - 200 || s.dNear > d + 200).toBe(true);
    for (const r of o.waitingRocks) expect(Math.abs(r.d - d)).toBeGreaterThanOrEqual(200);
  });
});

describe('long runs', () => {
  it('100 km without growing, and precise at the end', { timeout: 60000 }, () => {
    const o = create(21, { rocks: 2, gates: 1, pickups: 1 });
    o.kit.construct = function* () {}; // meshes are not needed here
    let most = 0;
    fly(o, {
      to: 100000,
      speed: 200,
      dt: 1 / 30,
      line: () => [0, 90],
      onFrame: (q) => {
        most = Math.max(most, q.structures.length + q.waitingRocks.length + q.waitingItems.length);
        // Instances are written relative to a moving origin.
        expect(Math.abs(q.originZ - q.last.z)).toBeLessThanOrEqual(600);
      },
    });
    expect(most).toBeLessThan(260);
    expect(o.structures.length).toBeGreaterThan(0);
    expect(o.group.children.length).toBeLessThan(20);
  });

  it('a bot finds a way through', { timeout: 120000 }, () => {
    let km = 0;
    const crashes = [];
    for (const seed of SEEDS) {
      const o = create(seed, { rocks: 1.5 });
      o.kit.construct = function* () {};
      const flight = new Flight();
      const bot = new Autopilot();
      flight.reset(o.canyon, tuning({ speed: 3, agility: 3, boost: 3, hull: 3 }));
      const points = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
      const dt = 1 / 60;
      let safe = 0;
      for (let time = 0; flight.d < 26000; time += dt) {
        flight.update(dt, bot.fly(dt, flight, o.canyon, o), { ceiling: 120 });
        const { position, velocity } = flight;
        o.update(dt, { position, velocity, d: flight.d, time, difficulty: Canyon.difficulty(flight.d) });
        o.events.length = 0;
        const c = Math.cos(flight.yaw);
        const s = Math.sin(flight.yaw);
        points[0].copy(position);
        points[1].copy(position).add(new Vector3(-4 * c, 0, -4 * s));
        points[2].copy(position).add(new Vector3(4 * c, 0, 4 * s));
        points[3].copy(position).addScaledVector(velocity, 0.03);
        const { hit } = o.collide(points, 0.7);
        if (hit && time > safe) {
          crashes.push(`${hit.type} seed ${seed} at ${flight.d.toFixed(0)}`);
          safe = time + 3;
        }
      }
      km += flight.d / 1000;
    }
    // The bot is no ace. It must get through nearly everything all the same.
    console.log(`bot: ${crashes.length} crashes in ${km.toFixed(0)} km`, crashes);
    expect(crashes.length).toBeLessThan(km / 4);
  });
});
