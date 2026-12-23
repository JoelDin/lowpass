// Points, multiplier and boost rewards. Flying low and close is what pays.
import { clamp } from './rng.js';

export const CHAIN_TIME = 3.6;
export const MAX_MULTIPLIER = 12;

export class Score {
  constructor() {
    this.reset();
  }

  reset() {
    this.score = 0;
    this.multiplier = 1;
    this.chainLeft = 0;
    this.chainPoints = 0;
    this.bestChain = 0;
    this.bestMultiplier = 1;
    this.nearMisses = 0;
    this.bridges = 0;
    this.gates = 0;
    this.perfects = 0;
    this.coins = 0;
    this.topSpeed = 0;
    this.tracked = new Map(); // id -> closest distance so far
    this.passed = new Map(); // id -> time when its pass was paid
    this.time = 0;
  }

  /** Adds points, raises the multiplier and keeps the chain alive. */
  award(points, step = 0.5) {
    this.multiplier = clamp(this.multiplier + step, 1, MAX_MULTIPLIER);
    this.bestMultiplier = Math.max(this.bestMultiplier, this.multiplier);
    this.chainLeft = CHAIN_TIME;
    const won = Math.round((points * this.multiplier) / 5) * 5;
    this.score += won;
    this.chainPoints += won;
    this.bestChain = Math.max(this.bestChain, this.chainPoints);
    return won;
  }

  breakChain() {
    const lost = this.chainPoints;
    this.multiplier = 1;
    this.chainLeft = 0;
    this.chainPoints = 0;
    return lost;
  }

  /** Continuous points: distance, altitude, and hugging walls or water. */
  fly(dt, { speed, altitude, proximity }) {
    this.time += dt;
    this.topSpeed = Math.max(this.topSpeed, speed);
    const low = 1 + clamp(1 - altitude / 45, 0, 1) * 1.5;
    this.score += speed * dt * 0.12 * low * this.multiplier;
    if (proximity > 0.25) {
      const gain = proximity * dt * 42 * this.multiplier;
      this.score += gain;
      if (this.chainPoints > 0) {
        this.chainPoints += gain;
        this.bestChain = Math.max(this.bestChain, this.chainPoints);
      }
      // Skimming holds the chain in place instead of growing it for free.
      this.chainLeft = Math.min(CHAIN_TIME, this.chainLeft + dt * (0.4 + proximity * 0.9));
    }
    if (this.chainLeft > 0) {
      this.chainLeft -= dt;
      if (this.chainLeft <= 0) this.breakChain();
    }
    if (this.passed.size > 40) {
      for (const [id, t] of this.passed) if (this.time - t > 3) this.passed.delete(id);
    }
  }

  /**
   * Feed the surfaces close to the jet; calls `onNear(dist, type)` once per
   * obstacle, when it has gone by.
   */
  trackNear(near, onNear) {
    for (const n of near) {
      const t = this.tracked.get(n.id);
      if (!t) this.tracked.set(n.id, { dist: n.dist, type: n.type, seen: this.time });
      else {
        t.dist = Math.min(t.dist, n.dist);
        t.seen = this.time;
      }
    }
    for (const [id, t] of this.tracked) {
      if (this.time - t.seen < 0.05) continue;
      this.tracked.delete(id);
      if (!this.passed.has(id)) onNear(t.dist, t.type);
    }
  }

  markPassed(id) {
    this.passed.set(id, this.time);
  }

  /** Forget what is close right now, after a crash. */
  forgetNear() {
    for (const id of this.tracked.keys()) this.passed.set(id, this.time);
    this.tracked.clear();
  }
}

/** Points and label for a near miss at a given distance in metres. */
export function rateNear(dist) {
  if (dist < 2.2) return { key: 'insane', points: 300, step: 1, boost: 0.22 };
  if (dist < 5) return { key: 'veryClose', points: 160, step: 0.5, boost: 0.13 };
  if (dist < 9) return { key: 'close', points: 80, step: 0.25, boost: 0.07 };
  return null;
}
