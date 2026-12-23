import { describe, it, expect } from 'vitest';
import { Flight, tuning, SKIM_HEIGHT } from '../src/core/Flight.js';
import { KeyAxis } from '../src/core/KeyAxis.js';
import { Canyon } from '../src/world/canyon.js';
import { Score, rateNear, CHAIN_TIME, MAX_MULTIPLIER } from '../src/core/Score.js';

const mid = { speed: 3, agility: 3, boost: 3, hull: 3 };
const run = (flight, seconds, input, opts) => {
  for (let t = 0; t < seconds; t += 1 / 60) flight.update(1 / 60, input, opts);
};
const fresh = (seed = 1, d = 0) => {
  const canyon = new Canyon(seed);
  const flight = new Flight();
  flight.reset(canyon, tuning(mid), d);
  return { canyon, flight };
};

describe('keys', () => {
  it('ease in, and keep the push when swapping sides', () => {
    const axis = new KeyAxis();
    expect(axis.read(1, 0)).toBe(0.5);
    expect(axis.read(1, 100)).toBeCloseTo(0.7);
    expect(axis.read(1, 300)).toBe(1);
    expect(axis.read(-1, 316)).toBe(-1);
    expect(axis.read(0, 332)).toBe(0);
    expect(axis.read(-1, 900)).toBe(-0.5);
  });
});

describe('flight', () => {
  it('follows the river with hands off the stick', () => {
    for (const seed of [1, 2, 3, 99]) {
      const { canyon, flight } = fresh(seed);
      run(flight, 60, { x: 0, y: 0, boost: false });
      expect(flight.d).toBeGreaterThan(4500);
      expect(Math.abs(flight.position.x - canyon.centerX(flight.d))).toBeLessThan(canyon.halfWidth(flight.d));
    }
  });

  it('skims the water instead of crashing into it', () => {
    const { flight } = fresh();
    run(flight, 6, { x: 0, y: -1, boost: true });
    expect(flight.position.y).toBeGreaterThan(SKIM_HEIGHT * 0.5);
    expect(flight.position.y).toBeLessThan(4);
  });

  it('turns the way you push, quickly', () => {
    const { canyon, flight } = fresh();
    run(flight, 0.5, { x: 1, y: 0, boost: false });
    expect(flight.position.x - canyon.centerX(flight.d)).toBeGreaterThan(12);
    expect(flight.bank).toBeGreaterThan(0.9);
  });

  it('points the nose well down, gains speed and pulls out over the water', () => {
    const { flight } = fresh();
    flight.position.y = 120;
    const before = flight.speed;
    run(flight, 0.8, { x: 0, y: -1, boost: false });
    expect(flight.pitch).toBeLessThan(-0.7);
    expect(flight.climb).toBeLessThan(-55);
    run(flight, 0.4, { x: 0, y: -1, boost: false });
    expect(flight.speed).toBeGreaterThan(before + 4);
    run(flight, 2.5, { x: 0, y: -1, boost: false });
    expect(flight.pitch).toBeGreaterThan(-0.1);
    expect(flight.position.y).toBeGreaterThan(SKIM_HEIGHT * 0.5);
  });

  it('swings the nose far to the side, both ways, and comes back when released', () => {
    const { canyon, flight } = fresh();
    run(flight, 0.8, { x: 1, y: 0, boost: false });
    expect(flight.yaw - canyon.heading(flight.d)).toBeGreaterThan(0.7);
    run(flight, 0.6, { x: -1, y: 0, boost: false });
    expect(flight.yaw - canyon.heading(flight.d)).toBeLessThan(-0.5);
    run(flight, 1.5, { x: 0, y: 0, boost: false });
    expect(Math.abs(flight.turn.x)).toBeLessThan(0.03);
  });

  it('respects the ceiling', () => {
    const { flight } = fresh();
    run(flight, 12, { x: 0, y: 1, boost: false }, { ceiling: 200 });
    expect(flight.position.y).toBeLessThan(203);
  });

  it('boost is faster and runs out', () => {
    const { flight } = fresh();
    run(flight, 1.5, { x: 0, y: 0, boost: true });
    expect(flight.speed).toBeGreaterThan(105);
    run(flight, 5, { x: 0, y: 0, boost: true });
    expect(flight.boost).toBeLessThan(0.1);
  });

  it('behaves the same at 30 and 144 fps', () => {
    const a = fresh().flight;
    const b = fresh().flight;
    for (let i = 0; i < 90; i++) a.update(1 / 30, { x: 0.7, y: 0.3 });
    for (let i = 0; i < 432; i++) b.update(1 / 144, { x: 0.7, y: 0.3 });
    expect(a.position.distanceTo(b.position)).toBeLessThan(6);
  });
});

describe('score', () => {
  it('builds and loses the multiplier', () => {
    const s = new Score();
    for (let i = 0; i < 40; i++) s.award(100, 1);
    expect(s.multiplier).toBe(MAX_MULTIPLIER);
    s.fly(CHAIN_TIME + 0.1, { speed: 0, altitude: 50, proximity: 0 });
    expect(s.multiplier).toBe(1);
    expect(s.bestChain).toBeGreaterThan(1000);
  });

  it('pays each near miss once, at its closest', () => {
    const s = new Score();
    const seen = [];
    const feed = (near) => {
      s.trackNear(near, (dist) => seen.push(dist));
      s.fly(1 / 60, { speed: 100, altitude: 50, proximity: 0 });
    };
    for (const dist of [12, 6, 2, 5, 11]) feed([{ id: 4, dist, type: 'rock' }]);
    for (let i = 0; i < 10; i++) feed([]);
    expect(seen).toEqual([2]);
  });

  it('rates closer as better', () => {
    expect(rateNear(1).points).toBeGreaterThan(rateNear(4).points);
    expect(rateNear(13)).toBe(null);
  });
});
