// The interface: a DOM layer over the canvas. This file switches screens, moves the focus and
// turns presses into events; what each screen looks like lives in ./screens and ./Hud.js.
//
// Navigation is the same for keyboard, gamepad and mouse, and works from the markup:
//   [data-row]     a line of the screen; up and down move between lines
//   [data-nav]     something that takes the focus; left and right move inside the line
//   [data-adjust]  a control that uses left and right for its own value
//   [data-action]  what a click or "confirm" does, see #act()
import './ui.css';
import { stageSpan } from '../core/stage.js';
import { Hud } from './Hud.js';
import { formatDistance, formatNumber, translate } from './i18n.js';
import { icon, key } from './icons.js';
import { installTypeface } from './typeface.js';
import gameover from './screens/gameover.js';
import hangar from './screens/hangar.js';
import help from './screens/help.js';
import loading from './screens/loading.js';
import menu from './screens/menu.js';
import modes from './screens/modes.js';
import pause from './screens/pause.js';
import settings from './screens/settings.js';

const SCREENS = { loading, menu, modes, hangar, settings, help, pause, gameover };
/** Screens opened by the Game. The rest open on top of one of these and go back to it. */
const ROOTS = new Set(['loading', 'menu', 'hud', 'pause', 'gameover']);
const KEY_ACTIONS = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm', Escape: 'back',
};
/** After a crash the player is still pressing keys: do not take them as an answer. */
const GAMEOVER_GUARD = 450; // ms

export class UI {
  constructor({ root, save, jets, modes: modeList }) {
    this.root = root;
    this.save = save;
    this.jets = jets;
    this.modes = modeList;
    if (!save.jets.length) save.jets = jets; // so the save can work out the unlocks
    this.handlers = new Map();
    /** Name of the visible screen. */
    this.current = undefined;
    this.data = undefined;
    this.parent = 'menu';
    this.shownAt = 0;
    this.touch = matchMedia('(pointer: coarse)').matches;
    this.motion = matchMedia('(prefers-reduced-motion: reduce)');

    root.classList.add('lowpass-ui');
    root.classList.toggle('touch', this.touch);
    root.dataset.input = this.touch ? 'touch' : 'keyboard';
    document.documentElement.lang = this.lang;
    installTypeface();
    this.hud = new Hud(this);
    this.#listen();
  }

  /* ------------------------------------------------------------- helpers */

  get lang() { return this.save.data.settings.language; }
  get reducedMotion() { return this.motion.matches; }
  t = (name, vars) => translate(this.lang, name, vars);

  /** The focused control, if it belongs to the visible screen. */
  get active() {
    const el = document.activeElement;
    return el?.matches?.('[data-nav]') && this.element?.contains(el) ? el : null;
  }

  /** Registration painted on the jet: "BR-07". Each livery has its own number. */
  tailNumber(jet, livery) {
    return `${jet.code ?? 'LP'}-${livery?.number ?? String(this.jets.indexOf(jet) + 1).padStart(2, '0')}`;
  }

  formatBest(mode, value) {
    return mode.best === 'distance' ? formatDistance(value, this.lang) : formatNumber(value, this.lang);
  }

  /** One line of key hints. Both keyboard and gamepad captions are there; CSS shows the right ones. */
  hints(names) {
    const caps = {
      select: [key('↵'), key('A', 'pad')],
      back: [key(this.t('help.esc')), key('B', 'pad')],
      change: [key('←') + key('→'), icon('stick')],
      move: [key('↑') + key('↓'), icon('stick')],
    };
    return `<footer class="hints">${names.map((n) => {
      const body = `<span class="for-keys">${caps[n][0]}</span><span class="for-pad">${caps[n][1]}</span>${this.t(`hint.${n}`)}`;
      return n === 'back' ? `<button class="hint" data-action="back" tabindex="-1">${icon('prev')}${body}</button>` : `<span class="hint">${body}</span>`;
    }).join('')}</footer>`;
  }

  animate(el, frames, duration, options) {
    if (!el || this.reducedMotion) return null;
    return el.animate(frames, { duration, easing: 'cubic-bezier(.2,1.2,.3,1)', ...options });
  }

  /* -------------------------------------------------------------- events */

  on(event, fn) {
    if (!this.handlers.has(event)) this.handlers.set(event, []);
    this.handlers.get(event).push(fn);
    return this;
  }

  emit(event, payload = {}) {
    for (const fn of this.handlers.get(event) ?? []) fn(payload);
  }

  /* ------------------------------------------------------------- screens */

  show(name, data) {
    const from = this.current;
    SCREENS[from]?.leave?.(this);
    if (!ROOTS.has(name) && from) this.parent = ROOTS.has(from) && from !== 'hud' ? from : this.parent;
    // Coming back to the results (or to a pause) without data keeps what they were showing.
    if (ROOTS.has(name) && name !== from) this.rootData = data ?? (this.rootName === name ? this.rootData : undefined);
    if (ROOTS.has(name)) this.rootName = name;
    this.current = name;
    this.data = data ?? (ROOTS.has(name) ? this.rootData : undefined);
    this.shownAt = performance.now();
    this.root.dataset.screen = name;

    if (name === 'hud') {
      this.#dismiss();
      this.hud.reset();
      document.activeElement?.blur?.();
    } else this.#build(from);
    this.hud.setVisible(name === 'hud');
    this.emit('screen', { screen: name });
  }

  back() {
    if (ROOTS.has(this.current)) return;
    const child = this.current;
    this.show(this.parent);
    this.focusId(child);
  }

  #build(from) {
    const screen = SCREENS[this.current];
    if (!this.rebuilding) screen.enter?.(this);
    const el = document.createElement('section');
    el.className = `screen ${this.current}${this.rebuilding ? ' still' : ''}`;
    el.innerHTML = screen.html(this);
    this.#dismiss(from === 'loading' ? 500 : 130);
    this.root.append(el);
    this.element = el;
    if (this.current !== 'loading') this.focusFirst();
    screen.after?.(this);
  }

  #dismiss(duration = 130) {
    const old = this.element;
    this.element = null;
    if (!old) return;
    old.inert = true;
    const fade = this.rebuilding ? null : this.animate(old, [{ opacity: 1 }, { opacity: 0 }], duration, { easing: 'ease-out', fill: 'forwards' });
    if (fade) fade.onfinish = () => old.remove();
    else old.remove();
  }

  /** Draw everything again in the new language, without animations and keeping the focus. */
  #relabel() {
    const id = this.active?.dataset.id;
    document.documentElement.lang = this.lang;
    this.rebuilding = true;
    this.hud.build();
    if (this.element) {
      const scroll = this.element.querySelector('.scroll')?.scrollTop ?? 0;
      this.#build();
      const box = this.element.querySelector('.scroll');
      if (box) box.scrollTop = scroll;
      this.focusId(id);
    }
    this.rebuilding = false;
  }

  /* ------------------------------------------------------------ choices */

  setSetting(name, value) {
    this.save.set(`settings.${name}`, value);
    this.emit('setting', { key: name, value });
    if (name === 'language') this.#relabel();
    else if (this.current === 'settings') settings.refresh(this, name);
  }

  /** Tell the Game to load the jet that is really chosen. */
  equip() {
    const { jet, livery } = this.save.selection;
    this.save.set('selectedJet', jet);
    if (jet) this.save.set(`liveries.${jet}`, livery);
    this.emit('select-jet', { jet, livery });
  }

  #act(el) {
    const { action } = el.dataset;
    const sound = (kind) => this.emit('ui-sound', { kind });
    if (action !== 'jet' && action !== 'livery' && action !== 'toggle') sound(action === 'back' ? 'uiBack' : 'uiSelect');
    switch (action) {
      case 'play':
        this.save.set('lastMode', el.dataset.mode);
        this.emit('play', { mode: el.dataset.mode });
        break;
      case 'open': this.show(el.dataset.screen); break;
      case 'back': this.back(); break;
      case 'resume': case 'restart': case 'menu': case 'pause': this.emit(action); break;
      case 'leave-to': case 'hangar': // from the results to a screen of the main menu
        this.emit('menu');
        if (this.current !== 'menu') this.show('menu');
        this.show(el.dataset.screen ?? 'hangar', { jet: el.dataset.jet });
        break;
      case 'jet': hangar.step(this, Number(el.dataset.step)); break;
      case 'livery': sound('uiMove'); hangar.livery(this, el.dataset.liveryId); break;
      case 'toggle': settings.adjust(this, el, 1); break;
      case 'erase': settings.erase(this); break;
      default:
    }
  }

  /* --------------------------------------------------------- navigation */

  /** Actions of a gamepad: 'up' 'down' 'left' 'right' 'confirm' 'back'. */
  navigate(action) {
    this.root.dataset.input = 'gamepad';
    this.#navigate(action);
  }

  #navigate(action) {
    if (!this.element || this.current === 'loading') return;
    if (this.current === 'gameover' && performance.now() - this.shownAt < GAMEOVER_GUARD) return;
    if (action === 'back') return this.#goBack();
    const active = this.active;
    if (!active) {
      this.focusFirst();
      if (action !== 'confirm') return;
    }
    if (action === 'confirm') {
      if (this.active?.dataset.action) this.#act(this.active);
      return;
    }
    if (SCREENS[this.current].onNav?.(this, action, active)) return;
    if (action === 'left' || action === 'right') this.#moveInRow(active, action === 'left' ? -1 : 1);
    else this.#moveRow(active, action === 'up' ? -1 : 1);
  }

  #goBack() {
    if (this.current === 'menu') return;
    this.emit('ui-sound', { kind: 'uiBack' });
    if (this.current === 'pause') this.emit('resume');
    else if (this.current === 'gameover') this.emit('menu');
    else this.back();
  }

  #moveInRow(active, dir) {
    if (active?.hasAttribute('data-adjust')) {
      settings.adjust(this, active, dir);
      return;
    }
    const items = navItems(active?.closest('[data-row]'));
    const next = items[items.indexOf(active) + dir];
    if (next) this.#focus(next, true);
  }

  #moveRow(active, dir) {
    if (active?.hasAttribute('data-scroll') && active.scrollHeight > active.clientHeight + 4) {
      active.scrollBy({ top: dir * active.clientHeight * 0.5, behavior: 'smooth' });
      return;
    }
    const rows = [...this.element.querySelectorAll('[data-row]')].filter((r) => navItems(r).length);
    const at = rows.indexOf(active?.closest('[data-row]'));
    const row = rows[(at + dir + rows.length) % rows.length];
    if (!row || rows.length < 2) return;
    // Land on the chosen item of the line if it has one, otherwise on the closest.
    const items = navItems(row);
    const x = active ? centreX(active) : 0;
    const closest = items.reduce((a, b) => (Math.abs(centreX(b) - x) < Math.abs(centreX(a) - x) ? b : a));
    this.#focus(items.find((i) => i.classList.contains('on')) ?? closest, true);
  }

  #focus(el, sound) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (sound) this.emit('ui-sound', { kind: 'uiMove' });
  }

  focusId(id) {
    const el = id && this.element?.querySelector(`[data-id="${id}"]`);
    if (el) this.#focus(el);
    return Boolean(el);
  }

  focusFirst() {
    const el = this.element?.querySelector('[data-first]') ?? this.element?.querySelector('[data-nav]');
    if (el) this.#focus(el);
  }

  #listen() {
    const { root } = this;
    // In the capture phase, to be ahead of the Game's own keyboard handling.
    addEventListener('keydown', (e) => this.#onKey(e), true);
    root.addEventListener('click', (e) => {
      const el = e.target.closest('[data-action]');
      if (el) this.#act(el);
    });
    // Mouse and focus share one highlight: moving over a control focuses it.
    root.addEventListener('pointermove', (e) => {
      if (this.current === 'settings') settings.pointer(this, e);
      if (e.pointerType === 'touch' || e.buttons || (!e.movementX && !e.movementY)) return;
      if (root.dataset.input !== 'keyboard') root.dataset.input = 'keyboard';
      const el = e.target.closest('[data-nav]');
      if (el && el !== this.active && !el.hasAttribute('data-scroll')) el.focus({ preventScroll: true });
    });
    root.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.#useTouch();
      if (this.current === 'settings') settings.pointer(this, e);
    });
    // Pressing on an empty area must not lose the focus.
    root.addEventListener('mousedown', (e) => {
      if (this.current !== 'hud' && !e.target.closest('[data-nav]')) e.preventDefault();
    });
    addEventListener('touchstart', () => this.#useTouch(), { passive: true });
    document.addEventListener('fullscreenchange', () => {
      const on = Boolean(document.fullscreenElement);
      if (on !== this.save.data.settings.fullscreen) {
        this.save.set('settings.fullscreen', on);
        if (this.current === 'settings') settings.refresh(this, 'fullscreen');
      }
    });
  }

  #useTouch() {
    this.root.dataset.input = 'touch';
    if (this.touch) return;
    this.touch = true;
    this.root.classList.add('touch');
  }

  #onKey(e) {
    if (this.current === undefined || this.current === 'hud' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Tab') this.root.dataset.input = 'keyboard';
    const action = KEY_ACTIONS[e.code];
    if (!action) return;
    this.root.dataset.input = 'keyboard';
    e.preventDefault(); // no scrolling, and no second click from the browser on Enter
    if (action === 'back') {
      if (e.repeat || this.current === 'pause') return; // Escape in the pause belongs to the Game
      // Going back to the pause must not let the same press close it as well.
      if (this.current !== 'menu') e.stopImmediatePropagation();
    }
    if (e.repeat && action === 'confirm') return;
    this.#navigate(action);
  }

  /* ----------------------------------------------------------------- hud */

  updateHud(state) { this.hud.update(state); }

  popup(text, kind = 'near', points = 0) { this.hud.popup(text, kind, points); }
}

function navItems(row) {
  if (!row) return [];
  return row.matches('[data-nav]') ? [row] : [...row.querySelectorAll('[data-nav]')];
}

function centreX(el) {
  const { left, width } = stageSpan(el);
  return left + width / 2;
}
