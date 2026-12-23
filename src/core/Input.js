// Keyboard, mouse, gamepad and touch, merged into one stick.
import { KeyAxis } from './KeyAxis.js';
import { clamp } from './rng.js';
import { stageSize, toStage } from './stage.js';

const KEYS = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  Space: 'boost', ShiftLeft: 'boost', ShiftRight: 'boost',
};
const ACTIONS = {
  KeyQ: 'rollLeft', KeyE: 'rollRight', KeyC: 'camera', KeyR: 'restart',
  Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyF: 'fullscreen',
};
const DOUBLE_TAP = 260; // ms
const REACH = 70; // finger travel for full stick, px
const curve = (v, power = 1.5) => Math.sign(v) * Math.pow(Math.abs(v), power);

export class Input {
  constructor(element, settings) {
    this.settings = settings;
    this.stick = { x: 0, y: 0, boost: false };
    this.held = new Set();
    this.keys = { x: new KeyAxis(), y: new KeyAxis() };
    this.mouse = { x: 0, y: 0, active: false, boost: false };
    this.touch = { id: null, x0: 0, y0: 0, x: 0, y: 0, boost: false };
    this.pad = { buttons: [], navAt: 0 };
    this.lastTap = { left: 0, right: 0 };
    this.onAction = () => {}; // in-game actions
    this.onNavigate = () => {}; // menu moves from the gamepad
    this.inGame = false;

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement && !this.inGame) return;
      const key = KEYS[e.code];
      if (key) {
        if (this.inGame) e.preventDefault();
        if (!e.repeat) {
          this.held.add(e.code);
          this.mouse.active = false;
          if (key === 'left' || key === 'right') this.tap(key);
        }
      }
      if (ACTIONS[e.code] && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) this.onAction(ACTIONS[e.code]);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => {
      this.held.clear();
      this.mouse.boost = false;
      this.touch.id = null;
      this.onAction('blur');
    });

    addEventListener('pointermove', (e) => {
      const p = toStage(e.clientX, e.clientY);
      if (e.pointerType === 'touch') {
        if (e.pointerId === this.touch.id) {
          // The centre trails a finger that goes too far, so turning back answers at once.
          this.touch.x0 = clamp(this.touch.x0, p.x - REACH, p.x + REACH);
          this.touch.y0 = clamp(this.touch.y0, p.y - REACH, p.y + REACH);
          this.touch.x = (p.x - this.touch.x0) / REACH;
          this.touch.y = (p.y - this.touch.y0) / REACH;
        }
        return;
      }
      const { w, h } = stageSize();
      const r = Math.min(w, h) * 0.42;
      this.mouse.x = clamp((p.x - w / 2) / r, -1, 1);
      this.mouse.y = clamp((p.y - h / 2) / r, -1, 1);
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) this.mouse.active = true;
    });
    addEventListener('pointerdown', (e) => {
      if (!this.inGame) return;
      const button = e.target.closest?.('#touch-boost, #touch-roll');
      if (button?.id === 'touch-boost') this.touch.boost = true;
      else if (button) this.onAction('roll');
      else if (e.target.closest?.('button')) return;
      else if (e.pointerType === 'touch') {
        const p = toStage(e.clientX, e.clientY);
        if (p.x < stageSize().w * 0.6 && this.touch.id === null) {
          Object.assign(this.touch, { id: e.pointerId, x0: p.x, y0: p.y, x: 0, y: 0 });
        }
      } else if (this.settings().mouse) {
        this.mouse.active = true;
        if (e.button === 0) this.mouse.boost = true;
        if (e.button === 2) this.onAction('roll');
      }
    });
    const release = (e) => {
      if (e.pointerId === this.touch.id) Object.assign(this.touch, { id: null, x: 0, y: 0 });
      if (e.target.closest?.('#touch-boost')) this.touch.boost = false;
      if (e.pointerType !== 'touch') this.mouse.boost = false;
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
    addEventListener('contextmenu', (e) => this.inGame && e.preventDefault());
  }

  tap(side) {
    const now = performance.now();
    if (this.inGame && now - this.lastTap[side] < DOUBLE_TAP) {
      this.onAction(side === 'left' ? 'rollLeft' : 'rollRight');
      this.lastTap[side] = 0;
    } else this.lastTap[side] = now;
  }

  isHeld(name) {
    for (const code of this.held) if (KEYS[code] === name) return true;
    return false;
  }

  readGamepad() {
    const pads = navigator.getGamepads?.() ?? [];
    let gp = null;
    for (const p of pads) if (p?.connected && p.mapping === 'standard') { gp = p; break; }
    if (!gp) return null;
    const was = this.pad.buttons;
    const pressed = (i) => gp.buttons[i]?.pressed && !was[i];
    const dead = (v) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86);
    const x = dead(gp.axes[0]) || (gp.buttons[15]?.pressed ? 1 : 0) - (gp.buttons[14]?.pressed ? 1 : 0);
    const y = dead(gp.axes[1]) || (gp.buttons[13]?.pressed ? 1 : 0) - (gp.buttons[12]?.pressed ? 1 : 0);
    if (this.inGame) {
      if (pressed(4)) this.onAction('rollLeft');
      if (pressed(5)) this.onAction('rollRight');
      if (pressed(3)) this.onAction('camera');
      if (pressed(9)) this.onAction('pause');
    } else {
      const now = performance.now();
      if (Math.max(Math.abs(x), Math.abs(y)) < 0.5) this.pad.navAt = 0;
      else if (now > this.pad.navAt) {
        this.pad.navAt = now + (this.pad.navAt ? 150 : 380);
        this.onNavigate(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up');
      }
      if (pressed(0)) this.onNavigate('confirm');
      if (pressed(1)) this.onNavigate('back');
      if (pressed(9)) this.onNavigate('confirm');
    }
    const result = { x, y, boost: gp.buttons[0]?.pressed || gp.buttons[7]?.value > 0.3 };
    this.pad.buttons = gp.buttons.map((b) => b.pressed);
    return result;
  }

  /** Current stick: x right, y climb. */
  read() {
    const s = this.settings();
    const pad = this.readGamepad();
    // y is "screen down" for analogue devices, and forward/up keys climb.
    const now = performance.now();
    let x = this.keys.x.read((this.isHeld('right') ? 1 : 0) - (this.isHeld('left') ? 1 : 0), now);
    let y = this.keys.y.read((this.isHeld('down') ? 1 : 0) - (this.isHeld('up') ? 1 : 0), now);
    if (pad && (pad.x || pad.y)) {
      x = curve(pad.x);
      y = curve(pad.y);
      this.mouse.active = false;
    } else if (this.touch.id !== null) {
      x = curve(this.touch.x, 1.3);
      y = curve(this.touch.y, 1.3);
    } else if (!x && !y && s.mouse && this.mouse.active) {
      x = curve(this.mouse.x);
      y = curve(this.mouse.y);
    }
    const k = s.sensitivity ?? 1;
    this.stick.x = clamp(x * k, -1, 1);
    this.stick.y = clamp(y * k, -1, 1) * (s.invertY ? 1 : -1);
    this.stick.boost = this.isHeld('boost') || this.mouse.boost || this.touch.boost || !!pad?.boost;
    return this.stick;
  }
}
