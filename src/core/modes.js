// Game modes. `obstacles` are density multipliers for the spawner.
export const MODES = [
  {
    id: 'endless', icon: '∞',
    name: { en: 'Endless', es: 'Infinito' },
    desc: { en: 'Fly as far as you can. It never stops getting faster.', es: 'Llega lo más lejos que puedas. Cada vez va más rápido.' },
    obstacles: { rocks: 1, structures: 1, gates: 0, pickups: 1 }, hull: true, radar: true, best: 'score',
  },
  {
    id: 'race', icon: '⏱',
    name: { en: 'Time Rush', es: 'Contrarreloj' },
    desc: { en: 'The clock is running. Every gate gives you more seconds.', es: 'El reloj no para. Cada puerta te da más segundos.' },
    obstacles: { rocks: 0.35, structures: 0.6, gates: 1, pickups: 0.6 }, hull: true, radar: true, timer: 20, best: 'distance',
  },
  {
    id: 'rockfall', icon: '☄',
    name: { en: 'Rockfall', es: 'Avalancha' },
    desc: { en: 'The mountains are coming down. Only one hull point.', es: 'Las montañas se vienen abajo. Solo un punto de casco.' },
    obstacles: { rocks: 3, structures: 0.35, gates: 0, pickups: 0.8 }, hull: 1, radar: true, best: 'score',
  },
  {
    id: 'daily', icon: '☀',
    name: { en: 'Daily Canyon', es: 'Cañón del día' },
    desc: { en: 'One canyon a day, the same for everybody.', es: 'Un cañón al día, el mismo para todo el mundo.' },
    obstacles: { rocks: 1, structures: 1.2, gates: 0, pickups: 1 }, hull: true, radar: true, daily: true, best: 'score',
  },
  {
    id: 'zen', icon: '☯',
    name: { en: 'Zen', es: 'Zen' },
    desc: { en: 'No damage, no clock, no radar. Just fly.', es: 'Sin daños, sin reloj, sin radar. Solo volar.' },
    obstacles: { rocks: 0, structures: 0.7, gates: 0, pickups: 0.5 }, hull: false, radar: false, best: 'distance',
  },
];
export const modeById = (id) => MODES.find((m) => m.id === id) || MODES[0];
