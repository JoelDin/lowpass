import { formatDistance, formatNumber, localized } from '../i18n.js';
import { icon } from '../icons.js';

const STATS = ['speed', 'agility', 'boost', 'hull'];

const bars = (n) => {
  const cells = [1, 2, 3, 4, 5].map((i) => `<i style="--fill:${Math.min(1, Math.max(0, n - i + 1))};--n:${i}"></i>`);
  return `<span class="stat-bar">${cells.join('')}</span>`;
};

function lockText({ t, lang }, { type, value, target }) {
  const show = (n) => (type === 'distance' ? formatDistance(n, lang) : formatNumber(n, lang));
  return {
    goal: t(`unlock.${type}`, { n: show(target) }),
    now: t(type === 'coins' ? 'unlock.progressCoins' : 'unlock.progress', { n: show(value) }),
  };
}

function panel(ui) {
  const { t, lang, save, jets } = ui;
  const jet = jets[ui.hangarIndex];
  const lock = save.unlockState(jet);
  const liveryId = save.liveryOf(jet);
  const livery = jet.liveries.find((l) => l.id === liveryId);
  const text = lock.unlocked ? null : lockText(ui, lock);
  return `
    <div class="hangar-pick" data-row>
      <button class="step" data-nav data-id="prev" data-action="jet" data-step="-1" aria-label="${t('hangar.prev')}">${icon('prev')}</button>
      <span class="dots">${jets.map((j, i) => `<i class="${i === ui.hangarIndex ? 'on' : ''} ${save.isUnlocked(j.id) ? '' : 'shut'}"></i>`).join('')}</span>
      <button class="step" data-nav data-id="next" data-action="jet" data-step="1" aria-label="${t('hangar.next')}">${icon('next')}</button>
    </div>
    <div class="hangar-name">
      <span class="tail">${ui.tailNumber(jet, livery)}</span>
      <h2>${jet.name}</h2>
      <p>${localized(jet.tagline, lang)}</p>
    </div>
    <dl class="stats">
      ${STATS.map((s) => `<div><dt>${t(`hangar.${s}`)}</dt><dd aria-label="${jet.stats[s]}/5">${bars(jet.stats[s])}</dd></div>`).join('')}
    </dl>
    <div class="liveries">
      <h3>${t('hangar.livery')}<b>${localized(livery?.name, lang)}</b></h3>
      <div class="swatches" data-row data-livery>
        ${jet.liveries.map((l) => `
        <button class="swatch ${l.id === liveryId ? 'on' : ''}" data-nav data-id="livery-${l.id}" data-action="livery" data-livery-id="${l.id}"
          style="--a:${css(l.primary)};--b:${css(l.secondary)};--c:${css(l.accent)}" aria-label="${localized(l.name, lang)}" aria-pressed="${l.id === liveryId}"><i></i></button>`).join('')}
      </div>
    </div>
    ${text ? `
    <div class="lock">
      ${icon('lock')}
      <div><b>${text.goal}</b><span>${text.now}</span><span class="lock-bar"><i style="transform:scaleX(${lock.progress})"></i></span></div>
    </div>` : `
    <button class="primary" data-row data-nav data-first data-id="fly" data-action="play" data-mode="${save.data.lastMode}">${t('hangar.fly')}${icon('boost')}</button>`}`;
}

/** Livery colours may be CSS strings or 0xrrggbb numbers. */
const css = (c) => (typeof c === 'number' ? `#${c.toString(16).padStart(6, '0')}` : c);

export default {
  html: (ui) => `
    <h1 class="screen-title">${ui.t('hangar.title')}</h1>
    <aside class="sheet sheet-right hangar-panel">${panel(ui)}</aside>
    ${ui.hints(['change', 'select', 'back'])}`,

  enter(ui) {
    const index = ui.jets.findIndex((j) => j.id === (ui.data?.jet ?? ui.save.selection.jet));
    ui.hangarIndex = Math.max(0, index);
  },

  after(ui) {
    this.preview(ui); // the jet shown may not be the equipped one (just unlocked, for example)
  },

  leave: (ui) => ui.equip(),

  /** Left and right change the jet, or the livery when the focus is on them. */
  onNav(ui, action, active) {
    if (action !== 'left' && action !== 'right') return false;
    const dir = action === 'left' ? -1 : 1;
    if (!active?.closest('[data-livery]')) this.step(ui, dir);
    else {
      const next = dir < 0 ? active.previousElementSibling : active.nextElementSibling;
      if (next) {
        next.focus();
        ui.emit('ui-sound', { kind: 'uiMove' });
        this.livery(ui, next.dataset.liveryId);
      }
    }
    return true;
  },

  step(ui, step) {
    ui.hangarIndex = (ui.hangarIndex + step + ui.jets.length) % ui.jets.length;
    // Looking at a jet you own is choosing it. Locked ones are only shown.
    const jet = ui.jets[ui.hangarIndex];
    if (ui.save.isUnlocked(jet.id)) ui.save.set('selectedJet', jet.id);
    ui.emit('ui-sound', { kind: 'uiMove' });
    this.refresh(ui, step);
  },

  livery(ui, id) {
    ui.save.set(`liveries.${ui.jets[ui.hangarIndex].id}`, id);
    this.refresh(ui, 0);
  },

  refresh(ui, step) {
    const box = ui.element.querySelector('.hangar-panel');
    const focused = ui.active?.dataset.id;
    box.innerHTML = panel(ui);
    ui.focusId(focused) || ui.focusFirst();
    if (step) {
      ui.animate(box.querySelector('.hangar-name'), [{ transform: `translateX(${step * 1.6}rem)`, opacity: 0 }, { transform: 'none', opacity: 1 }], 260);
      box.querySelector('.stats').classList.add('grow');
    }
    this.preview(ui);
  },

  preview(ui) {
    const jet = ui.jets[ui.hangarIndex];
    ui.emit('preview-jet', { jet: jet.id, livery: ui.save.liveryOf(jet) });
  },
};
