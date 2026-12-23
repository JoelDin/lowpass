// Everything the menus need to know about the jets. Names come from Iberian and
// Mediterranean winds. Stats go from 1 to 5; the Game turns them into physics.
// `flame` ({ core, sheath }) recolours the afterburner of a jet or of a single livery.
// A livery is primary / secondary / accent + a pattern and a finish understood by paint.js.
export const JETS = [
  {
    id: 'brisa', name: 'Brisa', code: 'BR',
    tagline: { en: 'Light trainer. Forgiving, nimble, always up for a loop.', es: 'Entrenador ligero. Noble, ágil y siempre con ganas de jugar.' },
    unlock: { type: 'free', value: 0 },
    stats: { speed: 2, agility: 4, boost: 2, hull: 3 },
    liveries: [
      { id: 'academy', name: 'Academy', primary: '#f3f1ea', secondary: '#e2542b', accent: '#1d2b44', pattern: 'classic', finish: 'gloss', number: '07', wear: 0.35 },
      { id: 'limonada', name: 'Limonada', primary: '#f7c62f', secondary: '#1b1d22', accent: '#f4f2ea', pattern: 'racing', finish: 'gloss', number: '22', wear: 0.4 },
      { id: 'lagoon', name: 'Lagoon', primary: '#e9f3ef', secondary: '#0f8f98', accent: '#f2795a', pattern: 'wave', finish: 'gloss', number: '15', wear: 0.3 },
      { id: 'pixel-sun', name: 'Mosaico', primary: '#f0a03c', secondary: '#e6e0cf', accent: '#c2334d', pattern: 'mosaic', finish: 'satin', number: '31', wear: 0.35 },
    ],
  },
  {
    id: 'levante', name: 'Levante', code: 'LV',
    tagline: { en: 'Twin-tail fighter. Two big engines, no bad habits.', es: 'Caza bimotor de doble deriva. Dos motores enormes y ni una manía.' },
    unlock: { type: 'free', value: 0 },
    stats: { speed: 3, agility: 3, boost: 3, hull: 4 },
    liveries: [
      { id: 'tiburon', name: 'Tiburón', primary: '#8d99a4', secondary: '#5f6d7a', accent: '#c9302c', pattern: 'shark', finish: 'satin', number: '13', wear: 0.8 },
      { id: 'splinter', name: 'Splinter', primary: '#b7c3cc', secondary: '#4d6a86', accent: '#22344c', pattern: 'splinter', finish: 'matte', number: '41', wear: 0.6 },
      { id: 'ocaso', name: 'Ocaso', primary: '#2a1a4a', secondary: '#e0483e', accent: '#ffb545', pattern: 'sunset', finish: 'gloss', number: '88', wear: 0.3 },
      { id: 'marejada', name: 'Marejada', primary: '#16345c', secondary: '#1f86c4', accent: '#f4f6f4', pattern: 'chevron', finish: 'gloss', number: '02', wear: 0.35 },
    ],
  },
  {
    id: 'galerna', name: 'Galerna', code: 'GA',
    tagline: { en: 'Fifties muscle: a barrel, a big fan and polished metal.', es: 'Músculo de los cincuenta: un barril, una turbina y metal pulido.' },
    unlock: { type: 'score', value: 5000 },
    stats: { speed: 2, agility: 3, boost: 3, hull: 5 },
    liveries: [
      { id: 'cromo', name: 'Cromo', primary: '#c9cdd0', secondary: '#f0b429', accent: '#1c1f26', pattern: 'bare', finish: 'metal', number: '54', wear: 0.7 },
      { id: 'cereza', name: 'Cereza', primary: '#a8141f', secondary: '#f4eedd', accent: '#1a1a1e', pattern: 'racing', finish: 'gloss', number: '9', wear: 0.4 },
      { id: 'ajedrez', name: 'Ajedrez', primary: '#e8e4d8', secondary: '#1b1c20', accent: '#f2f0e8', pattern: 'checker', finish: 'gloss', number: '64', wear: 0.5 },
      { id: 'colmillos', name: 'Colmillos', primary: '#6d7a4c', secondary: '#4a5536', accent: '#e9a820', pattern: 'shark', finish: 'matte', number: '99', wear: 1 },
    ],
  },
  {
    id: 'tramontana', name: 'Tramontana', code: 'TR',
    tagline: { en: 'Canard delta. Rolls like it has nowhere else to be.', es: 'Ala delta con canards. Alabea como si no pesara.' },
    unlock: { type: 'score', value: 15000 },
    stats: { speed: 3, agility: 5, boost: 3, hull: 2 },
    liveries: [
      { id: 'glaciar', name: 'Glaciar', primary: '#e4edf2', secondary: '#7fb4cf', accent: '#0d5c8c', pattern: 'mosaic', finish: 'satin', number: '28', wear: 0.3 },
      { id: 'tigre', name: 'Avispa', primary: '#f2a71b', secondary: '#17181c', accent: '#f6efe0', pattern: 'chevron', finish: 'gloss', number: '77', wear: 0.35 },
      { id: 'esmeralda', name: 'Esmeralda', primary: '#0c4a3e', secondary: '#13a37f', accent: '#f4d35e', pattern: 'hex', finish: 'gloss', number: '05', wear: 0.3 },
      { id: 'gris', name: 'Niebla', primary: '#a9b4bb', secondary: '#7d8a93', accent: '#e85d2a', pattern: 'classic', finish: 'matte', number: '19', wear: 0.8 },
    ],
  },
  {
    id: 'siroco', name: 'Siroco', code: 'SI',
    tagline: { en: 'Swing-wing brute. The faster it goes, the further they fold.', es: 'Una bestia de ala variable: cuanto más corre, más se pliega.' },
    unlock: { type: 'distance', value: 60000 },
    stats: { speed: 4, agility: 2, boost: 4, hull: 4 },
    liveries: [
      { id: 'duna', name: 'Duna', primary: '#cda776', secondary: '#8a5a38', accent: '#4c3a2c', pattern: 'splinter', finish: 'matte', number: '36', wear: 1 },
      { id: 'medianoche', name: 'Medianoche', primary: '#131722', secondary: '#c4a052', accent: '#efe7d2', pattern: 'racing', finish: 'gloss', number: '12', wear: 0.35 },
      { id: 'brasa', name: 'Brasa', primary: '#3a0d18', secondary: '#c22f2b', accent: '#f7a13d', pattern: 'sunset', finish: 'gloss', number: '66', wear: 0.4 },
      { id: 'oceano', name: 'Océano', primary: '#5e7f93', secondary: '#dfe6e6', accent: '#e8b23a', pattern: 'classic', finish: 'satin', number: '40', wear: 0.7 },
    ],
  },
  {
    id: 'ostro', name: 'Ostro', code: 'OS',
    tagline: { en: 'Forward-swept experiment. Wants to turn before you do.', es: 'Experimento de ala en flecha invertida. Gira antes de que lo pienses.' },
    unlock: { type: 'score', value: 40000 },
    stats: { speed: 4, agility: 5, boost: 3, hull: 2 },
    liveries: [
      { id: 'prototipo', name: 'Prototipo', primary: '#f1f3f3', secondary: '#1f4fd1', accent: '#e3262e', pattern: 'chevron', finish: 'gloss', number: 'X9', ink: '#15181d', wear: 0.25 },
      { id: 'obsidiana', name: 'Obsidiana', primary: '#15161b', secondary: '#27d3f5', accent: '#ff3d81', pattern: 'neon', finish: 'satin', number: '03', wear: 0.2 },
      { id: 'magma', name: 'Magma', primary: '#24191b', secondary: '#e2401b', accent: '#ffc233', pattern: 'hex', finish: 'satin', number: '51', wear: 0.4 },
      { id: 'coral', name: 'Coral', primary: '#ff7a5c', secondary: '#fbe9d7', accent: '#175e6b', pattern: 'wave', finish: 'gloss', number: '18', wear: 0.25 },
    ],
  },
  {
    id: 'calima', name: 'Calima', code: 'CA',
    tagline: { en: 'All flat panels. The radar takes a moment to believe it.', es: 'Todo planos. El radar tarda un rato en creérselo.' },
    unlock: { type: 'coins', value: 1500 },
    stats: { speed: 4, agility: 4, boost: 4, hull: 3 },
    flame: { core: 0x6f7dff, sheath: 0x9a4dff },
    liveries: [
      { id: 'sombra', name: 'Sombra', primary: '#23262b', secondary: '#33383f', accent: '#8c949c', pattern: 'splinter', finish: 'matte', number: '00', glass: 0x9a6a1c, wear: 0.4 },
      { id: 'sintetico', name: 'Sintético', primary: '#1a1030', secondary: '#ff4fa0', accent: '#35e0ff', pattern: 'neon', finish: 'satin', number: '84', glass: 0xb04a8a, wear: 0.15, flame: { core: 0x35e0ff, sheath: 0xff3f9a } },
      { id: 'polar', name: 'Polar', primary: '#dfe5e8', secondary: '#9db0bb', accent: '#2b3a46', pattern: 'mosaic', finish: 'matte', number: '71', glass: 0x9a6a1c, wear: 0.3 },
    ],
  },
  {
    id: 'solano', name: 'Solano', code: 'SO',
    tagline: { en: 'Twin-pod racer built for one thing. Hold on.', es: 'Aparato de carreras de doble góndola, hecho para una sola cosa. Agárrate.' },
    unlock: { type: 'score', value: 120000 },
    stats: { speed: 5, agility: 4, boost: 5, hull: 2 },
    flame: { core: 0x7fd8ff, sheath: 0x2f7dff },
    liveries: [
      { id: 'gran-premio', name: 'Gran Premio', primary: '#f4f2ec', secondary: '#d81e2c', accent: '#12161f', pattern: 'racing', finish: 'gloss', number: '1', wear: 0.25 },
      { id: 'supernova', name: 'Supernova', primary: '#1c1247', secondary: '#e23a7a', accent: '#ffd06b', pattern: 'sunset', finish: 'gloss', number: '42', wear: 0.2, flame: { core: 0xffc06b, sheath: 0xff2f7a } },
      { id: 'turquesa', name: 'Turquesa', primary: '#10b3ad', secondary: '#f7f3e6', accent: '#ff6b2c', pattern: 'chevron', finish: 'gloss', number: '27', wear: 0.25 },
      { id: 'oro', name: 'Oro', primary: '#d8a63c', secondary: '#17181d', accent: '#f6efdc', pattern: 'bare', finish: 'metal', number: '100', wear: 0.4, flame: { core: 0x4f8cff, sheath: 0xff8a1c } },
    ],
  },
];
