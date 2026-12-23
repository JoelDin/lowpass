// Chase camera. It swings and tips after the nose, a moment behind it, so turns and dives
// read on screen, and leans and widens with speed. It never dips into the ground.
import { Vector3, MathUtils } from 'three';
import { clamp, damp, lerp } from './rng.js';

const VIEWS = {
  chase: { back: 19, up: 5.2, look: 34, fov: 64 },
  far: { back: 30, up: 9, look: 40, fov: 60 },
  nose: { back: -6.5, up: 0.6, look: 60, fov: 78 },
};
// Share of the nose's angle that the camera takes.
const FOLLOW_YAW = 0.72;
const FOLLOW_DIVE = 0.5;
const FOLLOW_CLIMB = 0.5;
const ORDER = ['chase', 'far', 'nose'];

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.view = 'chase';
    this.mode = 'game'; // 'game' | 'menu' | 'hangar' | 'death'
    this.lagX = 0;
    this.lagY = 0;
    this.yaw = null; // where it looks; null until the first frame of a run
    this.pitch = 0;
    this.roll = 0;
    this.kick = 0;
    this.orbit = 0;
    this.fov = 64;
    this.shift = 0;
    this.target = new Vector3();
    this.want = new Vector3();
  }

  next() {
    this.view = ORDER[(ORDER.indexOf(this.view) + 1) % ORDER.length];
    return this.view;
  }

  snap() {
    this.lagX = this.lagY = this.roll = this.kick = this.pitch = 0;
    this.yaw = null;
  }

  update(dt, { flight, canyon, shake, shakeAmount, time }) {
    const cam = this.camera;
    const p = flight.position;
    let wantShift = 0;

    if (this.mode === 'game') {
      const v = VIEWS[this.view];
      const heading = canyon.heading(flight.d + 25);
      // Look where the jet points, keeping an eye on where the canyon goes.
      const nose = this.view === 'nose';
      const wantYaw = lerp(heading, flight.yaw, nose ? 0.9 : FOLLOW_YAW);
      const wantPitch = flight.pitch * (nose ? 0.95 : flight.pitch < 0 ? FOLLOW_DIVE : FOLLOW_CLIMB);
      this.yaw = this.yaw === null ? wantYaw : this.yaw + (wantYaw - this.yaw) * damp(nose ? 16 : 7.5, dt);
      this.pitch += (wantPitch - this.pitch) * damp(nose ? 16 : wantPitch > this.pitch ? 10 : 6.5, dt); // up first: see what comes
      const level = Math.cos(this.pitch);
      const rise = Math.sin(this.pitch);
      const fx = Math.sin(this.yaw) * level;
      const fz = -Math.cos(this.yaw) * level;
      const lag = nose ? 0 : 1;
      this.lagX += ((flight.lat * 0.05) * lag - this.lagX) * damp(5, dt);
      this.lagY += ((flight.climb * 0.04) * lag - this.lagY) * damp(5, dt);
      this.kick += ((flight.boosting ? 1 : 0) - this.kick) * damp(flight.boosting ? 5 : 2.2, dt);
      const back = v.back + this.kick * (nose ? 0 : 3.5);
      cam.position.set(
        p.x - fx * back + fz * this.lagX,
        p.y + v.up - rise * back - this.lagY,
        p.z - fz * back - fx * this.lagX,
      );
      if (!nose) {
        const floor = Math.max(canyon.surface(cam.position.x, cam.position.z), 0) + 2.1;
        if (cam.position.y < floor) cam.position.y = floor;
      }
      this.target.set(p.x + fx * v.look, p.y + (nose ? 0.6 : 1.6) + rise * v.look, p.z + fz * v.look);
      this.roll += (-flight.bank * (nose ? 0.6 : 0.3) - this.roll) * damp(6, dt);
      const ratio = clamp((flight.speed - 80) / 140, 0, 1);
      this.fov += (v.fov + ratio * 15 + this.kick * 9 - this.fov) * damp(4, dt);
    } else if (this.mode === 'death') {
      this.orbit += dt * 0.5;
      this.want.set(p.x + Math.sin(this.orbit) * 34, p.y + 15, p.z + Math.cos(this.orbit) * 34);
      this.want.y = Math.max(this.want.y, canyon.surface(this.want.x, this.want.z) + 5);
      cam.position.lerp(this.want, damp(2, dt));
      this.target.lerp(p, damp(5, dt));
      this.roll *= 1 - damp(3, dt);
      this.fov += (58 - this.fov) * damp(2, dt);
    } else {
      const hangar = this.mode === 'hangar';
      this.orbit = hangar ? this.orbit + dt * 0.35 : 2.55 + Math.sin(time * 0.09) * 0.55;
      const a = flight.yaw * -1 + this.orbit;
      const r = hangar ? 17 : 21;
      cam.position.set(p.x + Math.sin(a) * r, p.y + (hangar ? 4.6 : 2.2 + Math.sin(time * 0.13) * 2), p.z + Math.cos(a) * r);
      const floor = canyon.surface(cam.position.x, cam.position.z) + 1.6;
      if (cam.position.y < floor) cam.position.y = floor;
      this.target.copy(p);
      this.roll = 0;
      this.fov = hangar ? 46 : 58;
      wantShift = hangar ? 0.17 : -0.14; // the menu column is on the left, the hangar panel on the right
    }

    cam.up.set(0, 1, 0);
    cam.lookAt(this.target);
    cam.rotateZ(this.roll + (shake?.roll ?? 0) * shakeAmount);
    if (shake?.x !== undefined) {
      cam.translateX(shake.x * shakeAmount);
      cam.translateY(shake.y * shakeAmount);
    }
    // Slide the picture sideways so the jet clears the menu panel.
    this.shift += (wantShift - this.shift) * damp(6, dt);
    cam.fov = MathUtils.clamp(this.fov, 30, 105);
    const h = 1000; // only the proportions matter
    const w = h * cam.aspect;
    if (Math.abs(this.shift) > 0.002) cam.setViewOffset(w, h, this.shift * w, 0, w, h);
    else if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }
}
