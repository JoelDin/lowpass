import { icon, key } from '../icons.js';

const pad = (label) => key(label, 'pad');
const word = (text) => `<em>${text}</em>`;
const ARROWS = {
  up: '<svg viewBox="0 0 12 12"><path d="M6 2 10.5 9h-9Z"/></svg>',
  down: '<svg viewBox="0 0 12 12"><path d="m6 10 4.5-7h-9Z"/></svg>',
  left: '<svg viewBox="0 0 12 12"><path d="m2 6 7-4.5v9Z"/></svg>',
  right: '<svg viewBox="0 0 12 12"><path d="M10 6 3 1.5v9Z"/></svg>',
};
const arrow = (name) => key(ARROWS[name]);

/** Rows of the table: [action, keyboard, mouse, gamepad]. */
const rows = (t) => [
  ['pitch', `${key('W')}${key('S')}${word(t('help.or'))}${arrow('up')}${arrow('down')}`, `${icon('mouseMove')}${word(t('help.move'))}`, `${icon('stick')}${word(t('help.leftStick'))}`],
  ['turn', `${key('A')}${key('D')}${word(t('help.or'))}${arrow('left')}${arrow('right')}`, `${icon('mouseMove')}${word(t('help.move'))}`, `${icon('stick')}${word(t('help.leftStick'))}`],
  ['boost', `${key(t('help.space'))}${word(t('help.or'))}${key(t('help.shift'))}`, `${icon('mouseLeft')}${word(t('help.left'))}`, `${pad('A')}${word(t('help.or'))}${pad('RT')}`],
  ['roll', `${key('Q')}${key('E')}${word(t('help.or'))}${arrow('left')}${arrow('right')}${word(t('help.twice'))}`, `${icon('mouseRight')}${word(t('help.right'))}`, `${pad('LB')}${pad('RB')}`],
  ['camera', key('C'), '', pad('Y')],
  ['pause', `${key(t('help.esc'))}${word(t('help.or'))}${key('P')}`, '', pad(t('help.start'))],
  ['restart', key('R'), '', ''],
  ['mute', key('M'), '', ''],
  ['fullscreen', key('F'), '', ''],
];

export default {
  html(ui) {
    const { t } = ui;
    const touch = ui.touch;
    return `
      <div class="sheet sheet-left help-sheet">
        <h1>${t('help.title')}</h1>
        <div class="scroll" tabindex="0" data-row data-nav data-first data-id="help" data-scroll>
          ${touch ? `
          <ul class="touch-help">
            <li>${icon('stick')}<b>${t('help.turn')}</b><span>${t('help.dragLeft')}</span></li>
            <li>${icon('boost')}<b>${t('help.boost')}</b><span>${t('help.touchBoost')}</span></li>
            <li>${icon('roll')}<b>${t('help.roll')}</b><span>${t('help.touchRoll')}</span></li>
            <li>${icon('pause')}<b>${t('help.pause')}</b><span>${t('help.touchPause')}</span></li>
          </ul>` : `
          <table class="controls">
            <thead><tr><th></th><th>${t('help.keyboard')}</th><th>${t('help.mouse')}</th><th>${t('help.gamepad')}</th></tr></thead>
            <tbody>${rows(t).map(([name, ...cells]) => `<tr><th>${t(`help.${name}`)}</th>${cells.map((c) => `<td><span>${c}</span></td>`).join('')}</tr>`).join('')}</tbody>
          </table>
          <p class="note">${t('help.mouseNote')}</p>`}
          <h2>${t('help.tips')}</h2>
          <div class="tips">
            ${[['tip1', 'zen'], ['tip2', 'radar'], ['tip3', 'roll']].map(([tip, name]) => `
            <div>${icon(name)}<b>${t(`help.${tip}`)}</b><p>${t(`help.${tip}Text`)}</p></div>`).join('')}
          </div>
        </div>
      </div>
      ${ui.hints(['back'])}`;
  },
};
