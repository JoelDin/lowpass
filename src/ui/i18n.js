// Every text of the interface, in English and Spanish, and number formatting for both.
// (Mode, jet and biome names live with their data as { en, es }.)

export const LANGUAGES = [{ id: 'en', name: 'English' }, { id: 'es', name: 'Español' }];

export const STRINGS = {
  en: {
    'loading.text': 'Carving the canyon',
    'loading.tip': 'Fly low. Don’t blink.',

    'menu.fly': 'Fly',
    'menu.modes': 'Modes',
    'menu.hangar': 'Hangar',
    'menu.settings': 'Settings',
    'menu.help': 'Controls',
    'menu.logbook': 'Logbook',
    'menu.noRecord': 'Not flown yet',
    'menu.today': 'Today',

    'hint.select': 'Select',
    'hint.back': 'Back',
    'hint.change': 'Change',
    'hint.move': 'Move',

    'modes.title': 'Choose your flight',
    'modes.rocks': 'Rocks',
    'modes.structures': 'Bridges',
    'modes.gates': 'Gates',
    'modes.hull': 'Hull',
    'modes.best': 'Best',
    'modes.hullJet': 'By jet',
    'modes.hullNone': 'No damage',

    'hangar.title': 'Hangar',
    'hangar.prev': 'Previous jet',
    'hangar.next': 'Next jet',
    'hangar.fly': 'Fly',
    'hangar.locked': 'Locked',
    'hangar.livery': 'Livery',
    'hangar.speed': 'Speed',
    'hangar.agility': 'Agility',
    'hangar.boost': 'Boost',
    'hangar.hull': 'Hull',
    'unlock.score': 'Score {n} in one flight',
    'unlock.distance': 'Fly {n} without crashing out',
    'unlock.coins': 'Collect {n} coins in total',
    'unlock.progress': 'Best so far: {n}',
    'unlock.progressCoins': 'You have {n}',

    'settings.title': 'Settings',
    'settings.sound': 'Sound',
    'settings.flight': 'Flight',
    'settings.picture': 'Picture',
    'settings.general': 'General',
    'settings.master': 'Volume',
    'settings.music': 'Music',
    'settings.sfx': 'Effects',
    'settings.sensitivity': 'Sensitivity',
    'settings.invertY': 'Invert climb and dive',
    'settings.mouse': 'Fly with the mouse',
    'settings.units': 'Speed units',
    'settings.quality': 'Quality',
    'settings.shake': 'Camera shake',
    'settings.fullscreen': 'Full screen',
    'settings.showFps': 'Show frame rate',
    'settings.language': 'Language',
    'settings.erase': 'Erase records and jets',
    'settings.eraseButton': 'Erase',
    'settings.eraseConfirm': 'Sure? Press again',
    'settings.erased': 'Erased',
    'option.auto': 'Auto',
    'option.low': 'Low',
    'option.medium': 'Medium',
    'option.high': 'High',
    'option.kmh': 'km/h',
    'option.kt': 'Knots',
    'option.on': 'On',
    'option.off': 'Off',

    'help.title': 'Controls',
    'help.keyboard': 'Keyboard',
    'help.mouse': 'Mouse',
    'help.gamepad': 'Gamepad',
    'help.touch': 'Touch',
    'help.pitch': 'Climb and dive',
    'help.turn': 'Bank and turn',
    'help.boost': 'Boost',
    'help.roll': 'Barrel roll',
    'help.camera': 'Camera',
    'help.pause': 'Pause',
    'help.restart': 'Start again',
    'help.mute': 'Mute',
    'help.fullscreen': 'Full screen',
    'help.space': 'Space',
    'help.shift': 'Shift',
    'help.esc': 'Esc',
    'help.start': 'Start',
    'help.leftStick': 'Left stick',
    'help.move': 'Move',
    'help.left': 'Left',
    'help.right': 'Right',
    'help.twice': 'twice',
    'help.or': 'or',
    'help.dragLeft': 'Drag on the left half',
    'help.touchBoost': 'Hold the boost button',
    'help.touchRoll': 'Tap the roll button',
    'help.touchPause': 'Pause button, top right',
    'help.mouseNote': 'Turn on “Fly with the mouse” in Settings',
    'help.tips': 'Before you go',
    'help.tip1': 'Low and close pays',
    'help.tip1Text': 'Skimming rock and water fills the boost and keeps your chain alive.',
    'help.tip2': 'Stay under the rim',
    'help.tip2Text': 'Climb out of the canyon and the radar locks on. Then comes the missile.',
    'help.tip3': 'Roll out of trouble',
    'help.tip3Text': 'A barrel roll knocks falling rocks aside and shakes off missiles.',

    'pause.title': 'Paused',
    'pause.resume': 'Resume',
    'pause.restart': 'Start again',
    'pause.quit': 'Quit to menu',

    'gameover.crash': 'Aircraft lost',
    'gameover.time': 'Out of time',
    'gameover.score': 'Score',
    'gameover.distance': 'Distance',
    'gameover.time.label': 'Flight time',
    'gameover.chain': 'Best chain',
    'gameover.multiplier': 'Top multiplier',
    'gameover.nearMisses': 'Near misses',
    'gameover.bridges': 'Bridges',
    'gameover.gates': 'Gates',
    'gameover.coins': 'Coins',
    'gameover.topSpeed': 'Top speed',
    'gameover.newBest': 'New best',
    'gameover.toBeat': 'To beat: {n}',
    'gameover.unlocked': 'New jet in the hangar',
    'gameover.again': 'Fly again',
    'gameover.menu': 'Menu',
    'gameover.hangar': 'Hangar',
    'gameover.modes': 'Modes',

    'hud.score': 'Score',
    'hud.best': 'Best',
    'hud.newBest': 'New best',
    'hud.speed': 'Speed',
    'hud.altitude': 'Altitude',
    'hud.boost': 'Boost',
    'hud.roll': 'Roll',
    'hud.radar': 'Radar',
    'hud.radarText': 'Get below the rim',
    'hud.missile': 'Missile',
    'hud.missileWait': 'Get ready to roll',
    'hud.missileRoll': 'Roll now',
    'hud.pause': 'Pause',
    'hud.fps': 'fps',
  },

  es: {
    'loading.text': 'Excavando el cañón',
    'loading.tip': 'Vuela bajo. No parpadees.',

    'menu.fly': 'Volar',
    'menu.modes': 'Modos',
    'menu.hangar': 'Hangar',
    'menu.settings': 'Ajustes',
    'menu.help': 'Controles',
    'menu.logbook': 'Cuaderno de vuelo',
    'menu.noRecord': 'Sin estrenar',
    'menu.today': 'Hoy',

    'hint.select': 'Elegir',
    'hint.back': 'Volver',
    'hint.change': 'Cambiar',
    'hint.move': 'Moverse',

    'modes.title': 'Elige tu vuelo',
    'modes.rocks': 'Rocas',
    'modes.structures': 'Puentes',
    'modes.gates': 'Puertas',
    'modes.hull': 'Casco',
    'modes.best': 'Récord',
    'modes.hullJet': 'Según avión',
    'modes.hullNone': 'Sin daños',

    'hangar.title': 'Hangar',
    'hangar.prev': 'Avión anterior',
    'hangar.next': 'Avión siguiente',
    'hangar.fly': 'Volar',
    'hangar.locked': 'Bloqueado',
    'hangar.livery': 'Pintura',
    'hangar.speed': 'Velocidad',
    'hangar.agility': 'Agilidad',
    'hangar.boost': 'Turbo',
    'hangar.hull': 'Casco',
    'unlock.score': 'Haz {n} puntos en un vuelo',
    'unlock.distance': 'Recorre {n} en un solo vuelo',
    'unlock.coins': 'Reúne {n} monedas en total',
    'unlock.progress': 'Tu mejor marca: {n}',
    'unlock.progressCoins': 'Tienes {n}',

    'settings.title': 'Ajustes',
    'settings.sound': 'Sonido',
    'settings.flight': 'Vuelo',
    'settings.picture': 'Imagen',
    'settings.general': 'General',
    'settings.master': 'Volumen',
    'settings.music': 'Música',
    'settings.sfx': 'Efectos',
    'settings.sensitivity': 'Sensibilidad',
    'settings.invertY': 'Invertir subir y bajar',
    'settings.mouse': 'Pilotar con el ratón',
    'settings.units': 'Unidad de velocidad',
    'settings.quality': 'Calidad',
    'settings.shake': 'Vibración de cámara',
    'settings.fullscreen': 'Pantalla completa',
    'settings.showFps': 'Mostrar los FPS',
    'settings.language': 'Idioma',
    'settings.erase': 'Borrar récords y aviones',
    'settings.eraseButton': 'Borrar',
    'settings.eraseConfirm': '¿Seguro? Pulsa otra vez',
    'settings.erased': 'Borrado',
    'option.auto': 'Auto',
    'option.low': 'Baja',
    'option.medium': 'Media',
    'option.high': 'Alta',
    'option.kmh': 'km/h',
    'option.kt': 'Nudos',
    'option.on': 'Sí',
    'option.off': 'No',

    'help.title': 'Controles',
    'help.keyboard': 'Teclado',
    'help.mouse': 'Ratón',
    'help.gamepad': 'Mando',
    'help.touch': 'Pantalla táctil',
    'help.pitch': 'Subir y bajar',
    'help.turn': 'Ladear y girar',
    'help.boost': 'Turbo',
    'help.roll': 'Tonel',
    'help.camera': 'Cámara',
    'help.pause': 'Pausa',
    'help.restart': 'Empezar de nuevo',
    'help.mute': 'Silenciar',
    'help.fullscreen': 'Pantalla completa',
    'help.space': 'Espacio',
    'help.shift': 'Mayús',
    'help.esc': 'Esc',
    'help.start': 'Start',
    'help.leftStick': 'Palanca izquierda',
    'help.move': 'Mover',
    'help.left': 'Izquierdo',
    'help.right': 'Derecho',
    'help.twice': 'dos veces',
    'help.or': 'o',
    'help.dragLeft': 'Arrastra en la mitad izquierda',
    'help.touchBoost': 'Mantén pulsado el botón de turbo',
    'help.touchRoll': 'Toca el botón de tonel',
    'help.touchPause': 'Botón de pausa, arriba a la derecha',
    'help.mouseNote': 'Activa «Pilotar con el ratón» en Ajustes',
    'help.tips': 'Antes de despegar',
    'help.tip1': 'Bajo y cerca da premio',
    'help.tip1Text': 'Rozar la roca y el agua llena el turbo y mantiene viva la cadena.',
    'help.tip2': 'No asomes del cañón',
    'help.tip2Text': 'Si subes por encima del borde, el radar te fija. Después llega el misil.',
    'help.tip3': 'El tonel te salva',
    'help.tip3Text': 'Girar sobre ti mismo aparta las rocas que caen y despista a los misiles.',

    'pause.title': 'En pausa',
    'pause.resume': 'Seguir',
    'pause.restart': 'Empezar de nuevo',
    'pause.quit': 'Salir al menú',

    'gameover.crash': 'Avión perdido',
    'gameover.time': 'Se acabó el tiempo',
    'gameover.score': 'Puntos',
    'gameover.distance': 'Distancia',
    'gameover.time.label': 'Tiempo de vuelo',
    'gameover.chain': 'Mejor cadena',
    'gameover.multiplier': 'Multiplicador',
    'gameover.nearMisses': 'Por los pelos',
    'gameover.bridges': 'Puentes',
    'gameover.gates': 'Puertas',
    'gameover.coins': 'Monedas',
    'gameover.topSpeed': 'Velocidad punta',
    'gameover.newBest': 'Nuevo récord',
    'gameover.toBeat': 'A batir: {n}',
    'gameover.unlocked': 'Avión nuevo en el hangar',
    'gameover.again': 'Volar otra vez',
    'gameover.menu': 'Menú',
    'gameover.hangar': 'Hangar',
    'gameover.modes': 'Modos',

    'hud.score': 'Puntos',
    'hud.best': 'Récord',
    'hud.newBest': 'Nuevo récord',
    'hud.speed': 'Velocidad',
    'hud.altitude': 'Altitud',
    'hud.boost': 'Turbo',
    'hud.roll': 'Tonel',
    'hud.radar': 'Radar',
    'hud.radarText': 'Baja del borde',
    'hud.missile': 'Misil',
    'hud.missileWait': 'Prepara el tonel',
    'hud.missileRoll': 'Tonel, ¡ya!',
    'hud.pause': 'Pausa',
    'hud.fps': 'fps',
  },
};

/** Text for a key, with {placeholders} filled in. Falls back to English, then to the key itself. */
export function translate(lang, key, vars) {
  const text = STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
  return vars ? text.replace(/\{(\w+)\}/g, (all, name) => vars[name] ?? all) : text;
}

/** Pick the right side of a { en, es } object. */
export const localized = (value, lang) => (typeof value === 'string' ? value : value?.[lang] ?? value?.en ?? '');

const KMH = 3.6;
const KNOTS = 1.943844;
export const speedValue = (ms, units) => ms * (units === 'kt' ? KNOTS : KMH);
export const speedUnit = (units) => (units === 'kt' ? 'kt' : 'km/h');

const cache = new Map();
function formatter(lang, digits) {
  const id = lang + digits;
  if (!cache.has(id)) {
    cache.set(id, new Intl.NumberFormat(lang === 'es' ? 'es-ES' : 'en-GB', {
      minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: 'always',
    }));
  }
  return cache.get(id);
}

/** 12345.6 -> "12,346" or "12.346" */
export const formatNumber = (n, lang, digits = 0) => formatter(lang, digits).format(n);

/** Metres -> "850 m", "12.4 km" */
export function formatDistance(m, lang) {
  return m < 1000 ? `${formatNumber(Math.floor(m), lang)} m` : `${formatNumber(Math.floor(m / 100) / 10, lang, 1)} km`;
}

export const formatSpeed = (ms, units, lang) => `${formatNumber(Math.round(speedValue(ms, units)), lang)} ${speedUnit(units)}`;

/** Seconds -> "1:07" */
export function formatTime(s) {
  const total = Math.floor(s);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** "2026-12-23" -> "23 Dec 2026" / "23 dic 2026" */
export function formatDay(day, lang) {
  const [y, m, d] = String(day).split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(new Date(y, m - 1, d));
}
