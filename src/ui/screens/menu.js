import { version } from '../../../package.json';
import { localized } from '../i18n.js';
import { icon } from '../icons.js';
import { logo } from '../logo.js';

const LINKS = ['modes', 'hangar', 'settings', 'help'];

export default {
  html(ui) {
    const { t, lang, save, modes } = ui;
    const mode = modes.find((m) => m.id === save.data.lastMode) ?? modes[0];
    const { jet: jetId, livery: liveryId } = save.selection;
    const jet = ui.jets.find((j) => j.id === jetId);
    const livery = jet?.liveries.find((l) => l.id === liveryId);
    return `
      <div class="menu-top">
        ${logo()}
        <nav class="menu-nav">
          <button class="fly" data-row data-nav data-first data-id="fly" data-action="play" data-mode="${mode.id}">
            <span class="fly-label">${t('menu.fly')}</span>
            <span class="fly-mode">${icon(mode.id)}${localized(mode.name, lang)}</span>
            ${icon('boost', 'fly-arrows')}
          </button>
          ${LINKS.map((name) => `
          <button class="link" data-row data-nav data-id="${name}" data-action="open" data-screen="${name}"><span>${t(`menu.${name}`)}</span></button>`).join('')}
        </nav>
      </div>
      ${jet ? `
      <div class="menu-jet">
        <b>${jet.name}</b><span>${ui.tailNumber(jet, livery)}${livery ? ` · ${localized(livery.name, lang)}` : ''}</span>
      </div>` : ''}
      <div class="logbook">
        <h2>${t('menu.logbook')}<small>v${version}</small></h2>
        <div class="logbook-row" data-row>
          ${modes.map((m) => {
            const best = save.bestOf(m.id);
            return `
          <button class="log" data-nav data-id="log-${m.id}" data-action="play" data-mode="${m.id}">
            ${icon(m.id)}
            <span class="log-name">${localized(m.name, lang)}</span>
            <span class="log-best${best ? '' : ' none'}">${best ? ui.formatBest(m, best) : t('menu.noRecord')}</span>
          </button>`;
          }).join('')}
        </div>
      </div>`;
  },
};
