// Flies the jet behind the menus, and plays the game in automated tests (?bot).
// It tries a fan of stick positions against the real terrain and obstacles, and
// takes the safest one.
import { Vector3 } from 'three';
import { clamp } from './rng.js';

const TRIES = [];
for (const x of [0, -0.15, 0.15, -0.4, 0.4, -1, 1]) for (const y of [0, 0.15, -0.15, 0.45, -0.45, 1, -1]) TRIES.push([x, y]);

export class Autopilot {
  constructor() {
    this.stick = { x: 0, y: 0, boost: false };
    this.points = Array.from({ length: 5 }, () => new Vector3());
    this.timer = 0;
    this.show = false; // fly for the camera: lower, faster, with boost
  }

  /** Gentle cruise for the menu: middle of the river, lazy swaying. */
  cruise(flight, canyon, time) {
    const u = flight.position.x - canyon.centerX(flight.d + 20);
    this.stick.x = clamp((Math.sin(time * 0.31) * 12 - u) * 0.016, -0.6, 0.6);
    this.stick.y = clamp((15 + Math.sin(time * 0.4) * 5 - flight.position.y) * 0.02, -0.6, 0.6);
    this.stick.boost = false;
    return this.stick;
  }

  fly(dt, flight, canyon, obstacles) {
    this.timer -= dt;
    if (this.timer > 0) return this.stick;
    this.timer = 0.06;
    let best = -Infinity;
    let risk = 0;
    const low = this.show ? 7 : 16;
    const { tune, position: p } = flight;
    const settle = 2 / tune.response + 0.06; // the nose turns, then the path follows
    const probe = obstacles.probe?.bind(obstacles);
    const gate = obstacles.nextGate?.();
    const gateT = gate ? clamp((p.z - gate.z) / flight.speed, 0, 3) : 0;
    for (const [sx, sy] of TRIES) {
      const turn = sx * tune.turn;
      const tilt = sy * (sy < 0 ? tune.dive : tune.climb);
      const across = flight.speed * Math.cos(tilt) * Math.sin(turn);
      const up = flight.speed * Math.sin(tilt);
      const along = flight.speed * Math.cos(tilt) * Math.cos(turn);
      let danger = 0;
      let endU = 0;
      let endY = 0;
      for (let i = 1; i <= 16; i++) {
        const t = i * 0.125;
        const weight = 6.8 - i * 0.32; // sooner matters more
        const lag = Math.max(0, t - settle);
        const drift = Math.min(t, settle);
        const d = flight.d + flight.speed * (t - lag) + along * lag;
        const u = p.x - canyon.centerX(flight.d) + clamp(across * lag + flight.lat * drift, -120, 120);
        const y = Math.max(2.5, p.y + up * lag + flight.climb * drift);
        const x = canyon.centerX(d) + u;
        const wall = Math.max(canyon.height(x, -d), canyon.height(x - 7, -d), canyon.height(x + 7, -d));
        if (wall > y - 5) danger += weight * 3;
        if (probe) {
          const gap = probe(this.points[0].set(x, y, -d), t);
          if (gap < 7) danger += weight * (gap < 4 ? 4 : 1.5);
        }
        endU = u;
        endY = y;
      }
      const comfort = -Math.abs(endU) * 0.02 - Math.abs(endY - low) * (this.show ? 0.35 : 0.05) - Math.abs(sx) * 0.3 - Math.abs(sy) * 0.3;
      let value = comfort - danger;
      if (gateT > 0.05) {
        // Race: where would this stick leave us when we reach the gate?
        const lag = Math.min(gateT, 0.7);
        const missX = gate.x - canyon.centerX(-gate.z) - (p.x - canyon.centerX(flight.d)) - across * lag;
        const missY = gate.y - p.y - up * lag;
        value -= Math.hypot(missX, missY) * 0.25;
      }
      if (value > best) {
        best = value;
        risk = danger;
        this.stick.x = sx;
        this.stick.y = sy;
      }
    }
    this.stick.boost = this.show && risk < 6 && flight.boost > (flight.boosting ? 0.15 : 0.7);
    return this.stick;
  }
}
