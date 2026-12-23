// Flight display. Everything sits at the edges and the centre stays clear.
//
// update() runs every frame, so each value is compared with the last one shown and the DOM is only
// touched when the visible result changes. Bars and pointers move with transforms.
import { formatDistance, formatNumber, speedUnit, speedValue } from './i18n.js';
import { icon, key } from './icons.js';

const TAPE_TOP = 120; // metres at the top of the altitude tape: the rim of the canyon
const MAX_POPUPS = 3;
const POPUP_TIME = 1500;
const BIOME_TIME = 3200;
const MERGE_TIME = 1200;
/** A roll shakes the missile off from this point of its approach. */
const ROLL_WINDOW = 0.45;

export class Hud {
  constructor(ui) {
    this.ui = ui;
    this.el = document.createElement('div');
    this.el.className = 'hud';
    this.el.hidden = true;
    ui.root.append(this.el);
    this.values = {}; // last state received
    this.popups = [];
    this.build();
  }

  build() {
    const { t } = this.ui;
    this.el.innerHTML = `
      <div class="hud-shade"></div>
      <div class="hud-danger"></div>
      <i class="hud-edge left"></i><i class="hud-edge right"></i>

      <div class="hud-score">
        <small>${t('hud.score')}</small>
        <b data-ref="score">0</b>
        <div class="chain" data-ref="chain">
          <span class="chain-mult" data-ref="multiplier">×1</span>
          <span class="chain-side"><span data-ref="chainPoints"></span><i class="line"><i data-ref="chainBar"></i></i></span>
        </div>
      </div>

      <div class="hud-top">
        <div class="hud-timer" data-ref="timer" hidden></div>
        <div class="alarm radar" data-ref="radar" hidden>
          ${icon('radar')}<b>${t('hud.radar')}</b><span>${t('hud.radarText')}</span><i class="line"><i data-ref="radarBar"></i></i>
        </div>
        <div class="alarm missile" data-ref="missile" hidden>
          ${icon('missile')}<b>${t('hud.missile')}</b>
          <span class="wait">${t('hud.missileWait')}</span>
          <span class="now">${t('hud.missileRoll')}<span class="for-keys">${key('Q')}${key('E')}</span><span class="for-pad">${key('LB', 'pad')}${key('RB', 'pad')}</span></span>
          <i class="line"><i data-ref="missileBar"></i></i>
        </div>
        <div class="popups" data-ref="popups"></div>
      </div>
      <div class="hud-biome" data-ref="biome" hidden></div>

      <div class="hud-distance">
        <b data-ref="distance">0 m</b>
        <span class="hud-best" data-ref="best"><i class="line"><i data-ref="bestBar"></i></i><span data-ref="bestText"></span></span>
        <span class="hud-coins" data-ref="coins" hidden>${icon('coin')}<span data-ref="coinCount">0</span></span>
        <span class="hud-fps" data-ref="fps" hidden></span>
      </div>
      <button id="touch-pause" class="touch-only" data-action="pause" aria-label="${t('hud.pause')}">${icon('pause')}</button>

      <div class="hud-altitude">
        <div class="tape">
          <i class="tape-rim"></i>${[0, 20, 40, 60, 80, 100].map((m) => `<i class="tick" style="bottom:${(m / TAPE_TOP) * 100}%"></i>`).join('')}
          <i class="tape-low"></i><i class="tape-pointer" data-ref="pointer"></i>
        </div>
        <div class="readout"><small>${t('hud.altitude')}</small><b data-ref="altitude">0</b><span>m</span></div>
        <div class="hull" data-ref="hull" aria-label="${t('hangar.hull')}"></div>
      </div>

      <div class="hud-speed">
        <div class="readout"><small>${t('hud.speed')}</small><b data-ref="speed">0</b><span data-ref="unit"></span></div>
        <div class="boost" data-ref="boost"><small>${t('hud.boost')}</small><span class="cells"><i data-ref="boostBar"></i></span></div>
        <div class="roll" data-ref="roll">${icon('roll')}<small>${t('hud.roll')}</small></div>
      </div>

      <button id="touch-roll" class="touch-only touch-button" tabindex="-1" aria-label="${t('hud.roll')}">${icon('roll')}</button>
      <button id="touch-boost" class="touch-only touch-button" tabindex="-1" aria-label="${t('hud.boost')}"><i data-ref="touchBar"></i>${icon('boost')}</button>`;
    this.refs = Object.fromEntries([...this.el.querySelectorAll('[data-ref]')].map((el) => [el.dataset.ref, el]));
    this.shown = {}; // what each element is displaying
    this.popups.length = 0;
  }

  setVisible(on) { this.el.hidden = !on; }

  /** New flight. */
  reset() {
    this.values = {};
    this.shown = {};
    for (const p of this.popups) p.el.remove();
    this.popups.length = 0;
    clearTimeout(this.biomeTimer);
    this.refs.biome.hidden = true;
    this.el.classList.remove('beaten');
  }

  /* ----------------------------------------------- write only on change */

  #text(ref, value) {
    if (this.shown[ref] === value) return false;
    this.shown[ref] = value;
    this.refs[ref].textContent = value;
    return true;
  }

  /** `value` 0..1, in steps too small to see. */
  #bar(ref, value) {
    const v = Math.round(Math.min(1, Math.max(0, value || 0)) * 400) / 400;
    if (this.shown[ref] === v) return;
    this.shown[ref] = v;
    this.refs[ref].style.transform = `scaleX(${v})`;
  }

  #flag(name, on, el = this.el) {
    if (this.shown[`.${name}`] === on) return false;
    this.shown[`.${name}`] = on;
    el.classList.toggle(name, on);
    return true;
  }

  #hidden(ref, hidden) {
    if (this.shown[`${ref}?`] === hidden) return;
    this.shown[`${ref}?`] = hidden;
    this.refs[ref].hidden = hidden;
  }

  /** Text of a number, made again only when the number changes. */
  #number(ref, n, format) {
    const id = `${ref}#`;
    if (this.shown[id] === n) return false;
    this.shown[id] = n;
    return this.#text(ref, format(n));
  }

  /* -------------------------------------------------------------- update */

  update(s) {
    const { refs, ui } = this;
    const { lang } = ui;
    const { units, showFps } = ui.save.data.settings;
    this.values = s;
    const plain = (n) => formatNumber(n, lang);

    this.#number('score', Math.floor(s.score), plain);
    const level = Math.floor(s.multiplier * 10) / 10;
    const rose = level > (this.shown['multiplier#'] ?? 1);
    if (this.#number('multiplier', level, (n) => `×${Number.isInteger(n) ? n : formatNumber(n, lang, 1)}`) && rose) {
      ui.animate(refs.multiplier, [{ transform: 'scale(1.35)' }, { transform: 'none' }], 260);
    }
    this.#flag('chaining', s.chainTimer > 0, refs.chain);
    if (s.chainTimer > 0) this.#number('chainPoints', Math.floor(s.chainPoints), (n) => `+${formatNumber(n, lang)}`);
    this.#bar('chainBar', s.chainTimer);
    this.#flag('fading', s.chainTimer > 0 && s.chainTimer < 0.28, refs.chain);

    // Distances change by the tenth of a kilometre, or by 10 m under one.
    const d = s.distance < 1000 ? Math.floor(s.distance / 10) * 10 : Math.floor(s.distance / 100) * 100;
    this.#number('distance', d, (n) => formatDistance(n, lang));
    this.#hidden('best', !(s.best > 0));
    if (s.best > 0) {
      const ratio = (s.bestIsDistance ? s.distance : s.score) / s.best;
      this.#bar('bestBar', ratio);
      const beaten = ratio >= 1;
      this.#flag('beaten', beaten);
      this.#number('bestText', beaten ? -1 : s.best, (n) => (n < 0 ? ui.t('hud.newBest').toUpperCase() : `${ui.t('hud.best').toUpperCase()} ${s.bestIsDistance ? formatDistance(n, lang) : formatNumber(n, lang)}`));
    }
    this.#hidden('coins', !s.coins);
    if (s.coins && this.#number('coinCount', s.coins, String)) {
      ui.animate(refs.coins, [{ transform: 'scale(1.25)' }, { transform: 'none' }], 220);
    }

    this.#number('speed', Math.round(speedValue(s.speed, units)), String);
    this.#text('unit', speedUnit(units));
    this.#bar('boostBar', s.boost);
    this.#bar('touchBar', s.boost);
    this.#flag('boosting', Boolean(s.boosting));
    this.#flag('empty', s.boost < 0.06, refs.boost);
    this.#flag('ready', Boolean(s.rollReady), refs.roll);

    this.#number('altitude', Math.round(s.altitude), String);
    const h = Math.round(Math.min(1.04, Math.max(0, s.altitude / TAPE_TOP)) * 250) / 250;
    if (this.shown.pointer !== h) {
      this.shown.pointer = h;
      refs.pointer.style.transform = `translateY(${-h * 100}%)`;
    }
    this.#flag('low', s.altitude < 8);

    this.#hull(s.hull, s.maxHull);
    this.#timer(s.timer);

    const missile = s.missile !== null && s.missile !== undefined;
    const radar = !missile && s.radar > 0.02;
    this.#hidden('radar', !radar);
    if (radar) this.#bar('radarBar', s.radar);
    this.#flag('urgent', s.radar > 0.5, refs.radar);
    this.#hidden('missile', !missile);
    if (missile) this.#bar('missileBar', 1 - s.missile);
    this.#flag('roll-now', missile && s.missile > ROLL_WINDOW, refs.missile);
    this.#flag('hunted', missile);

    const close = Math.round((s.proximity || 0) * 20) / 20;
    if (this.shown.proximity !== close) {
      this.shown.proximity = close;
      this.el.style.setProperty('--near', close);
    }

    this.#hidden('fps', !showFps);
    if (showFps) {
      const now = performance.now();
      if (!(now - this.fpsAt < 400)) {
        this.fpsAt = now;
        this.#text('fps', `${Math.round(s.fps)} ${ui.t('hud.fps')}`);
      }
    }
  }

  #hull(hull, max) {
    if (this.shown.hull === hull && this.shown.maxHull === max) return;
    const lost = this.shown.maxHull === max && hull < this.shown.hull;
    this.shown.hull = hull;
    this.shown.maxHull = max;
    this.refs.hull.innerHTML = Array.from({ length: max || 0 }, (_, i) => icon('jet', i < hull ? '' : 'lost')).join('');
    // With a single point from the start (Rockfall) the warning would never go away.
    this.#flag('last-hull', max > 1 && hull === 1);
    if (lost) this.ui.animate(this.refs.hull, [{ transform: 'translateX(-.5rem)' }, { transform: 'translateX(.4rem)' }, { transform: 'none' }], 300);
  }

  #timer(seconds) {
    const on = seconds !== null && seconds !== undefined;
    this.#hidden('timer', !on);
    if (!on) return;
    const before = this.shown['timer#'];
    this.#number('timer', Math.ceil(seconds * 10) / 10, (n) => n.toFixed(1));
    this.#flag('hurry', seconds < 5, this.refs.timer);
    if (before !== undefined && seconds - before > 0.5) {
      this.ui.animate(this.refs.timer, [{ transform: 'scale(1.3)' }, { transform: 'none' }], 320);
    }
  }

  /* -------------------------------------------------------------- popups */

  /**
   * Short message. The same text twice in a row adds up in one line, and there are never more than
   * three. 'biome' has its own place and stays longer.
   */
  popup(text, kind, points) {
    if (kind === 'biome') {
      this.#biome(text);
      return;
    }
    const now = performance.now();
    let p = this.popups.find((q) => q.text === text && now - q.at < MERGE_TIME);
    if (p) {
      p.count++;
      p.points += points || 0;
    } else {
      if (this.popups.length >= MAX_POPUPS) this.#removePopup(this.popups[0]);
      p = { text, count: 1, points: points || 0, el: document.createElement('div') };
      p.el.className = `popup ${kind}`;
      this.refs.popups.prepend(p.el);
      this.popups.push(p);
    }
    p.at = now;
    const { lang } = this.ui;
    const count = p.count > 1 ? `<i>×${p.count}</i>` : '';
    const won = p.points ? `<b>+${formatNumber(p.points, lang)}</b>` : '';
    p.el.innerHTML = `<span></span>${count}${won}`;
    p.el.firstChild.textContent = text;
    const big = kind === 'record' || points >= 1000 ? 1.5 : 1.28;
    this.ui.animate(p.el, [{ transform: `scale(${big})`, opacity: 0.2 }, { transform: 'scale(.97)', opacity: 1, offset: 0.55 }, { transform: 'none' }], 240, { easing: 'ease-out' });
    clearTimeout(p.timer);
    p.timer = setTimeout(() => this.#removePopup(p), kind === 'record' || kind === 'warning' ? POPUP_TIME * 1.4 : POPUP_TIME);
  }

  #removePopup(p) {
    clearTimeout(p.timer);
    this.popups = this.popups.filter((q) => q !== p);
    const out = this.ui.animate(p.el, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-.6rem)' }], 160, { easing: 'ease-in' });
    if (out) out.onfinish = () => p.el.remove();
    else p.el.remove();
  }

  #biome(text) {
    const el = this.refs.biome;
    el.innerHTML = '<i></i><b></b><i></i>';
    el.children[1].textContent = text;
    el.hidden = true;
    void el.offsetWidth; // start the CSS animation again
    el.hidden = false;
    clearTimeout(this.biomeTimer);
    this.biomeTimer = setTimeout(() => { el.hidden = true; }, BIOME_TIME);
  }
}
