import { localized } from '../i18n.js';
import { icon } from '../icons.js';

/** Density multiplier -> 0 to 3 pips. */
const level = (n) => (n <= 0 ? 0 : n <= 0.5 ? 1 : n <= 1.2 ? 2 : 3);
const pips = (n) => `<span class="pips">${[1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

export default {
  html(ui) {
    const { t, lang, save, modes } = ui;
    return `
      <header class="bar"><h1>${t('modes.title')}</h1></header>
      <div class="strips">
        ${modes.map((m, i) => {
          const best = save.bestOf(m.id);
          const hull = m.hull === true ? t('modes.hullJet') : m.hull ? `${icon('jet')}<b>×${m.hull}</b>` : t('modes.hullNone');
          return `
        <button class="strip" style="--i:${i}" data-row data-nav data-id="${m.id}" ${m.id === save.data.lastMode ? 'data-first' : ''} data-action="play" data-mode="${m.id}">
          <span class="strip-icon">${icon(m.id)}</span>
          <span class="strip-main"><b>${localized(m.name, lang)}</b><span>${localized(m.desc, lang)}</span></span>
          <span class="cell"><small>${t('modes.rocks')}</small>${pips(level(m.obstacles.rocks))}</span>
          ${m.obstacles.gates
            ? `<span class="cell"><small>${t('modes.gates')}</small>${pips(3)}</span>`
            : `<span class="cell"><small>${t('modes.structures')}</small>${pips(level(m.obstacles.structures))}</span>`}
          <span class="cell"><small>${t('modes.hull')}</small><span class="cell-hull">${hull}</span></span>
          <span class="cell cell-best"><small>${t(m.daily ? 'menu.today' : 'modes.best')}</small><b>${best ? ui.formatBest(m, best) : '–'}</b></span>
        </button>`;
        }).join('')}
      </div>
      ${ui.hints(['select', 'back'])}`;
  },
};
