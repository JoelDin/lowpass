import { Game } from './core/Game.js';

const game = new Game({
  canvas: document.getElementById('view'),
  uiRoot: document.getElementById('ui'),
  params: new URLSearchParams(location.search),
});
// Handy in the console and used by the automated playtest.
window.lowpass = game;
game.load().catch((error) => {
  console.error(error);
  const box = document.createElement('pre');
  box.style.cssText = 'position:fixed;inset:auto 24px 24px;color:#ffd9c7;white-space:pre-wrap;font:14px monospace;z-index:99';
  box.textContent = `LOWPASS could not start.\n${error?.message ?? error}\n\nIt needs WebGL 2: update your browser or graphics driver.`;
  document.body.append(box);
});
