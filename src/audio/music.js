// Generative music. Three tracks in D minor / F major, so that every sound effect is in tune:
//   menu  72 BPM, wide pads and a music box that repeats and slowly changes its phrase
//   game  116 BPM synthwave whose layers come in with `intensity`
//   zen   56 BPM, long chords, plucked notes and nothing in a hurry
//
// A track is a list of tables (chords, rhythms, phrases) and a function that plays one sixteenth
// note. tick() schedules everything that falls inside a short look-ahead window.
import { makeRng } from '../core/rng.js';
import { Voice, filter, gain, hz, reverbBuffer, scaleNote } from './synth.js';

const FADE = 1.4; // seconds between tracks

/** name: [bass, pad notes]. The voicings move as little as possible from one chord to the next. */
const CHORDS = {
  Dm: [38, [57, 60, 64, 65]],
  Bb: [34, [57, 60, 62, 65]],
  F: [41, [57, 60, 64, 67]],
  C: [36, [55, 60, 62, 64]],
  Gm: [43, [55, 58, 62, 65]],
  Am: [45, [55, 57, 60, 64]],
};

/* Game: progressions of four chords, two bars each. */
const PROGRESSIONS = { A: ['Dm', 'Bb', 'F', 'C'], B: ['Gm', 'Dm', 'Bb', 'C'], C: ['Bb', 'C', 'Am', 'Dm'] };
const SONG = ['A', 'A', 'B', 'A', 'C', 'B', 'C'];
/** Lead phrases over each progression: [step, note, length] in sixteenths (128 steps). */
const LEADS = {
  A: [
    [0, 69, 6], [6, 72, 2], [8, 74, 14], [24, 72, 4], [28, 69, 4], [32, 70, 6], [38, 69, 2], [40, 65, 14], [56, 67, 4], [60, 69, 4],
    [64, 72, 6], [70, 69, 2], [72, 72, 10], [84, 74, 4], [88, 76, 8], [96, 76, 6], [102, 74, 2], [104, 72, 10], [116, 67, 4], [120, 69, 8],
  ],
  B: [
    [0, 70, 8], [8, 74, 8], [16, 77, 12], [28, 76, 4], [32, 74, 16], [52, 72, 4], [56, 69, 8],
    [64, 70, 8], [72, 72, 8], [80, 74, 12], [92, 72, 4], [96, 72, 6], [102, 74, 2], [104, 76, 20],
  ],
  C: [
    [0, 74, 12], [12, 72, 4], [16, 70, 8], [24, 69, 8], [32, 72, 12], [44, 74, 4], [48, 76, 14],
    [64, 72, 8], [72, 69, 8], [80, 67, 8], [88, 64, 8], [96, 65, 12], [108, 69, 4], [112, 74, 16],
  ],
};
/** Order in which the arpeggio walks the chord notes (0-3, +4 is an octave up). */
const ARPS = [
  [0, 2, 1, 3, 4, 3, 1, 2, 0, 2, 1, 3, 5, 4, 3, 2],
  [0, 1, 2, 3, 4, 5, 4, 3, 2, 1, 2, 3, 4, 3, 2, 1],
  [4, 3, 2, 0, 4, 3, 2, 0, 5, 3, 2, 0, 6, 5, 4, 2],
];
/** Bass line: semitones over the root, by eighth notes. */
const BASS = [[0, 0, 0, 12, 0, 0, 12, 0], [0, 0, 12, 0, 0, 12, 0, 7]];

const ease = (from, to, v) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Common part of a track: a clock, a fader, and sends to the shared space. */
class Track {
  constructor(music, { bpm, level }) {
    this.music = music;
    this.ctx = music.ctx;
    this.step16 = 60 / bpm / 4;
    this.step = 0;
    this.level = level;
    this.fader = gain(this.ctx, 0, music.out);
    this.wet = gain(this.ctx, 1, this.fader); // things that go to the fader through a layer
    this.reverb = gain(this.ctx, 1, music.reverb);
    this.echo = gain(this.ctx, 1, music.echo);
    this.next = this.ctx.currentTime + 0.08;
  }

  fadeTo(value, time) {
    const now = this.ctx.currentTime;
    for (const node of [this.fader, this.reverb, this.echo]) {
      node.gain.cancelScheduledValues(now);
      node.gain.setTargetAtTime(value * (node === this.fader ? this.level : 1), now, time / 4);
    }
  }

  /** A volume control for one part, with its own sends. */
  layer(level, { reverb = 0, echo = 0 } = {}) {
    const node = gain(this.ctx, level, this.wet);
    if (reverb) node.connect(gain(this.ctx, reverb, this.reverb));
    if (echo) node.connect(gain(this.ctx, echo, this.echo));
    return node;
  }

  schedule(until) {
    // After a stall (the tab was hidden, the world was loading) carry on from now, without a burst.
    const now = this.ctx.currentTime;
    if (this.next < now) this.next = now + 0.04;
    while (this.next < until) {
      this.play(this.step, this.next);
      this.step++;
      this.next += this.step16;
    }
  }

  /** Soft detuned saws under a slow filter: the bed of every track. */
  pad(to, notes, at, length, { attack, release, cutoff, peak }) {
    const { ctx } = this;
    const env = gain(ctx, 0, to);
    const lp = filter(ctx, 'lowpass', cutoff * 0.5, 0.4, env);
    lp.frequency.setValueAtTime(cutoff * 0.5, at);
    lp.frequency.linearRampToValueAtTime(cutoff, at + length * 0.55);
    lp.frequency.linearRampToValueAtTime(cutoff * 0.55, at + length + release);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(peak, at + attack);
    env.gain.setValueAtTime(peak, at + Math.max(attack, length));
    env.gain.linearRampToValueAtTime(0, at + Math.max(attack, length) + release);
    let open = 0;
    notes.forEach((n, i) => {
      const pan = ctx.createStereoPanner();
      pan.pan.value = (i / Math.max(1, notes.length - 1) - 0.5) * 1.1;
      pan.connect(lp);
      for (const detune of [-7, 6]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = hz(n);
        osc.detune.value = detune + i;
        osc.connect(pan);
        osc.start(at);
        osc.stop(at + Math.max(attack, length) + release + 0.05);
        open++;
        osc.onended = () => {
          osc.disconnect();
          if (--open === 0) env.disconnect();
        };
      }
    });
  }

  dispose() {
    for (const node of [this.fader, this.wet, this.reverb, this.echo]) node.disconnect();
  }
}

class GameTrack extends Track {
  constructor(music) {
    super(music, { bpm: 116, level: 1 });
    this.pump = gain(this.ctx, 1, this.wet); // ducks with each kick
    this.layers = {
      pad: this.layer(0, { reverb: 0.5 }),
      arp: this.layer(0, { reverb: 0.22, echo: 0.4 }),
      bass: this.layer(0),
      kick: this.layer(0),
      snare: this.layer(0, { reverb: 0.3 }),
      hats: this.layer(0),
      ride: this.layer(0),
      lead: this.layer(0, { reverb: 0.4, echo: 0.45 }),
    };
    for (const name of ['pad', 'arp', 'bass']) {
      this.layers[name].disconnect(this.wet);
      this.layers[name].connect(this.pump);
    }
    this.bassFilter = filter(this.ctx, 'lowpass', 500, 2.5, this.layers.bass);
    this.arpFilter = filter(this.ctx, 'lowpass', 1200, 1.5, this.layers.arp);
    this.setIntensity(0, 0.01);
  }

  setIntensity(v, time = 0.9) {
    this.intensity = v;
    const now = this.ctx.currentTime;
    const levels = {
      pad: 0.9 - v * 0.25,
      arp: 0.62 + 0.5 * ease(0.05, 0.5, v),
      bass: 0.9,
      kick: 0.55 + 0.45 * ease(0, 0.3, v),
      snare: ease(0.1, 0.32, v),
      hats: ease(0.18, 0.45, v),
      ride: ease(0.5, 0.8, v),
      lead: ease(0.42, 0.72, v),
    };
    this.levels = levels;
    for (const [name, level] of Object.entries(levels)) this.layers[name].gain.setTargetAtTime(level, now, time);
    this.bassFilter.frequency.setTargetAtTime(420 + v * 900, now, time);
    this.arpFilter.frequency.setTargetAtTime(1700 + v * 3300, now, time);
  }

  play(step, at) {
    const { layers, levels, step16 } = this;
    const heard = (name) => levels[name] > 0.02; // silent parts cost nothing
    const inBar = step % 16;
    const bar = Math.floor(step / 16);
    const section = Math.floor(bar / 8);
    const name = SONG[section % SONG.length];
    const [root, notes] = CHORDS[PROGRESSIONS[name][Math.floor(bar / 2) % 4]];
    const lastBar = bar % 8 === 7;

    if (step % 32 === 0) {
      this.pad(layers.pad, notes, at, step16 * 31, { attack: 0.35, release: 0.7, cutoff: 2300, peak: 0.055 });
    }

    if (inBar % 2 === 0) {
      const line = BASS[Math.floor(bar / 4) % 2];
      const v = new Voice(this.ctx, this.bassFilter, { at });
      const low = root > 40 ? root - 12 : root;
      const f = hz(low + line[inBar / 2]);
      const accent = inBar % 4 === 0 ? 1 : 0.82;
      v.tone('sawtooth', f, 0.21 * accent, { attack: 0.004, hold: step16 * 0.9, decay: 0.16 });
      v.tone('square', f / 2 < 27 ? f : f / 2, 0.1 * accent, { attack: 0.004, hold: step16 * 0.9, decay: 0.14 });
    }

    if (heard('arp')) {
      const order = ARPS[(section + Math.floor(bar / 4)) % ARPS.length];
      const i = order[inBar];
      const midi = notes[i % 4] + 12 * Math.floor(i / 4) + 12;
      const v = new Voice(this.ctx, this.arpFilter, { at, pan: inBar % 2 ? 0.35 : -0.35 });
      const accent = [1, 0.55, 0.75, 0.6][inBar % 4];
      v.tone('sawtooth', hz(midi), 0.125 * accent, { attack: 0.003, decay: 0.24 });
      v.tone('square', hz(midi), 0.065 * accent, { detune: 8, attack: 0.003, decay: 0.2 });
    }

    const fill = lastBar && inBar >= 12;
    if (heard('kick') && inBar % 4 === 0 && !(lastBar && inBar === 12)) {
      const v = new Voice(this.ctx, layers.kick, { at });
      v.tone('sine', [138, 47], 0.62, { attack: 0.002, glide: 0.075, hold: 0.02, decay: 0.26 });
      v.noise('highpass', 2500, 0.7, 0.05, { attack: 0.001, decay: 0.012 });
      const g = this.pump.gain;
      g.setValueAtTime(1, at);
      g.linearRampToValueAtTime(0.5, at + 0.012);
      g.linearRampToValueAtTime(1, at + step16 * 3.2);
    }
    if (heard('snare') && (inBar === 4 || inBar === 12 || (fill && inBar >= 13))) {
      const v = new Voice(this.ctx, layers.snare, { at, volume: fill && inBar > 12 ? 0.45 + (inBar - 12) * 0.13 : 1 });
      v.noise('bandpass', 1900, 0.6, 0.42, { attack: 0.001, hold: 0.015, decay: 0.17 });
      v.noise('highpass', 5200, 0.6, 0.12, { attack: 0.001, decay: 0.12 });
      v.tone('triangle', [230, 175], 0.24, { glide: 0.05, decay: 0.11 });
    }
    if (heard('hats') && inBar % 4 === 2) this.hat(layers.hats, at, 0.17, 0.13);
    if (heard('ride')) this.hat(layers.ride, at, [0.05, 0.03, 0.045, 0.036][inBar % 4], 0.035);

    if (heard('lead')) {
      const t = step % 128;
      const found = LEADS[name].find(([s]) => s === t);
      // The melody rests on the second time round, so it does not wear out.
      if (found && (section % 2 === 0 || this.intensity > 0.85)) {
        const [, midi, length] = found;
        const v = new Voice(this.ctx, layers.lead, { at });
        const shape = { attack: 0.02, hold: length * step16 * 0.7, decay: 0.35 };
        const a = v.tone('triangle', hz(midi), 0.105, shape);
        const lp = filter(this.ctx, 'lowpass', 2200, 0.8, v.out);
        const b = v.tone('sawtooth', hz(midi), 0.05, { ...shape, detune: 6, to: lp });
        this.vibrato(v, [a, b], at, length * step16);
      }
    }
  }

  hat(to, at, peak, decay) {
    new Voice(this.ctx, to, { at, pan: 0.15 }).noise('highpass', 7800, 0.7, peak, { attack: 0.001, decay });
  }

  /** Comes in late, only on long notes, like a player would do. */
  vibrato(voice, oscillators, at, length) {
    if (length < 0.7) return;
    const depth = gain(this.ctx, 0);
    depth.gain.setValueAtTime(0, at + 0.3);
    depth.gain.linearRampToValueAtTime(14, at + 0.8);
    for (const osc of oscillators) depth.connect(osc.detune);
    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 5.2;
    lfo.connect(depth);
    lfo.start(at);
    lfo.stop(at + length + 0.6);
    lfo.onended = () => { lfo.disconnect(); depth.disconnect(); };
  }
}

/** Menu and zen: slow chords, a soft bass and a plucked phrase that changes a little each time. */
class CalmTrack extends Track {
  constructor(music, options) {
    super(music, options);
    this.o = options;
    this.rng = makeRng(options.seed ?? (Math.random() * 1e9) >>> 0);
    this.padLayer = this.layer(1, { reverb: 0.55 });
    this.bassLayer = this.layer(1, { reverb: 0.1 });
    this.pluckLayer = this.layer(1, { reverb: 0.75, echo: 0.55 });
    this.phrase = this.newPhrase();
  }

  /** Two bars of notes: [step, scale step]. Walks up and down in small steps. */
  newPhrase() {
    const { rng } = this;
    const phrase = [];
    let at = rng.int(0, 1) * 2;
    let degree = rng.int(4, 8);
    while (at < 30) {
      phrase.push([at, degree]);
      at += rng.pick(this.o.gaps);
      degree = Math.max(2, Math.min(12, degree + rng.pick([-2, -1, -1, 1, 1, 2, 3])));
    }
    return phrase;
  }

  setIntensity() {}

  play(step, at) {
    const { o, step16, rng } = this;
    const span = o.bars * 16;
    const chord = Math.floor(step / span);
    const [root, notes] = CHORDS[o.chords[chord % o.chords.length]];
    if (step % span === 0) {
      const length = step16 * span;
      this.pad(this.padLayer, notes, at, length * 0.72, { attack: length * 0.3, release: length * 0.5, cutoff: o.cutoff, peak: 0.075 });
      const v = new Voice(this.ctx, this.bassLayer, { at });
      const low = root < 36 ? root + 12 : root;
      v.tone('sine', hz(low), 0.2, { attack: 0.5, hold: length * 0.45, decay: length * 0.5 });
      v.tone('triangle', hz(low + 12), 0.03, { attack: 0.8, hold: length * 0.3, decay: length * 0.5 });
    }
    if (step % 32 === 0 && step > 0) {
      // Keep the phrase for a while, then change one note or start another.
      if (rng.chance(0.25)) this.phrase = this.newPhrase();
      else if (rng.chance(0.5)) {
        const i = rng.int(0, this.phrase.length - 1);
        this.phrase[i] = [this.phrase[i][0], Math.max(2, Math.min(12, this.phrase[i][1] + rng.pick([-1, 1])))];
      }
      this.rest = step / 32 % 4 === 3; // breathe
    }
    if (step < 16 || this.rest) return;
    const found = this.phrase.find(([s]) => s === step % 32);
    if (!found || rng.chance(o.skip)) return;
    const f = hz(scaleNote(found[1]));
    const peak = 0.17 * rng.range(0.65, 1);
    const v = new Voice(this.ctx, this.pluckLayer, { at: at + rng.range(0, 0.02), pan: rng.range(-0.5, 0.5) });
    v.tone('sine', f, peak, { attack: 0.004, decay: 1.5 });
    v.tone('sine', f * 3.01, peak * 0.2, { attack: 0.002, decay: 0.4 });
    v.tone('triangle', f * 2, peak * 0.24, { attack: 0.003, decay: 0.7 });
  }
}

const TRACKS = {
  menu: (m) => new CalmTrack(m, { bpm: 72, level: 1.15, bars: 2, chords: ['F', 'Dm', 'Bb', 'C', 'F', 'Am', 'Bb', 'Gm'], cutoff: 1900, gaps: [2, 4, 4, 6, 8], skip: 0.12 }),
  zen: (m) => new CalmTrack(m, { bpm: 56, level: 1.15, bars: 2, chords: ['Bb', 'F', 'Gm', 'Dm', 'Bb', 'C'], cutoff: 1300, gaps: [4, 6, 8, 8, 10], skip: 0.25 }),
  game: (m) => new GameTrack(m),
};

export class Music {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = out;
    this.name = null;
    this.track = null;
    this.old = []; // tracks fading out: { track, until }
    this.intensity = 0;

    this.reverb = ctx.createConvolver();
    this.reverb.buffer = reverbBuffer(ctx);
    this.reverb.connect(gain(ctx, 0.9, out));

    // Ping-pong echo that gets darker with each repeat.
    this.echo = gain(ctx, 1);
    const [left, right] = [ctx.createDelay(1.5), ctx.createDelay(1.5)];
    const [panL, panR] = [ctx.createStereoPanner(), ctx.createStereoPanner()];
    panL.pan.value = -0.7;
    panR.pan.value = 0.7;
    const tone = filter(ctx, 'lowpass', 2600, 0.3, left);
    this.echo.connect(tone);
    left.connect(right);
    right.connect(gain(ctx, 0.42, tone));
    left.connect(panL).connect(out);
    right.connect(panR).connect(gain(ctx, 0.7, out));
    this.delays = [left, right];
  }

  /** Change track with a crossfade. null for silence. */
  start(name) {
    if (name === this.name) return;
    this.name = name;
    if (this.track) {
      this.track.fadeTo(0, FADE);
      this.old.push({ track: this.track, until: this.ctx.currentTime + FADE * 1.6 });
      this.track = null;
    }
    if (!TRACKS[name]) return;
    this.track = TRACKS[name](this);
    this.track.setIntensity(this.intensity, 0.01);
    this.track.fadeTo(1, name === 'game' ? 0.5 : FADE * 1.5);
    // Dotted eighths. Both lines are silent enough while the tracks change.
    for (const d of this.delays) d.delayTime.setTargetAtTime(Math.min(1.4, this.track.step16 * 3), this.ctx.currentTime, 0.1);
  }

  setIntensity(v) {
    const value = Math.min(1, Math.max(0, v || 0));
    if (Math.abs(value - this.intensity) < 0.02) return;
    this.intensity = value;
    this.track?.setIntensity(value);
  }

  /** Schedule every note before `until`, in context time. */
  tick(until) {
    this.track?.schedule(until);
    if (this.old.length && this.ctx.currentTime > this.old[0].until) this.old.shift().track.dispose();
  }
}
