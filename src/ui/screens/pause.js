import { formatDistance, formatNumber, localized } from '../i18n.js';
import { icon } from '../icons.js';

export default {
  html(ui) {
    const { t, lang, modes, data } = ui;
    const mode = modes.find((m) => m.id === data?.mode) ?? modes.find((m) => m.id === ui.save.data.lastMode) ?? modes[0];
    const { score, distance } = ui.hud.values;
    const item = (id, label, action, extra = '') =>
      `<button class="link" data-row data-nav data-id="${id}" data-action="${action}" ${extra}><span>${label}</span></button>`;
    return `
      <div class="pause-col">
        <p class="pause-mode">${icon(mode.id)}${localized(mode.name, lang)}</p>
        <h1>${t('pause.title')}</h1>
        <p class="pause-run"><b>${formatNumber(score ?? 0, lang)}</b><span>${formatDistance(distance ?? 0, lang)}</span></p>
        <nav>
          <button class="primary" data-row data-nav data-first data-id="resume" data-action="resume">${t('pause.resume')}${icon('boost')}</button>
          ${item('restart', t('pause.restart'), 'restart')}
          ${item('settings', t('menu.settings'), 'open', 'data-screen="settings"')}
          ${item('help', t('menu.help'), 'open', 'data-screen="help"')}
          ${item('quit', t('pause.quit'), 'menu')}
        </nav>
      </div>
      ${ui.hints(['select', 'move'])}`;
  },
};
