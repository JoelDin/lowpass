// Everything that glows, splashes, smokes or shakes. See docs/ARCHITECTURE.md for the contract.
import { Vector2, Vector3 } from 'three';
import { clamp, damp, smoothstep } from '../core/rng.js';
import { createLight, noiseTexture } from './common.js';
import { KIND, Particles, TILE } from './particles.js';
import { Flames } from './flame.js';
import { Ribbons } from './ribbons.js';
import { Wake } from './wake.js';
import { SpeedLines } from './speedlines.js';
import { Vapor } from './vapor.js';
import { Debris } from './debris.js';
import { Post } from './post.js';

const LEVEL = {
  low: { particles: 900, rate: 0.35, lines: 60 },
  medium: { particles: 2200, rate: 0.7, lines: 110 },
  high: { particles: 4200, rate: 1, lines: 170 },
};
const PICKUP = { energy: [0.25, 0.85, 1], repair: [0.35, 1, 0.45], coin: [1, 0.78, 0.22], gate: [0.4, 0.9, 1] };
const WAKE_HEIGHT = 12; // metres above the water where the river starts to react

const rand = (a, b) => a + Math.random() * (b - a);

// Scratch objects: nothing is allocated per frame.
const v1 = new Vector3();
const v2 = new Vector3();
const right = new Vector3();

export class FX {
  constructor({ scene, camera, renderer, quality = 'high' }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.quality = quality;
    this.time = 0;
    this.jet = null;
    this.world = null;
    this.light = createLight();
    this.light.uNoise.value = noiseTexture();
    this.shakeOffset = Object.assign(new Vector3(), { roll: 0 });
    this.trauma = 0;
    this.velocity = new Vector3(0, 0, -1);
    this.heading = new Vector3(0, 0, -1);
    this.position = new Vector3();
    this.lastCamera = new Vector3();
    this.cameraVelocity = new Vector3();
    this.level = LEVEL[quality];
    this.debt = { mist: 0, side: 0, dust: 0, vapor: 0 };
    this.wasBoosting = false;
    this.flashAmount = 0;
    this.flashFade = 3;
    this.wet = 0;
    this.boostLevel = 0;
    this.style = { life: 1, size0: 1, size1: 1, r: 1, g: 1, b: 1, a: 1, kind: 0, tile: 0, drag: 0, gravity: 0, stretch: 0, spin: 1, delay: 0 };
    this.post = new Post(renderer, this.light.uNoise.value, quality);
    const size = renderer.getSize(new Vector2());
    this.post.resize(size.x, size.y, renderer.getPixelRatio());
    this.#build();
  }

  #build() {
    const { light, level, scene } = this;
    this.particles = new Particles(light, level.particles);
    this.flames = new Flames(light, this.quality);
    this.ribbons = new Ribbons(light, 2);
    this.wake = new Wake(light);
    this.lines = new SpeedLines(light, level.lines);
    this.vapor = new Vapor(light);
    this.debris = new Debris();
    scene.add(this.particles.mesh, this.ribbons.mesh, this.wake.foam, this.wake.walls, this.lines.mesh, this.debris.mesh);
    if (this.jet) this.setJet(this.jet);
  }

  #teardown() {
    for (const part of [this.particles, this.flames, this.ribbons, this.wake, this.lines, this.vapor, this.debris]) part.dispose();
  }

  setJet(jet) {
    this.jet = jet;
    this.flames.attach(jet);
    this.vapor.attach(jet);
    this.ribbons.clear();
  }

  setQuality(quality) {
    if (quality === this.quality) return;
    this.quality = quality;
    this.level = LEVEL[quality];
    this.#teardown();
    this.#build();
    this.post.setQuality(quality);
  }

  resize(w, h, dpr = this.renderer.getPixelRatio()) {
    this.post.resize(w, h, dpr);
  }

  /** Forget everything in the air (restart, new run). */
  reset() {
    this.particles.clear();
    this.ribbons.clear();
    this.wake.clear();
    this.debris.age = 99;
    this.debris.update(0);
    this.trauma = this.flashAmount = this.wet = 0;
    this.shakeOffset.set(0, 0, 0);
    this.shakeOffset.roll = 0;
    this.wasBoosting = false;
  }

  /**
   * s: { jet, position, velocity, speed, speedRatio, boost, altitude, surfaceY, overWater, turn, time, world }
   * Optional: throttle (0..1, for the flames), damage (0..1, red edges), jetVisible (false hides jet effects).
   */
  update(dt, s) {
    this.time += dt;
    const { light, particles } = this;
    light.uTime.value = this.time % 1000;
    this.#readWorld(s.world);
    if (s.jet && s.jet !== this.jet) this.setJet(s.jet);

    const { position, velocity, speed } = s;
    this.position.copy(position);
    this.velocity.copy(velocity);
    const flat = Math.hypot(velocity.x, velocity.z);
    if (flat > 1) this.heading.set(velocity.x / flat, 0, velocity.z / flat);
    right.set(-this.heading.z, 0, this.heading.x);
    const flying = s.jetVisible !== false && speed > 5;
    const turn = clamp(Math.abs(s.turn ?? 0), 0, 1);
    const ratio = s.speedRatio ?? clamp(speed / 200, 0, 1);

    if (dt > 0) {
      v1.copy(this.camera.position).sub(this.lastCamera);
      // A teleport (restart) is not motion.
      if (v1.lengthSq() < 60 * 60) this.cameraVelocity.lerp(v1.divideScalar(dt), damp(12, dt));
      this.lastCamera.copy(this.camera.position);
    }
    particles.material.uniforms.uCamVel.value.copy(this.cameraVelocity);

    // Engines and condensation.
    if (s.boost && !this.wasBoosting && flying) {
      this.vapor.burst();
      this.shake(0.25);
    }
    this.wasBoosting = !!s.boost;
    this.boostLevel += ((s.boost ? 1 : 0) - this.boostLevel) * damp(s.boost ? 5 : 2.5, dt);
    this.flames.update(dt, s.throttle ?? clamp(ratio * 1.1, 0.2, 1), s.boost && flying, this.time);
    this.vapor.update(dt, flying ? smoothstep(0.55, 1, turn) * smoothstep(0.25, 0.6, ratio + 0.15) : 0);

    this.#trails(dt, s, flying, turn);
    this.#surface(dt, s, flying, ratio);
    this.lines.update(this.camera, this.heading, speed, flying ? clamp(smoothstep(0.35, 1, ratio) * 0.45 + this.boostLevel * 0.75, 0, 1) : 0);
    this.debris.update(dt);
    particles.update(dt, position);
    this.#shaking(dt, ratio, flying);
    this.#screen(dt, s, ratio, flying);
  }

  #readWorld(world) {
    const { light } = this;
    this.world = world ?? null;
    if (world?.sunDirection) light.uSunDir.value.copy(world.sunDirection);
    light.uSunView.value.copy(light.uSunDir.value).transformDirection(this.camera.matrixWorldInverse);
    const k = damp(3, 1 / 60);
    if (world?.sun?.color) {
      // Diffuse white under that sun, tamed so spray never burns out.
      const i = clamp(world.sun.intensity / Math.PI, 0.25, 1.15);
      const u = light.uSunColor.value;
      u.r += (world.sun.color.r * i - u.r) * k;
      u.g += (world.sun.color.g * i - u.g) * k;
      u.b += (world.sun.color.b * i - u.b) * k;
    }
    const fog = world?.currentBiome?.fog;
    if (fog?.isColor) {
      const u = light.uAmbient.value;
      u.r += (fog.r * 0.55 + 0.1 - u.r) * k;
      u.g += (fog.g * 0.55 + 0.1 - u.g) * k;
      u.b += (fog.b * 0.55 + 0.12 - u.b) * k;
    }
    if (world?.exposure) this.renderer.toneMappingExposure += (world.exposure - this.renderer.toneMappingExposure) * damp(2, 1 / 60);
  }

  #trails(dt, s, flying, turn) {
    if (!this.jet) return;
    const strength = flying ? Math.max(smoothstep(0.3, 0.85, turn), this.boostLevel * 0.35) : 0;
    this.jet.updateWorldMatrix(true, false);
    const tips = this.jet.userData.wingtips;
    for (let i = 0; i < 2; i++) {
      // Local offset only through the rotation: the translation stays in doubles.
      v1.copy(tips[i]).transformDirection(this.jet.matrixWorld).multiplyScalar(tips[i].length());
      this.ribbons.push(i, s.position.x + v1.x, s.position.y + v1.y, s.position.z + v1.z, strength);
    }
    this.ribbons.update(dt, s.position, s.speed);
  }

  /** Spray and wake over water, dust over land. */
  #surface(dt, s, flying, ratio) {
    const surfaceY = s.surfaceY ?? 0;
    const height = s.altitude ?? s.position.y - surfaceY;
    const speedK = smoothstep(35, 170, s.speed);
    const near = flying ? 1 - smoothstep(1.5, WAKE_HEIGHT, height) : 0;
    const overWater = s.overWater !== false;
    const hit = overWater ? Math.pow(near, 1.35) * (0.35 + 0.65 * speedK) : 0;
    this.wake.update(dt, s.position, this.heading.x, this.heading.z, s.speed, hit);
    if (hit > 0.02) this.#spray(dt, s, hit, speedK);
    this.wet = clamp(this.wet + dt * (hit > 0.68 ? (hit - 0.5) * 1.2 : -0.45), 0, 1);
    if (!overWater && flying && height < 20) this.#groundDust(dt, s, surfaceY, 1 - smoothstep(3, 20, height), speedK);
  }

  #spray(dt, s, hit, speedK) {
    const { particles, style, debt, level, heading } = this;
    const { x, z } = s.position;
    const carry = s.speed * 0.6; // spray keeps part of the jet's speed, so it hangs in view
    const lift = 4 + 13 * hit + 5 * speedK;

    // Mist tail: soft puffs climbing behind the jet.
    debt.mist += dt * 95 * hit * level.rate;
    Object.assign(style, { kind: KIND.PUFF, drag: 1.1, gravity: 7, stretch: 0, spin: 2.4, delay: 0 });
    while (debt.mist > 1) {
      debt.mist--;
      const back = rand(2, 9);
      const side = rand(-1, 1);
      const px = x - heading.x * back + right.x * side * 1.6;
      const pz = z - heading.z * back + right.z * side * 1.6;
      const f = carry * rand(0.75, 1.1);
      style.life = rand(0.55, 1.15);
      style.size0 = rand(0.35, 0.8);
      style.size1 = rand(2.4, 5.2) * (0.6 + hit * 0.6);
      style.a = rand(0.14, 0.34) * (0.5 + hit * 0.6);
      style.r = style.g = style.b = 0.98;
      style.tile = Math.random() < 0.6 ? TILE.PUFF : TILE.WISPY;
      particles.spawn(px, 0.15, pz, heading.x * f + right.x * side * 5, lift * rand(0.35, 1), heading.z * f + right.z * side * 5, style);
    }

    // Fans of heavier water thrown to both sides.
    debt.side += dt * 230 * hit * level.rate;
    while (debt.side > 1) {
      debt.side--;
      const dir = Math.random() < 0.5 ? -1 : 1;
      const back = rand(-1, 7);
      const px = x - heading.x * back + right.x * dir * rand(0.6, 1.6);
      const pz = z - heading.z * back + right.z * dir * rand(0.6, 1.6);
      const f = carry * rand(0.7, 1.2);
      const out = rand(7, 19) * (0.5 + hit * 0.7);
      const drop = Math.random() < 0.45;
      style.life = rand(0.4, 0.95);
      style.gravity = 17;
      style.drag = drop ? 0.25 : 0.8;
      if (drop) {
        style.kind = KIND.GLOW;
        style.size0 = rand(0.03, 0.08);
        style.size1 = 0.02;
        style.stretch = 0.012;
        style.r = 0.75;
        style.g = 0.88;
        style.b = 1;
        style.a = rand(0.35, 0.9);
      } else {
        style.kind = KIND.PUFF;
        style.tile = TILE.SPLASH;
        style.size0 = rand(0.25, 0.6);
        style.size1 = rand(1.1, 2.6);
        style.stretch = 0;
        style.r = style.g = style.b = 1;
        style.a = rand(0.35, 0.8);
      }
      particles.spawn(px, 0.1, pz, heading.x * f + right.x * dir * out, lift * rand(0.4, 1.05), heading.z * f + right.z * dir * out, style);
    }
  }

  #groundDust(dt, s, surfaceY, near, speedK) {
    const { particles, style, debt, level, heading } = this;
    debt.dust += dt * 150 * near * (0.3 + speedK) * level.rate;
    if (debt.dust < 1) return;
    this.#earth(s.world);
    Object.assign(style, { kind: KIND.PUFF, drag: 1.4, gravity: -1.5, stretch: 0, spin: 1.8, delay: 0 });
    while (debt.dust > 1) {
      debt.dust--;
      const side = rand(-3.5, 3.5);
      const back = rand(-2, 8);
      const f = s.speed * rand(0.55, 0.85);
      style.life = rand(0.6, 1.5);
      style.size0 = rand(0.4, 1);
      style.size1 = rand(2.4, 5.5);
      style.a = rand(0.2, 0.5) * near;
      style.tile = Math.random() < 0.5 ? TILE.PUFF : TILE.WISPY;
      particles.spawn(
        s.position.x - heading.x * back + right.x * side, surfaceY + 0.4, s.position.z - heading.z * back + right.z * side,
        heading.x * f + right.x * side * 2.2, rand(2, 8), heading.z * f + right.z * side * 2.2, style,
      );
    }
  }

  /** Dust takes the colour of the ground of the biome. */
  #earth(world) {
    const c = world?.currentBiome?.ground;
    this.style.r = c?.isColor ? c.r * 0.8 + 0.12 : 0.62;
    this.style.g = c?.isColor ? c.g * 0.8 + 0.1 : 0.5;
    this.style.b = c?.isColor ? c.b * 0.8 + 0.08 : 0.36;
  }

  #shaking(dt, ratio, flying) {
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const t = this.time;
    const hum = flying ? 0.012 * ratio * ratio + this.boostLevel * 0.05 : 0;
    const k = this.trauma * this.trauma * 1.5 + hum;
    // Sum of sines out of step: smooth, never repeats noticeably, no allocation.
    const n = (a, b, c) => (Math.sin(t * a) + Math.sin(t * b + 1.7) + Math.sin(t * c + 4.1)) / 3;
    this.shakeOffset.set(n(37, 53, 71) * k, n(41, 59, 67) * k, n(29, 43, 61) * k * 0.5);
    this.shakeOffset.roll = n(23, 31, 47) * k * 0.05;
  }

  #screen(dt, s, ratio, flying) {
    const u = this.post.state;
    u.uTime.value = this.time % 100;
    const rush = flying ? smoothstep(0.55, 1, ratio) * 0.25 + this.boostLevel : 0;
    u.uBlur.value = rush * 0.062 + this.trauma * 0.03;
    u.uAberration.value = rush * 0.004 + this.trauma * 0.02;
    u.uVignette.value = 0.22 + this.boostLevel * 0.14;
    u.uWet.value = this.wet;
    this.flashAmount = Math.max(0, this.flashAmount - dt * this.flashFade);
    u.uFlashAmount.value = this.flashAmount * this.flashAmount * (3 - 2 * this.flashAmount);
    const damage = s.damage ?? 0;
    u.uDamage.value += (damage - u.uDamage.value) * damp(6, dt);

    // Blur radiates from where the jet is going; the shimmer sits on its exhaust.
    const seen = this.#project(v1.copy(this.position).addScaledVector(this.heading, 140), u.uFocus.value, 0.25);
    if (!seen) u.uFocus.value.set(0.5, 0.5);
    const back = (this.jet?.userData.length ?? 12) * 0.5 + 4;
    const shown = this.#project(v1.copy(this.position).addScaledVector(this.heading, -back), u.uHeatPos.value, 1);
    u.uHeat.value = flying && shown ? 0.35 + this.boostLevel * 0.65 : 0;
  }

  /** World point to 0..1 screen coordinates, limited to `reach` around the centre. */
  #project(point, out, reach) {
    v2.copy(point).applyMatrix4(this.camera.matrixWorldInverse);
    if (v2.z > -1) return false;
    v2.applyMatrix4(this.camera.projectionMatrix);
    out.set(0.5 + clamp(v2.x * 0.5, -reach, reach), 0.5 + clamp(v2.y * 0.5, -reach, reach));
    return true;
  }

  // --- one-shot effects ---------------------------------------------------------------------

  /** The jet is lost: fireball, smoke, sparks, wreckage and a shock ring. */
  explode(position, velocity = this.velocity) {
    const { particles, style, level } = this;
    const { x, y, z } = position;
    const n = Math.round(46 * (0.5 + level.rate * 0.5));
    const put = (count, make) => {
      for (let i = 0; i < count; i++) {
        v1.randomDirection();
        make(v1);
      }
    };
    Object.assign(style, { kind: KIND.FIRE, tile: TILE.PUFF, drag: 2.4, gravity: -5, stretch: 0, spin: 2, r: 0.09, g: 0.085, b: 0.08, delay: 0 });
    put(n, (d) => {
      const sp = rand(4, 26);
      Object.assign(style, { life: rand(1.2, 2.8), size0: rand(1, 2.4), size1: rand(5, 10), a: rand(0.7, 1), delay: rand(0, 0.12), tile: Math.random() < 0.7 ? TILE.PUFF : TILE.WISPY });
      particles.spawn(x + d.x * 1.5, Math.max(0.3, y + d.y * 1.5), z + d.z * 1.5, d.x * sp + velocity.x * 0.22, Math.abs(d.y) * sp * 0.9 + 3, d.z * sp + velocity.z * 0.22, style);
    });
    // Smoke that stays behind.
    Object.assign(style, { kind: KIND.PUFF, drag: 1.3, gravity: -3, spin: 0.8, r: 0.16, g: 0.15, b: 0.145 });
    put(Math.round(n * 0.6), (d) => {
      const sp = rand(2, 12);
      Object.assign(style, { life: rand(2, 4.2), size0: rand(2, 4), size1: rand(6, 11), a: rand(0.25, 0.55), delay: rand(0.15, 0.6), tile: TILE.PUFF });
      particles.spawn(x + d.x * 3, Math.max(0.5, y + d.y * 3), z + d.z * 3, d.x * sp + velocity.x * 0.16, Math.abs(d.y) * sp + 2, d.z * sp + velocity.z * 0.16, style);
    });
    this.#sparkBurst(x, y, z, 90, 62, velocity, 0.3);
    Object.assign(style, { kind: KIND.RING, life: 0.7, size0: 2, size1: 44, r: 1, g: 0.75, b: 0.5, a: 0.6, drag: 0, gravity: 0, stretch: 0, spin: 0, delay: 0 });
    particles.spawn(x, y, z, 0, 0, 0, style);
    Object.assign(style, { kind: KIND.GLOW, life: 0.32, size0: 9, size1: 26, r: 3.4, g: 2, b: 0.9, a: 1 });
    particles.spawn(x, y, z, velocity.x * 0.2, 0, velocity.z * 0.2, style);
    if (y < 9) this.splash(position, 1.6);
    this.debris.burst(position, velocity);
    this.shake(1);
    this.flash(0xfff1d6, 0.85);
  }

  #sparkBurst(x, y, z, count, power, velocity, carry) {
    const { particles, style, level } = this;
    Object.assign(style, { kind: KIND.GLOW, drag: 1.1, gravity: 20, stretch: 0.016, spin: 0, delay: 0 });
    for (let i = 0; i < count * level.rate; i++) {
      v2.randomDirection();
      const sp = power * rand(0.25, 1);
      Object.assign(style, { life: rand(0.35, 1.2), size0: rand(0.05, 0.13), size1: 0.02, r: 3.6, g: rand(1.2, 2.2), b: rand(0.25, 0.7), a: 1 });
      particles.spawn(x, y, z, v2.x * sp + velocity.x * carry, Math.abs(v2.y) * sp, v2.z * sp + velocity.z * carry, style);
    }
  }

  /** Scraping something: a shower of sparks along the surface. */
  sparks(position, normal) {
    const { particles, style, level } = this;
    const nx = normal?.x ?? 0;
    const ny = normal?.y ?? 1;
    const nz = normal?.z ?? 0;
    Object.assign(style, { kind: KIND.GLOW, drag: 0.9, gravity: 22, stretch: 0.016, spin: 0, delay: 0 });
    for (let i = 0; i < 70 * (0.4 + level.rate * 0.6); i++) {
      v1.randomDirection().multiplyScalar(rand(4, 20));
      Object.assign(style, { life: rand(0.25, 0.85), size0: rand(0.04, 0.11), size1: 0.015, r: 4, g: rand(1.5, 2.6), b: rand(0.4, 1), a: 1 });
      const f = rand(0.55, 0.95);
      const out = rand(3, 16);
      particles.spawn(position.x, position.y, position.z, v1.x + nx * out + this.velocity.x * f, v1.y + ny * out + 3, v1.z + nz * out + this.velocity.z * f, style);
    }
    Object.assign(style, { kind: KIND.GLOW, life: 0.14, size0: 1.2, size1: 4, r: 3, g: 2, b: 1.1, a: 1, gravity: 0, stretch: 0 });
    particles.spawn(position.x, position.y, position.z, this.velocity.x * 0.9, 0, this.velocity.z * 0.9, style);
    Object.assign(style, { kind: KIND.PUFF, tile: TILE.WISPY, drag: 1.5, gravity: -1, r: 0.3, g: 0.29, b: 0.28, spin: 2 });
    for (let i = 0; i < 6; i++) {
      Object.assign(style, { life: rand(0.4, 0.9), size0: 0.4, size1: rand(1.6, 3), a: 0.4 });
      particles.spawn(position.x, position.y, position.z, this.velocity.x * rand(0.5, 0.8) + nx * 6, rand(1, 5), this.velocity.z * rand(0.5, 0.8) + nz * 6, style);
    }
  }

  /** Column of water: something fell in the river. strength ~ 0.3 pebble, 1 boulder, 2 house. */
  splash(position, strength = 1) {
    const { particles, style, level } = this;
    const { x, z } = position;
    const k = Math.sqrt(strength);
    const n = level.rate * 0.7 + 0.3;
    Object.assign(style, { kind: KIND.PUFF, r: 1, g: 1, b: 1, stretch: 0, spin: 1.5, delay: 0 });
    for (let i = 0; i < 34 * k * n; i++) {
      // Crown: a ring of jets, tallest in the middle.
      const a = Math.random() * 6.283;
      const lean = Math.random() ** 0.7;
      Object.assign(style, { life: rand(0.9, 1.7) * Math.sqrt(k), size0: rand(0.5, 1.2) * k, size1: rand(1.8, 4) * k, a: rand(0.5, 0.95), drag: 0.4, gravity: 19, tile: Math.random() < 0.65 ? TILE.SPLASH : TILE.PUFF });
      particles.spawn(x + Math.cos(a) * lean * k, 0.1, z + Math.sin(a) * lean * k, Math.cos(a) * lean * 11 * k, (1.25 - lean * 0.75) * rand(13, 31) * k, Math.sin(a) * lean * 11 * k, style);
    }
    for (let i = 0, count = Math.round(20 * k * n); i < count; i++) {
      // Plume: each puff a little faster than the one below, so they line up in a column.
      const h = (i + Math.random()) / count;
      Object.assign(style, { life: rand(1.1, 1.6) * Math.sqrt(k), size0: rand(0.7, 1.1) * k, size1: (3.4 - 1.9 * h) * k, a: 0.9 - 0.35 * h, drag: 0.35, gravity: 20, tile: i % 3 ? TILE.WISPY : TILE.PUFF });
      particles.spawn(x + rand(-0.5, 0.5) * k, 0.1, z + rand(-0.5, 0.5) * k, rand(-1.5, 1.5), (5 + 27 * h) * k, rand(-1.5, 1.5), style);
    }
    for (let i = 0; i < 14 * k * n; i++) {
      // Mist rolling outwards over the surface.
      const a = Math.random() * 6.283;
      Object.assign(style, { life: rand(1.2, 2.4), size0: rand(1, 2) * k, size1: rand(5, 8) * k, a: rand(0.1, 0.22), drag: 1.8, gravity: 0, tile: TILE.PUFF });
      particles.spawn(x, 0.8, z, Math.cos(a) * rand(8, 18) * k, rand(0.5, 3), Math.sin(a) * rand(8, 18) * k, style);
    }
    Object.assign(style, { kind: KIND.GLOW, r: 0.8, g: 0.95, b: 1.1, drag: 0.3, gravity: 20, stretch: 0.02, size1: 0.03 });
    for (let i = 0; i < 40 * k * n; i++) {
      v1.randomDirection();
      Object.assign(style, { life: rand(0.8, 1.7), size0: rand(0.05, 0.13), a: rand(0.4, 0.9) });
      particles.spawn(x, 0.2, z, v1.x * 13 * k, rand(10, 27) * k, v1.z * 13 * k, style);
    }
  }

  /** Rock hitting the ground, or a blast of dust. */
  dust(position, strength = 1, world = this.world) {
    const { particles, style, level } = this;
    const k = Math.sqrt(strength);
    this.#earth(world);
    Object.assign(style, { kind: KIND.PUFF, drag: 2, stretch: 0, spin: 1, delay: 0 });
    for (let i = 0; i < 26 * k * (0.4 + level.rate * 0.6); i++) {
      const a = Math.random() * 6.283;
      const out = rand(4, 16) * k;
      Object.assign(style, { life: rand(1.1, 2.6), size0: rand(0.8, 1.8) * k, size1: rand(4, 8) * k, a: rand(0.3, 0.65), gravity: -0.8, tile: Math.random() < 0.6 ? TILE.PUFF : TILE.WISPY });
      particles.spawn(position.x, position.y + 0.5, position.z, Math.cos(a) * out, rand(2, 10) * k, Math.sin(a) * out, style);
    }
    // Stones.
    Object.assign(style, { kind: KIND.PUFF, tile: TILE.SPLASH, gravity: 24, drag: 0.2, r: style.r * 0.45, g: style.g * 0.45, b: style.b * 0.45 });
    for (let i = 0; i < 12 * k; i++) {
      v1.randomDirection().multiplyScalar(rand(6, 18) * k);
      Object.assign(style, { life: rand(0.6, 1.3), size0: rand(0.2, 0.5), size1: rand(0.4, 1), a: 1 });
      particles.spawn(position.x, position.y + 0.4, position.z, v1.x, Math.abs(v1.y) + 5, v1.z, style);
    }
  }

  /** Something good was collected: ring and twinkles that fly along with the jet. */
  pickup(position, kind = 'coin') {
    const { particles, style, level } = this;
    const [r, g, b] = PICKUP[kind] ?? PICKUP.coin;
    const { x, z } = this.velocity;
    Object.assign(style, { kind: KIND.RING, life: 0.45, size0: 0.8, size1: 7, r: r * 1.6, g: g * 1.6, b: b * 1.6, a: 1, drag: 0, gravity: 0, stretch: 0, spin: 0, delay: 0 });
    particles.spawn(position.x, position.y, position.z, x * 0.97, 0, z * 0.97, style);
    Object.assign(style, { kind: KIND.GLOW, life: 0.28, size0: 1, size1: 4.5, a: 0.8 });
    particles.spawn(position.x, position.y, position.z, x, 0, z, style);
    for (let i = 0; i < 26 * (0.5 + level.rate * 0.5); i++) {
      v1.randomDirection();
      const sp = rand(3, 13);
      const star = i % 2 === 0;
      Object.assign(style, { kind: star ? KIND.STAR : KIND.GLOW, life: rand(0.4, 0.95), size0: star ? rand(0.4, 0.9) : 0.1, size1: star ? 0.15 : 0.03, drag: 1.4, gravity: 3, spin: 3, r: r * 1.8 + 0.25, g: g * 1.8 + 0.25, b: b * 1.8 + 0.25, a: 1, delay: rand(0, 0.1) });
      particles.spawn(position.x + v1.x, position.y + v1.y, position.z + v1.z, v1.x * sp + x * 0.96, v1.y * sp, v1.z * sp + z * 0.96, style);
    }
  }

  /** A close shave: air torn on the side of the obstacle. */
  nearMiss(position, strength = 0.5) {
    const { particles, style, level } = this;
    const k = clamp(strength, 0.15, 1);
    const { x, z } = this.velocity;
    for (let i = 0; i < 14 * k * (0.5 + level.rate * 0.5) + 4; i++) {
      v1.randomDirection().multiplyScalar(1.6);
      const f = rand(0.78, 0.97);
      Object.assign(style, { kind: KIND.GLOW, life: rand(0.22, 0.5), size0: rand(0.03, 0.08), size1: 0.015, r: 1.1, g: 1.35, b: 1.6, a: rand(0.5, 1) * k, drag: 0, gravity: 0, stretch: 0.09, spin: 0, delay: rand(0, 0.08) });
      particles.spawn(position.x + v1.x, position.y + v1.y, position.z + v1.z, x * f, v1.y * 2, z * f, style);
    }
    Object.assign(style, { kind: KIND.PUFF, tile: TILE.WISP, drag: 0.8, gravity: 0, stretch: 0, spin: 1, r: 1, g: 1, b: 1, delay: 0 });
    for (let i = 0; i < 5; i++) {
      v1.randomDirection();
      Object.assign(style, { life: rand(0.3, 0.6), size0: 0.5, size1: rand(1.6, 3), a: 0.28 * k });
      particles.spawn(position.x + v1.x, position.y + v1.y, position.z + v1.z, x * 0.8, v1.y * 3, z * 0.8, style);
    }
    this.shake(0.18 * k + 0.05);
  }

  /** Adds camera shake; 0.2 is a bump, 1 an explosion. */
  shake(amount) {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  /** Tints the whole screen for an instant. */
  flash(colorHex = 0xffffff, amount = 0.6) {
    this.post.state.uFlash.value.set(colorHex).convertLinearToSRGB();
    this.flashAmount = clamp(amount, 0, 1);
    this.flashFade = 2.6;
  }

  render(scene = this.scene, camera = this.camera) {
    this.post.render(scene, camera);
  }

  dispose() {
    this.#teardown();
    this.post.dispose();
  }
}
