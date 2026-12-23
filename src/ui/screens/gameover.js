import { formatDay, formatDistance, formatNumber, formatSpeed, formatTime, localized } from '../i18n.js';
import { icon, key } from '../icons.js';

const COUNT_TIME = 1100;

export default {
  html(ui) {
    const { t, lang, modes, jets, save } = ui;
    const r = ui.data ?? {};
    const mode = modes.find((m) => m.id === r.mode) ?? modes[0];
    const records = new Set(r.newRecords);
    const byDistance = mode.best === 'distance'; // what this mode is about goes big
    const n = (v) => formatNumber(v ?? 0, lang);
    const main = byDistance
      ? { label: t('gameover.distance'), value: r.distance ?? 0, record: records.has('distance') }
      : { label: t('gameover.score'), value: r.score ?? 0, record: records.has('score') };
    const best = save.bestOf(mode.id);
    const stats = [
      byDistance ? ['score', n(r.score), records.has('score')] : ['distance', formatDistance(r.distance ?? 0, lang), records.has('distance')],
      ['chain', n(r.bestChain), records.has('bestChain')],
      ['multiplier', `×${formatNumber(Math.floor((r.bestMultiplier ?? 1) * 10) / 10, lang, 1)}`],
      ['nearMisses', n(r.nearMisses)],
      mode.obstacles.gates ? ['gates', n(r.gates)] : ['bridges', n(r.bridges)],
      ['topSpeed', formatSpeed(r.topSpeed ?? 0, save.data.settings.units, lang), records.has('topSpeed')],
      ['time.label', formatTime(r.time ?? 0)],
      ['coins', n(r.coins)],
    ];
    const unlocked = (r.unlocked ?? []).map((id) => jets.find((j) => j.id === id)).filter(Boolean);
    return `
      <div class="sheet sheet-left report">
        <header>
          <span class="report-mode">${icon(mode.id)}${localized(mode.name, lang)}</span>
          <span>${mode.daily && r.date ? `${formatDay(r.date, lang)} · ` : ''}#${(Number(r.seed) >>> 0).toString(16).toUpperCase().padStart(8, '0')}</span>
        </header>
        <p class="report-reason">${t(r.reason === 'time' ? 'gameover.time' : 'gameover.crash')}</p>
        <div class="report-score">
          <small>${main.label}</small>
          <b data-count="${main.value}" data-unit="${byDistance ? 'distance' : 'score'}">${this.show(ui, main.value, byDistance)}</b>
          ${main.record
            ? `<span class="stamp">${t('gameover.newBest')}</span>`
            : best ? `<span class="to-beat">${t('gameover.toBeat', { n: ui.formatBest(mode, best) })}</span>` : ''}
        </div>
        <dl class="report-stats">
          ${stats.map(([name, value, record]) => `<div class="${record ? 'record' : ''}"><dt>${t(`gameover.${name}`)}</dt><dd>${value}</dd></div>`).join('')}
        </dl>
        ${unlocked.length ? `
        <button class="unlocked" data-row data-nav data-id="unlocked" data-action="hangar" data-jet="${unlocked[0].id}">
          ${icon('jet')}<span><small>${t('gameover.unlocked')}</small><b>${unlocked.map((j) => j.name).join(' + ')}</b></span>${icon('next')}
        </button>` : ''}
        <div class="report-actions">
          <button class="primary" data-row data-nav data-first data-id="again" data-action="restart">${t('gameover.again')}${key('R')}</button>
          <div data-row>
            <button class="small" data-nav data-id="modes" data-action="leave-to" data-screen="modes">${t('gameover.modes')}</button>
            <button class="small" data-nav data-id="hangar" data-action="leave-to" data-screen="hangar">${t('gameover.hangar')}</button>
            <button class="small" data-nav data-id="menu" data-action="menu">${t('gameover.menu')}</button>
          </div>
        </div>
      </div>`;
  },

  show: ({ lang }, value, byDistance) => (byDistance ? formatDistance(value, lang) : formatNumber(Math.floor(value), lang)),

  after(ui) {
    const el = ui.element.querySelector('[data-count]');
    const target = Number(el.dataset.count);
    const byDistance = el.dataset.unit === 'distance';
    if (ui.reducedMotion || !target || ui.rebuilding) return;
    const start = performance.now();
    const tick = (now) => {
      const x = Math.min(1, Math.max(0, (now - start) / COUNT_TIME));
      el.textContent = this.show(ui, target * (1 - (1 - x) ** 4), byDistance);
      if (x < 1 && el.isConnected) requestAnimationFrame(tick);
      else el.closest('.report-score').classList.add('done');
    };
    tick(start);
  },
};
