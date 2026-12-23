// The interface on its own, over a painted canyon and with an invented flight.
//   ?screen=menu|modes|hangar|settings|help|hud|pause|gameover|loading  &lang=es  &empty (new player)
//   &hud=race|radar|missile|danger|zen  &jet=2  &touch  &sky=snow
// The audio has its own page: dev/audio.html
import { MODES } from '../src/core/modes.js';
import { Save } from '../src/core/Save.js';
import { JETS as jets } from '../src/jets/catalog.js';
import { UI } from '../src/ui/UI.js';

const q = new URLSearchParams(location.search);

const memory = new Map();
const save = new Save({ jets, storage: { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) } });
if (q.has('lang')) save.set('language', q.get('lang'));
if (!q.has('empty')) {
  save.recordRun({ mode: 'endless', score: 184250, distance: 31420, coins: 60, topSpeed: 201, bestChain: 8200, time: 214 });
  save.recordRun({ mode: 'race', score: 42300, distance: 12890, coins: 22 });
  save.recordRun({ mode: 'daily', score: 96400, distance: 18200, coins: 31 });
}
if (q.has('jet')) save.set('selectedJet', jets[Number(q.get('jet'))].id);

/* ---------------------------------------------------------- background */

const canvas = document.getElementById('view');
const light = q.get('sky') === 'snow';
function paint() {
  const w = (canvas.width = innerWidth);
  const h = (canvas.height = innerHeight);
  const c = canvas.getContext('2d');
  const sky = c.createLinearGradient(0, 0, 0, h * 0.62);
  for (const [at, color] of light ? [[0, '#9cc4e4'], [1, '#f4f6f7']] : [[0, '#5d8fb8'], [0.6, '#e9c79c'], [1, '#f7dfb8']]) sky.addColorStop(at, color);
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  const layers = light ? ['#dfe8ef', '#c4d2de', '#a3b4c4', '#7f93a6'] : ['#c99a78', '#a86f54', '#7f4c3b', '#54332c'];
  layers.forEach((color, i) => {
    for (const side of [-1, 1]) {
      c.fillStyle = color;
      c.beginPath();
      const inner = w * (0.06 + i * 0.09);
      c.moveTo(w / 2 + side * inner * 0.7, h * (0.6 + i * 0.05));
      for (let k = 0; k <= 9; k++) {
        const x = inner + (w * 0.56 - inner) * (k / 9);
        c.lineTo(w / 2 + side * x, h * (0.56 - i * 0.02 - k * (0.045 + i * 0.008) - ((k * 7 + i * 5) % 4) * 0.014));
      }
      c.lineTo(w / 2 + side * w * 0.6, h);
      c.closePath();
      c.fill();
    }
  });
  const water = c.createLinearGradient(0, h * 0.6, 0, h);
  water.addColorStop(0, light ? '#c9dbe6' : '#e2b98d');
  water.addColorStop(1, light ? '#4d7690' : '#2f5a63');
  c.fillStyle = water;
  c.beginPath();
  c.moveTo(w * 0.46, h * 0.6);
  c.lineTo(w * 0.54, h * 0.6);
  c.lineTo(w * 1.02, h);
  c.lineTo(-w * 0.02, h);
  c.fill();
  // Where the jet would be.
  c.fillStyle = '#23303d';
  const x = w * ({ menu: 0.66, hangar: 0.33 }[ui.current] ?? 0.5);
  const y = h * 0.56;
  const s = w * 0.06;
  c.beginPath();
  for (const [px, py] of [[0, -0.25], [0.2, 0], [1.3, 0.32], [1.3, 0.4], [0.2, 0.28], [0, 0.4], [-0.2, 0.28], [-1.3, 0.4], [-1.3, 0.32], [-0.2, 0]]) c.lineTo(x + px * s, y + py * s);
  c.fill();
}
addEventListener('resize', () => paint());

/* ------------------------------------------------------------------ ui */

const ui = new UI({ root: document.getElementById('ui'), save, jets, modes: MODES });
if (q.has('touch')) dispatchEvent(new Event('touchstart'));
window.ui = ui;
window.save = save;
window.log = [];
for (const event of ['play', 'resume', 'restart', 'menu', 'pause', 'select-jet', 'preview-jet', 'setting', 'screen']) {
  ui.on(event, (payload) => window.log.push([event, payload]));
}
ui.on('screen', paint);
ui.on('play', ({ mode }) => fly(mode));
ui.on('restart', () => fly(state.mode));
ui.on('resume', () => ui.show('hud'));
ui.on('pause', () => ui.show('pause', { mode: state.mode }));
ui.on('menu', () => ui.show('menu'));

const state = {
  score: 48250, multiplier: 4.5, chainTimer: 0.7, chainPoints: 3480, speed: 131, altitude: 14, hull: 3, maxHull: 3,
  boost: 0.62, boosting: false, distance: 12460, best: 184250, bestIsDistance: false, timer: null, radar: 0, missile: null,
  proximity: 0.3, biome: 'mesa', coins: 7, mode: 'endless', fps: 60, rollReady: true,
};
const VARIANTS = {
  race: { mode: 'race', timer: 4.3, best: 12890, bestIsDistance: true },
  radar: { radar: 0.72, altitude: 134 },
  missile: { missile: 0.6, radar: 1, altitude: 96, boosting: true },
  danger: { hull: 1, altitude: 4, proximity: 1, boost: 0.03, multiplier: 1, chainTimer: 0 },
  zen: { mode: 'zen', maxHull: 0, hull: 0, best: 0, coins: 0, multiplier: 1, chainTimer: 0, proximity: 0 },
  beaten: { score: 190400, chainTimer: 0.2, boosting: true },
};
Object.assign(state, VARIANTS[q.get('hud')]);
if (q.has('fps')) save.set('showFps', true);

function fly(mode) {
  state.mode = mode;
  ui.show('hud', { mode });
}

const screen = q.get('screen') ?? 'menu';
const result = {
  mode: q.get('mode') ?? 'endless', seed: 3735928559, date: '2026-12-23', reason: q.get('reason') ?? 'crash', score: 212480, distance: 74870,
  time: 251, bestChain: 12640, bestMultiplier: 9.5, nearMisses: 48, bridges: 21, gates: 33, perfects: 9, coins: 27, topSpeed: 214,
};
if (screen === 'gameover') {
  if (q.has('worse')) Object.assign(result, { score: 24120, distance: 6320, bestChain: 900, topSpeed: 150, coins: 2 });
  ui.show('gameover', { ...result, ...save.recordRun(result) });
} else if (screen === 'loading') ui.show('loading');
else {
  if (screen === 'hud' || screen === 'pause') ui.updateHud(state);
  else ui.show('menu');
  if (screen !== 'menu') ui.show(screen, { mode: state.mode });
}

if (screen === 'hud') {
  const live = q.has('live'); // numbers that move, to judge the motion
  const start = performance.now();
  const frame = (now) => {
    const time = (now - start) / 1000;
    if (live) {
      state.score += 7;
      state.distance += state.speed / 60;
      state.speed = 140 + Math.sin(time) * 60;
      state.altitude = 45 + Math.sin(time * 0.7) * 44;
      state.boost = 0.5 + Math.sin(time * 0.9) * 0.5;
      state.chainTimer = 1 - (time % 3) / 3;
      state.proximity = Math.max(0, Math.sin(time * 1.3));
    }
    ui.updateHud(state);
    if (live) requestAnimationFrame(frame);
  };
  frame(start);
  if (!q.has('quiet')) {
    ui.popup(save.data.settings.language === 'es' ? 'Cañón de fuego' : 'Ember Canyon', 'biome');
    setTimeout(() => ui.popup('CLOSE', 'near', 80), 300);
    setTimeout(() => ui.popup('CLOSE', 'near', 95), 600);
    setTimeout(() => ui.popup('UNDER THE BRIDGE', 'bridge', 1350), 900);
  }
}
