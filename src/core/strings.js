// Short messages the game itself puts on screen during a run.
const STRINGS = {
  en: {
    insane: 'INSANE!', veryClose: 'SO CLOSE', close: 'CLOSE', bridge: 'UNDER THE BRIDGE', arch: 'THROUGH THE ARCH',
    tunnel: 'TUNNEL RUN', pass: 'THREADED', needle: 'NEEDLE THREADED', dam: 'THROUGH THE DAM', turbine: 'THROUGH THE BLADES', needles: 'STONE SLALOM', cables: 'THROUGH THE CABLES', cable: 'UNDER THE CABLE CAR', crane: 'PAST THE CRANE', gap: 'THROUGH THE GAP', gate: 'GATE', perfect: 'PERFECT', gateMissed: 'GATE MISSED',
    repair: 'HULL REPAIRED', skim: 'WATER SKIM', wall: 'WALL RIDE', hit: 'HULL HIT', dodged: 'MISSILE DODGED',
    missile: 'MISSILE! ROLL OR DIVE', record: 'NEW RECORD', rolled: 'ROLL DODGE', muted: 'SOUND OFF', unmuted: 'SOUND ON',
  },
  es: {
    insane: '¡LOCURA!', veryClose: 'POR LOS PELOS', close: 'CERCA', bridge: 'BAJO EL PUENTE', arch: 'POR EL ARCO',
    tunnel: 'TÚNEL SUPERADO', pass: 'POR EL HUECO', needle: 'POR EL OJO DE LA AGUJA', dam: 'POR LA PRESA', turbine: 'ENTRE LAS ASPAS', needles: 'ESLALON DE PIEDRA', cables: 'ENTRE LOS CABLES', cable: 'BAJO EL TELEFÉRICO', crane: 'BURLANDO LA GRÚA', gap: 'POR LA BRECHA', gate: 'PUERTA', perfect: 'PERFECTO', gateMissed: 'PUERTA PERDIDA',
    repair: 'CASCO REPARADO', skim: 'ROZANDO EL AGUA', wall: 'PEGADO A LA PARED', hit: 'IMPACTO', dodged: 'MISIL ESQUIVADO',
    missile: '¡MISIL! GIRA O BAJA', record: 'NUEVO RÉCORD', rolled: 'TONEL EVASIVO', muted: 'SIN SONIDO', unmuted: 'CON SONIDO',
  },
};
export const hasMsg = (key) => key in STRINGS.en;
export const msg = (lang, key) => STRINGS[lang]?.[key] ?? STRINGS.en[key] ?? key;
