import { LANGUAGES, formatNumber } from '../i18n.js';
import { stageSpan, toStage } from '../../core/stage.js';

const slider = (key, min = 0, max = 1) => ({ key, type: 'slider', min, max });
const toggle = (key) => ({ key, type: 'toggle' });
const choice = (key, options) => ({ key, type: 'choice', options });

const GROUPS = [
  ['sound', [slider('master'), slider('music'), slider('sfx')]],
  ['flight', [slider('sensitivity', 0.5, 1.5), toggle('invertY'), toggle('mouse'), choice('units', ['kmh', 'kt'])]],
  ['picture', [choice('quality', ['auto', 'low', 'medium', 'high']), slider('shake'), toggle('fullscreen'), toggle('showFps')]],
  ['general', [choice('language', LANGUAGES.map((l) => l.id)), { key: 'erase', type: 'erase' }]],
];
const ITEMS = new Map(GROUPS.flatMap(([, items]) => items).map((item) => [item.key, item]));

const optionName = (t, key, option) => (key === 'language' ? LANGUAGES.find((l) => l.id === option).name : t(`option.${option}`));

function control(ui, item) {
  const { t, lang, save } = ui;
  const { key, type } = item;
  const value = save.data.settings[key];
  const label = t(`settings.${key}`);
  if (type === 'slider') {
    const fill = (value - item.min) / (item.max - item.min);
    return `<span class="slider" role="slider" tabindex="0" data-nav data-adjust data-id="${key}" data-setting="${key}" aria-label="${label}"
      aria-valuemin="${item.min}" aria-valuemax="${item.max}" aria-valuenow="${value}" style="--v:${fill}"><i></i><b>${formatNumber(value * 100, lang)}%</b></span>`;
  }
  if (type === 'toggle') {
    return `<button class="toggle" role="switch" aria-checked="${value}" data-nav data-adjust data-id="${key}" data-setting="${key}" data-action="toggle" aria-label="${label}">
      <b>${t(value ? 'option.on' : 'option.off')}</b><i></i></button>`;
  }
  if (type === 'choice') {
    return `<span class="choice" role="radiogroup" tabindex="0" data-nav data-adjust data-id="${key}" data-setting="${key}" aria-label="${label}">
      ${item.options.map((o) => `<span role="radio" aria-checked="${o === value}" data-option="${o}">${optionName(t, key, o)}</span>`).join('')}</span>`;
  }
  const state = ui.eraseState ?? 'idle';
  return `<button class="erase ${state}" data-nav data-id="erase" data-action="erase">${t({ idle: 'settings.eraseButton', sure: 'settings.eraseConfirm', done: 'settings.erased' }[state])}</button>`;
}

export default {
  html: (ui) => `
    <div class="sheet sheet-left settings-sheet">
      <h1>${ui.t('settings.title')}</h1>
      <div class="scroll settings-groups">
        ${GROUPS.map(([name, items]) => `
        <section><h2>${ui.t(`settings.${name}`)}</h2>
          ${items.map((item) => `<div class="setting" data-row data-item="${item.key}"><span class="setting-name">${ui.t(`settings.${item.key}`)}</span>${control(ui, item)}</div>`).join('')}
        </section>`).join('')}
      </div>
    </div>
    ${ui.hints(['move', 'change', 'back'])}`,

  enter(ui) { ui.eraseState = 'idle'; },

  /** Arrow keys on a control. */
  adjust(ui, el, dir) {
    const key = el.dataset.setting;
    const item = ITEMS.get(key);
    const value = ui.save.data.settings[key];
    if (item.type === 'toggle') this.apply(ui, key, !value);
    else if (item.type === 'choice') {
      const { options } = item;
      this.apply(ui, key, options[(options.indexOf(value) + dir + options.length) % options.length]);
    } else this.apply(ui, key, Math.round((value + dir * 0.05) * 20) / 20);
  },

  apply(ui, key, value) {
    if (ui.save.data.settings[key] === value) return;
    ui.setSetting(key, value);
    ui.emit('ui-sound', { kind: 'uiMove' });
  },

  /** Repaint one row in place, or everything after a change of language. */
  refresh(ui, key) {
    const item = ITEMS.get(key);
    const row = ui.element.querySelector(`[data-item="${key}"]`);
    if (!item || !row) return;
    const old = row.querySelector('[data-nav]');
    if (item.type === 'slider') { // keep the element: it may be capturing the pointer
      const value = ui.save.data.settings[key];
      old.style.setProperty('--v', (value - item.min) / (item.max - item.min));
      old.setAttribute('aria-valuenow', value);
      old.querySelector('b').textContent = `${formatNumber(value * 100, ui.lang)}%`;
      return;
    }
    const hadFocus = document.activeElement === old;
    old.outerHTML = control(ui, item);
    if (hadFocus) ui.focusId(key);
  },

  erase(ui) {
    if (ui.eraseState === 'sure') {
      ui.save.resetProgress();
      ui.equip();
      ui.eraseState = 'done';
    } else ui.eraseState = 'sure';
    this.refresh(ui, 'erase');
  },

  /** Drag a slider or pick an option. */
  pointer(ui, event) {
    const option = event.target.closest('[data-option]');
    if (option && event.type === 'pointerdown') {
      this.apply(ui, option.closest('[data-setting]').dataset.setting, option.dataset.option);
      return;
    }
    const el = event.target.closest('.slider');
    if (!el || (event.type === 'pointermove' && !el.hasPointerCapture(event.pointerId))) return;
    if (event.type === 'pointerdown') el.setPointerCapture(event.pointerId);
    const { min, max } = ITEMS.get(el.dataset.setting);
    const box = stageSpan(el.querySelector('i'));
    const x = Math.min(1, Math.max(0, (toStage(event.clientX, event.clientY).x - box.left) / box.width));
    const value = Math.round((min + x * (max - min)) * 20) / 20;
    if (value !== ui.save.data.settings[el.dataset.setting]) ui.setSetting(el.dataset.setting, value);
  },
};
