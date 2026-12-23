// Every one-shot sound of the game, as recipes for a Voice.
//
// `v` is the Voice, `o` the play() options. Musical sounds take their notes from the game's scale:
// o.pitch moves them up it (1 = as written), and 'combo' takes the multiplier itself as pitch.
import { hz, scaleNote, snap } from './synth.js';

const semitones = (pitch) => 12 * Math.log2(Math.max(0.25, pitch));
/** Hz of a note moved by the pitch option and put back on the scale. */
const note = (midi, o) => hz(snap(midi + semitones(o.pitch)));
const side = (o) => o.pan || (Math.random() < 0.5 ? -0.7 : 0.7);

/** Soft bell: two sines and a quick bright strike. */
function bell(v, freq, peak, delay = 0, decay = 0.7) {
  v.tone('sine', freq, peak, { delay, decay });
  v.tone('sine', freq * 2.01, peak * 0.28, { delay, decay: decay * 0.55 });
  v.tone('triangle', freq * 4.02, peak * 0.1, { delay, decay: decay * 0.16 });
}

export const SOUNDS = {
  /* ------------------------------------------------------------ flying */

  near(v, o) {
    const from = side(o);
    v.sweep(from * 0.3, from, 0.3);
    // Falling pitch, as when something goes past.
    v.noise('bandpass', [[0, 900], [0.09, 2500 * o.pitch], [0.4, 420]], 1.3, 0.75, { attack: 0.08, decay: 0.34 });
    v.noise('lowpass', [[0, 500], [0.35, 90]], 0.7, 0.9, { color: 'brown', attack: 0.05, decay: 0.35 });
  },

  bridge(v, o) {
    v.sweep(-0.35, 0.35, 0.6);
    v.noise('bandpass', [[0, 500], [0.12, 1500], [0.65, 210]], 0.9, 0.8, { attack: 0.1, decay: 0.6 });
    v.noise('lowpass', [[0, 260], [0.6, 60]], 1, 1.6, { color: 'brown', attack: 0.06, decay: 0.6 });
    bell(v, note(74, o), 0.17, 0.05, 0.6);
    bell(v, note(81, o), 0.14, 0.12, 0.7);
  },

  roll(v, o) {
    const dir = side(o);
    v.sweep(-dir, dir, 0.5);
    v.noise('bandpass', [[0, 380], [0.22, 1700], [0.55, 480]], 1.6, 0.62, { attack: 0.14, decay: 0.42 });
    v.noise('bandpass', [[0, 900], [0.3, 3200], [0.5, 1200]], 2.5, 0.18, { delay: 0.05, attack: 0.12, decay: 0.3 });
  },

  boostStart(v) {
    v.tone('sine', [110, 38], 0.75, { glide: 0.3, decay: 0.45 });
    v.noise('lowpass', [[0, 300], [0.12, 3800], [0.9, 500]], 0.8, 0.5, { attack: 0.03, decay: 0.8 });
    v.noise('bandpass', [[0, 500], [0.5, 2400]], 1.4, 0.14, { attack: 0.2, decay: 0.4 });
  },

  /* ------------------------------------------------------------ rewards */

  gate(v, o) {
    bell(v, note(69, o), 0.3, 0, 0.45);
    bell(v, note(74, o), 0.3, 0.07, 0.6);
  },

  perfect(v, o) {
    [69, 74, 77, 81].forEach((m, i) => bell(v, note(m, o), 0.27, i * 0.055, 0.6 + i * 0.12));
    v.noise('highpass', 6500, 0.5, 0.05, { delay: 0.08, attack: 0.08, decay: 0.5 });
  },

  gateMissed(v) {
    v.tone('triangle', hz(57), 0.3, { decay: 0.22 });
    v.tone('triangle', hz(53), 0.3, { delay: 0.12, decay: 0.4 });
  },

  pickup(v, o) {
    v.tone('triangle', [note(74, o), note(81, o)], 0.3, { glide: 0.09, hold: 0.03, decay: 0.2 });
    v.tone('sine', note(86, o), 0.14, { delay: 0.07, decay: 0.3 });
  },

  coin(v, o) {
    bell(v, note(81, o), 0.24, 0, 0.12);
    bell(v, note(86, o), 0.26, 0.06, 0.5);
  },

  repair(v) {
    [62, 65, 69, 74].forEach((m, i) => v.tone('triangle', hz(m), 0.17, { delay: i * 0.05, attack: 0.05, hold: 0.1, decay: 0.8 }));
    v.noise('bandpass', [[0, 700], [0.5, 3500]], 2, 0.1, { attack: 0.2, decay: 0.4 });
  },

  combo(v, o) {
    // One step of the scale for each level of the multiplier.
    const step = Math.min(14, Math.max(0, Math.round(o.pitch) - 1));
    const f = hz(scaleNote(step));
    v.tone('triangle', f, 0.34, { decay: 0.35 });
    v.tone('sine', f * 2, 0.16, { decay: 0.55 });
    v.tone('square', f, 0.035, { decay: 0.09 });
    v.tone('sine', hz(scaleNote(step + 2)) * 2, 0.09, { delay: 0.07, decay: 0.45 });
  },

  record(v) {
    [62, 69, 74, 77, 81].forEach((m, i) => {
      const last = i === 4;
      v.tone('triangle', hz(m), 0.24, { delay: i * 0.1, hold: last ? 0.25 : 0.04, decay: last ? 1.1 : 0.4 });
      bell(v, hz(m + 12), 0.1, i * 0.1, last ? 1.2 : 0.5);
    });
  },

  /* ------------------------------------------------------------ danger */

  hit(v) {
    v.tone('sine', [150, 42], 1, { glide: 0.16, decay: 0.36 });
    v.noise('lowpass', [[0, 5200], [0.25, 420]], 0.8, 0.85, { attack: 0.002, decay: 0.28 });
    for (const f of [311, 467, 743, 1187]) v.tone('triangle', f * (0.97 + Math.random() * 0.06), 0.1, { decay: 0.3 + Math.random() * 0.25 });
  },

  explode(v) {
    v.tone('sine', [105, 26], 1.1, { glide: 0.9, hold: 0.1, decay: 1.4 });
    v.noise('lowpass', [[0, 6000], [0.35, 1300], [2.2, 90]], 0.6, 1, { attack: 0.003, hold: 0.08, decay: 2.1 });
    v.noise('lowpass', [[0, 400], [2, 60]], 0.7, 1.8, { color: 'brown', attack: 0.02, hold: 0.15, decay: 2.3 });
    for (let i = 0; i < 7; i++) {
      v.noise('bandpass', 700 + Math.random() * 2600, 3, 0.32, { delay: 0.25 + Math.random() * 1.1, attack: 0.002, decay: 0.06 + Math.random() * 0.12 });
    }
  },

  splash(v) {
    v.noise('bandpass', [[0, 1400], [0.1, 3200], [0.8, 900]], 0.6, 0.6, { attack: 0.02, decay: 0.75 });
    v.noise('lowpass', [[0, 700], [0.3, 140]], 0.8, 0.9, { color: 'brown', decay: 0.35 });
  },

  rockWarning(v) {
    // Stone giving way: a few dry cracks over a growl.
    for (const [delay, f] of [[0, 1500], [0.07, 900], [0.11, 2100], [0.24, 1200]]) {
      v.noise('bandpass', f, 2.2, 0.75, { delay, attack: 0.001, decay: 0.05 });
    }
    v.noise('lowpass', [[0, 90], [0.4, 240], [0.8, 110]], 1, 1.5, { color: 'brown', attack: 0.18, decay: 0.7 });
  },

  rockfall(v) {
    v.tone('sine', [82, 30], 0.95, { glide: 0.3, decay: 0.6 });
    v.noise('lowpass', [[0, 1700], [0.6, 160]], 0.7, 0.75, { attack: 0.004, decay: 0.65 });
    v.noise('lowpass', [[0, 300], [1, 70]], 0.7, 1.4, { color: 'brown', attack: 0.02, decay: 1 });
    for (let i = 0; i < 4; i++) v.noise('bandpass', 500 + Math.random() * 1500, 2, 0.28, { delay: 0.12 + i * 0.09 + Math.random() * 0.05, attack: 0.002, decay: 0.07 });
  },

  radar(v, o) {
    const f = 1175 * o.pitch;
    v.tone('sine', f, 0.3, { hold: 0.045, decay: 0.05 });
    v.tone('square', f, 0.035, { hold: 0.04, decay: 0.04 });
  },

  missile(v) {
    for (let i = 0; i < 4; i++) {
      const high = i % 2 === 0;
      v.tone('sawtooth', high ? 988 : 740, 0.09, { delay: i * 0.13, attack: 0.008, hold: 0.09, decay: 0.05 });
      v.tone('sine', high ? 988 : 740, 0.26, { delay: i * 0.13, attack: 0.008, hold: 0.09, decay: 0.05 });
    }
  },

  /* --------------------------------------------------------- interface */

  uiMove(v) {
    v.tone('sine', hz(81), 0.11, { attack: 0.002, decay: 0.045 });
    v.noise('bandpass', 3600, 2, 0.1, { attack: 0.001, decay: 0.016 });
  },
  uiSelect(v) {
    v.noise('bandpass', 2400, 1.5, 0.22, { attack: 0.001, decay: 0.025 });
    v.tone('triangle', hz(74), 0.2, { decay: 0.12 });
    v.tone('triangle', hz(81), 0.2, { delay: 0.055, decay: 0.26 });
  },
  uiBack(v) {
    v.noise('bandpass', 1700, 1.5, 0.18, { attack: 0.001, decay: 0.025 });
    v.tone('triangle', hz(74), 0.18, { decay: 0.1 });
    v.tone('triangle', hz(67), 0.18, { delay: 0.055, decay: 0.22 });
  },
  countdown(v) {
    v.tone('triangle', hz(69), 0.32, { hold: 0.05, decay: 0.2 });
  },
  go(v) {
    v.tone('triangle', hz(74), 0.26, { hold: 0.08, decay: 0.55 });
    v.tone('triangle', hz(81), 0.2, { hold: 0.08, decay: 0.6 });
    v.noise('bandpass', [[0, 400], [0.5, 2600]], 1.2, 0.3, { attack: 0.25, decay: 0.45 });
  },
};

/** Level of each sound in the mix (1 if missing) and seconds before it may play again. */
export const MIX = {
  near: { level: 0.6, gap: 0.05 },
  bridge: { level: 0.7, gap: 0.1 },
  roll: { level: 0.7 },
  boostStart: { level: 0.6, gap: 0.2 },
  gate: { level: 0.75 },
  perfect: { level: 0.75 },
  pickup: { level: 0.6, gap: 0.04 },
  coin: { level: 0.65, gap: 0.04 },
  combo: { level: 0.7, gap: 0.04 },
  record: { level: 0.85 },
  hit: { level: 0.75, gap: 0.1 },
  explode: { level: 0.9, gap: 0.1, duck: 1.6 },
  splash: { level: 0.6, gap: 0.06 },
  rockWarning: { level: 0.7, gap: 0.12 },
  rockfall: { level: 0.8, gap: 0.06 },
  radar: { level: 0.6 },
  missile: { level: 0.8, duck: 0.6 },
  uiMove: { level: 0.7, gap: 0.03 },
  uiSelect: { level: 0.7 },
  uiBack: { level: 0.7 },
};

export const UI_SOUNDS = new Set(['uiMove', 'uiSelect', 'uiBack']);
