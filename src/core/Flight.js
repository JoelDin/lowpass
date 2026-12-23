// The way the jet handles. Arcade on purpose: the stick chooses a direction, not a
// turn rate, so letting go always brings you back to flying straight down the canyon.
import { Vector3 } from 'three';
import { clamp, damp, lerp, smoothstep } from './rng.js';
import { Canyon } from '../world/canyon.js';

const ROLL_TIME = 0.55;
const ROLL_COOLDOWN = 0.9;
export const SKIM_HEIGHT = 1.9;

/** Turn 1..5 garage stats into physics. */
export function tuning(stats) {
  const k = (v) => (v - 1) / 4;
  return {
    cruise: lerp(80, 94, k(stats.speed)),
    topCruise: lerp(136, 160, k(stats.speed)),
    lateral: lerp(48, 68, k(stats.agility)),
    vertical: lerp(38, 52, k(stats.agility)),
    response: lerp(4.6, 7.6, k(stats.agility)),
    boostGain: lerp(1.32, 1.52, k(stats.boost)),
    boostDrain: lerp(0.34, 0.2, k(stats.boost)),
    hull: 2 + Math.round((stats.hull - 1) / 2),
  };
}

export class Flight {
  constructor() {
    this.position = new Vector3();
    this.velocity = new Vector3();
    this.knock = new Vector3();
    this.reset(null, tuning({ speed: 3, agility: 3, boost: 3, hull: 3 }));
  }

  reset(canyon, tune, d = 0) {
    this.canyon = canyon;
    this.tune = tune;
    this.speed = tune.cruise;
    this.lat = 0; // speed across the canyon, m/s
    this.climb = 0; // vertical speed, m/s
    this.yaw = canyon ? canyon.heading(d) : 0;
    this.pitch = 0;
    this.bank = 0;
    this.rollT = 0; // seconds left of a barrel roll
    this.rollDir = 1;
    this.rollCooldown = 0;
    this.boost = 0.6;
    this.boosting = false;
    this.slow = 0; // seconds of speed penalty after a hit
    this.surge = 0; // extra speed from perfect gates
    this.steerX = 0;
    this.steerY = 0;
    this.knock.set(0, 0, 0);
    this.position.set(canyon ? canyon.centerX(d) : 0, 24, -d);
    this.velocity.set(0, 0, -this.speed);
  }

  get d() {
    return -this.position.z;
  }

  /** True while a barrel roll shrugs off rocks and missiles. */
  get rolling() {
    return this.rollT > 0.12;
  }

  startRoll(dir) {
    if (this.rollT > 0 || this.rollCooldown > 0) return false;
    this.rollDir = dir || (this.steerX < 0 ? -1 : 1);
    this.rollT = ROLL_TIME;
    this.rollCooldown = ROLL_TIME + ROLL_COOLDOWN;
    return true;
  }

  bounce(normal, strength) {
    this.knock.x = normal.x * strength;
    this.knock.y = Math.max(normal.y, 0.15) * strength * 0.8;
    this.lat *= 0.2;
    this.climb = Math.max(this.climb * 0.2, 0);
    this.slow = 1.1;
  }

  /** @param input {x, y, boost} x right positive, y climb positive */
  update(dt, input, { ceiling, infiniteBoost = false } = {}) {
    const { tune, canyon, position: p } = this;
    const d = this.d;
    this.steerX = clamp(input.x, -1, 1);
    this.steerY = clamp(input.y, -1, 1);

    // --- speed
    const cruise = lerp(tune.cruise, tune.topCruise, Canyon.difficulty(d));
    const wants = input.boost && (this.boosting ? this.boost > 0 : this.boost > 0.08);
    this.boosting = wants && this.slow <= 0;
    if (this.boosting && !infiniteBoost) this.boost = Math.max(0, this.boost - tune.boostDrain * dt);
    this.slow = Math.max(0, this.slow - dt);
    this.surge = Math.max(0, this.surge - dt * 14);
    let target = cruise * (this.boosting ? tune.boostGain : 1) + this.surge;
    if (this.slow > 0) target *= 0.72;
    this.speed += (target - this.speed) * damp(this.boosting ? 2.6 : 1.5, dt);

    // --- barrel roll: a quick sideways dash
    this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    this.rollT = Math.max(0, this.rollT - dt);
    const dash = this.rollT > 0 ? this.rollDir * 46 * Math.sin((this.rollT / ROLL_TIME) * Math.PI) : 0;

    // --- stick to sideways and vertical speed
    const grip = Math.sqrt(this.speed / 85); // a bit more authority when faster
    let wantLat = this.steerX * tune.lateral * grip;
    let wantClimb = this.steerY * tune.vertical * grip * (this.steerY < 0 ? 1.12 : 1);

    // Soft walls far outside the canyon and above the ceiling.
    const u = p.x - canyon.centerX(d);
    const limit = canyon.halfWidth(d) + 190;
    if (Math.abs(u) > limit) wantLat -= Math.sign(u) * Math.min(90, (Math.abs(u) - limit) * 1.2);
    if (ceiling !== undefined) {
      const over = p.y - (ceiling - 30);
      if (over > 0) wantClimb = Math.min(wantClimb, (1 - over / 30) * tune.vertical);
    }
    const resp = damp(tune.response, dt);
    this.lat += (wantLat - this.lat) * resp;
    this.climb += (wantClimb - this.climb) * resp;

    // Air cushion over water: diving flattens out into a skim instead of a crash.
    const overWater = canyon.height(p.x, p.z) < 0;
    if (overWater) {
      const minClimb = -(p.y - SKIM_HEIGHT) * 5.5;
      if (this.climb < minClimb) this.climb = minClimb;
    }

    // --- integrate, carried along by the bends of the canyon
    const flow = canyon.heading(d + this.speed * 0.12);
    const k = this.knock;
    const decay = Math.exp(-4 * dt);
    k.x *= decay;
    k.y *= decay;
    const side = this.lat + dash;
    const c = Math.cos(flow);
    const s = Math.sin(flow);
    // Sideways motion takes a share of the forward speed, like a real turn.
    const ahead = Math.sqrt(Math.max(this.speed * this.speed - this.lat * this.lat * 0.5, 900));
    this.velocity.set(s * ahead + c * side + k.x, this.climb + k.y, -c * ahead + s * side);
    p.addScaledVector(this.velocity, dt);
    if (overWater && p.y < SKIM_HEIGHT * 0.6) p.y = SKIM_HEIGHT * 0.6;

    // --- attitude, for the model and the camera
    const v = this.velocity;
    this.yaw = Math.atan2(v.x - k.x, -v.z);
    const pitch = Math.atan2(v.y, ahead) * 0.9 + (this.boosting ? 0.02 : 0.035);
    this.pitch += (pitch - this.pitch) * damp(9, dt);
    // The bank leads the turn, which is what makes the controls feel immediate.
    const bend = (canyon.heading(d + 40) - canyon.heading(d - 10)) * 1.6;
    const bank = clamp(this.steerX * 1.12 + (this.lat / tune.lateral) * 0.12 + bend, -1.4, 1.4);
    this.bank += (bank - this.bank) * damp(tune.response * 1.35, dt);
  }

  /** Bank including the barrel roll, for the model. */
  get visualBank() {
    if (this.rollT <= 0) return this.bank;
    const t = 1 - this.rollT / ROLL_TIME;
    return this.bank + this.rollDir * Math.PI * 2 * smoothstep(0, 1, t);
  }
}
