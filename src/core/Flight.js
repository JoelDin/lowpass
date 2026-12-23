// The way the jet handles. Arcade on purpose: the stick points the nose (far to the side,
// steeply up or down), the jet follows it, and letting go brings it back to level flight
// down the canyon. Dives gain speed and climbs spend it.
import { Vector3 } from 'three';
import { clamp, damp, lerp, smoothstep } from './rng.js';
import { Canyon } from '../world/canyon.js';

const ROLL_TIME = 0.55;
const ROLL_COOLDOWN = 0.9;
export const SKIM_HEIGHT = 1.9;
const RELEASE = 0.85; // the nose comes back a bit slower than it goes
const GRIP = 16; // how fast the path catches up with the nose, 1/s
const PULL_OUT = 4.2; // height over the water to the steepest sink rate allowed there, 1/s
const BEACH = 1.5; // the cushion also covers sand this high
const GRAVITY = 34;

/** Critically damped spring, exact for any time step. `s` is { x, v }. */
function spring(s, target, w, dt) {
  const e = Math.exp(-w * dt);
  const off = s.x - target;
  const c = s.v + w * off;
  s.x = target + (off + c * dt) * e;
  s.v = (s.v - w * c * dt) * e;
}

/** Turn 1..5 garage stats into physics. */
export function tuning(stats) {
  const k = (v) => (v - 1) / 4;
  return {
    cruise: lerp(80, 94, k(stats.speed)),
    topCruise: lerp(136, 160, k(stats.speed)),
    // Furthest the nose goes from the canyon's heading and from level, in radians.
    turn: lerp(0.86, 1.08, k(stats.agility)),
    climb: lerp(0.7, 0.86, k(stats.agility)),
    dive: lerp(0.86, 1.05, k(stats.agility)),
    response: lerp(7.6, 11.5, k(stats.agility)),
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
    this.turn = { x: 0, v: 0 }; // nose, from the canyon's heading
    this.tilt = { x: 0, v: 0 }; // nose, from level
    this.pathTurn = 0; // the same two angles for where the jet is really going
    this.pathTilt = 0;
    this.lowest = 0;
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
    this.turn.x = this.pathTurn *= 0.2;
    this.tilt.x = this.pathTilt = Math.max(this.pathTilt * 0.2, 0.08);
    this.turn.v = this.tilt.v = 0;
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
    this.speed -= Math.sin(this.pathTilt) * GRAVITY * dt;

    // --- barrel roll: a quick sideways dash
    this.rollCooldown = Math.max(0, this.rollCooldown - dt);
    this.rollT = Math.max(0, this.rollT - dt);
    const dash = this.rollT > 0 ? this.rollDir * 46 * Math.sin((this.rollT / ROLL_TIME) * Math.PI) : 0;

    // --- stick to nose: how far off the canyon's heading, and how far up or down
    let wantTurn = this.steerX * tune.turn;
    let wantPitch = this.steerY * (this.steerY < 0 ? tune.dive : tune.climb);

    // Soft walls far outside the canyon and above the ceiling.
    const u = p.x - canyon.centerX(d);
    const out = Math.abs(u) - canyon.halfWidth(d) - 170;
    if (out > 0) wantTurn = lerp(wantTurn, -Math.sign(u) * 0.7, Math.min(1, out / 50));
    if (ceiling !== undefined) wantPitch = Math.min(wantPitch, (ceiling - p.y) / 70);

    spring(this.turn, wantTurn, tune.response * (this.steerX ? 1 : RELEASE), dt);
    spring(this.tilt, wantPitch, tune.response * (this.steerY ? 1 : RELEASE), dt);

    // Air cushion over water: a dive pulls itself out into a skim instead of a crash.
    const ground = canyon.height(p.x, p.z);
    const overWater = ground < BEACH;
    if (overWater) this.holdAbove(-(p.y - Math.max(ground, 0) - SKIM_HEIGHT) * PULL_OUT);
    if (ceiling !== undefined) {
      const most = Math.asin(clamp(((ceiling - p.y) * 2.5) / this.speed, -0.5, 1));
      if (this.tilt.x > most) { this.tilt.x = most; this.tilt.v = Math.min(this.tilt.v, 0); }
    }

    // The jet goes where the nose points, a moment later: it carves instead of sliding.
    const grip = damp(GRIP, dt);
    this.pathTurn += (this.turn.x - this.pathTurn) * grip;
    this.pathTilt += (this.tilt.x - this.pathTilt) * grip;
    if (overWater) this.pathTilt = Math.max(this.pathTilt, this.lowest);

    // --- integrate, carried along by the bends of the canyon
    const flow = canyon.heading(d + this.speed * 0.12);
    const k = this.knock;
    const decay = Math.exp(-4 * dt);
    k.x *= decay;
    k.y *= decay;
    const level = this.speed * Math.cos(this.pathTilt);
    const ahead = level * Math.cos(this.pathTurn);
    this.lat = level * Math.sin(this.pathTurn);
    this.climb = this.speed * Math.sin(this.pathTilt);
    const side = this.lat + dash;
    const c = Math.cos(flow);
    const s = Math.sin(flow);
    this.velocity.set(s * ahead + c * side + k.x, this.climb + k.y, -c * ahead + s * side);
    p.addScaledVector(this.velocity, dt);
    if (overWater && p.y < SKIM_HEIGHT * 0.6) p.y = SKIM_HEIGHT * 0.6;

    // --- attitude, for the model and the camera
    this.yaw = flow + this.turn.x + Math.atan2(dash, this.speed) * 0.6;
    this.pitch = this.tilt.x + (this.boosting ? 0.02 : 0.035);
    // The bank leads the turn, which is what makes the controls feel immediate.
    const bend = (canyon.heading(d + 40) - canyon.heading(d - 10)) * 1.6;
    const bank = clamp(this.steerX * 1.05 + this.turn.v * 0.16 + bend, -1.45, 1.45);
    this.bank += (bank - this.bank) * damp(tune.response * 1.3, dt);
  }

  /** Keeps the sink rate above `climb` (m/s, negative), raising the nose with it. */
  holdAbove(climb) {
    this.lowest = Math.asin(clamp(climb / this.speed, -1, 0.3));
    if (this.tilt.x >= this.lowest) return;
    this.tilt.x = this.lowest;
    this.tilt.v = Math.max(this.tilt.v, 0);
  }

  /** Bank including the barrel roll, for the model. */
  get visualBank() {
    if (this.rollT <= 0) return this.bank;
    const t = 1 - this.rollT / ROLL_TIME;
    return this.bank + this.rollDir * Math.PI * 2 * smoothstep(0, 1, t);
  }
}
