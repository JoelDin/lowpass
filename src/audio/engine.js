// The continuous sounds of flying: jet engine, wind, water under the belly and walls rushing past.
//
// Every layer is a loop that always runs; flying only moves gains, filters and pitches. The engine
// is mostly low, soft noise with a quiet turbine whine that fades when the throttle does not move,
// because this plays for the whole session.
import { filter, gain, noiseBuffer } from './synth.js';

const STEP = 1 / 30; // seconds between parameter updates
const clamp01 = (v) => Math.min(1, Math.max(0, v || 0));

export class EngineSound {
  constructor(ctx, out) {
    this.ctx = ctx;
    this.out = gain(ctx, 0, out);
    this.wait = 0;
    this.speed = 0;
    this.load = 0; // follows the throttle slowly: turbines take time to spool up
    this.strain = 0; // recent change of throttle, makes the whine come forward
    this.last = new Map(); // AudioParam -> value already sent
    this.sources = [];

    const white = this.#loop('white');
    const brown = this.#loop('brown');

    // Rumble: the weight of the machine.
    this.rumbleGain = gain(ctx, 0, this.out);
    this.rumble = filter(ctx, 'lowpass', 110, 0.8, this.rumbleGain);
    brown.connect(this.rumble);
    this.subs = [31, 46.7].map((f, i) => this.#osc('triangle', f, i ? 0.05 : 0.08));

    // Roar: the exhaust.
    this.roarGain = gain(ctx, 0, this.out);
    this.roar = filter(ctx, 'bandpass', 320, 0.55, this.roarGain);
    white.connect(this.roar);

    // Afterburner: a rougher roar, shaken by slow noise.
    this.burnGain = gain(ctx, 0, this.out);
    const flutter = gain(ctx, 0.75, this.burnGain);
    this.burn = filter(ctx, 'lowpass', 900, 0.9, flutter);
    white.connect(this.burn);
    const shake = filter(ctx, 'lowpass', 32, 0.5, gain(ctx, 2.6, flutter.gain));
    brown.connect(shake);

    // Turbine: two blade tones and a faint overtone, slightly out of tune.
    this.whineGain = gain(ctx, 0, this.out);
    this.whine = [[1, 0.5], [1.503, 0.26], [2.76, 0.07]].map(([ratio, level]) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.connect(gain(ctx, level, this.whineGain));
      osc.start();
      this.sources.push(osc);
      return { osc, ratio };
    });
    const wobble = ctx.createOscillator();
    wobble.frequency.value = 4.3;
    wobble.connect(this.wobbleDepth = gain(ctx, 5));
    for (const { osc } of this.whine) this.wobbleDepth.connect(osc.detune);
    wobble.start();
    this.sources.push(wobble);

    // Wind over the canopy.
    this.windGain = gain(ctx, 0, this.out);
    this.wind = filter(ctx, 'bandpass', 700, 0.7, this.windGain);
    white.connect(this.wind);

    // Water: a hiss when skimming.
    this.waterGain = gain(ctx, 0, this.out);
    this.water = filter(ctx, 'bandpass', 3400, 0.5, this.waterGain);
    white.connect(this.water);

    // Rush of rock going by, chopped fast.
    this.rushGain = gain(ctx, 0, this.out);
    const chop = gain(ctx, 0.7, this.rushGain);
    this.rush = filter(ctx, 'bandpass', 420, 1.1, chop);
    white.connect(this.rush);
    this.chopper = ctx.createOscillator();
    this.chopper.type = 'triangle';
    this.chopper.frequency.value = 13;
    this.chopper.connect(gain(ctx, 0.3, chop.gain));
    this.chopper.start();
    this.sources.push(this.chopper);
  }

  #loop(color) {
    const source = this.ctx.createBufferSource();
    source.buffer = noiseBuffer(this.ctx, color);
    source.loop = true;
    source.start(0, color === 'white' ? 0.7 : 1.9);
    this.sources.push(source);
    return source;
  }

  #osc(type, frequency, level) {
    const osc = this.ctx.createOscillator();
    const g = gain(this.ctx, level, this.out);
    osc.type = type;
    osc.frequency.value = frequency;
    osc.connect(g);
    osc.start();
    this.sources.push(osc);
    return { osc, g, frequency, level };
  }

  /** Glide a parameter to a value, only if it changed enough to be heard. */
  #to(param, value, time = 0.07) {
    const before = this.last.get(param);
    if (before !== undefined && Math.abs(value - before) <= Math.max(1e-4, Math.abs(before) * 0.006)) return;
    this.last.set(param, value);
    param.setTargetAtTime(value, this.ctx.currentTime, time);
  }

  update(dt, { speedRatio, throttle, boost, altitude, proximity, inGame, paused }) {
    this.wait -= dt;
    if (this.wait > 0) return;
    const step = Math.min(0.1, STEP - this.wait);
    this.wait = STEP;

    const target = boost ? 1.25 : clamp01(throttle);
    const before = this.load;
    this.load += (target - this.load) * (1 - Math.exp(-step * (target > this.load ? 3.2 : 1.8)));
    this.speed += (clamp01(speedRatio) - this.speed) * (1 - Math.exp(-step * 5));
    const change = Math.min(1, Math.abs(this.load - before) / step / 0.9);
    this.strain = Math.max(change, this.strain * Math.exp(-step * 0.7));
    const { load, speed, strain } = this;
    const burn = clamp01((load - 0.9) / 0.35);
    const near = clamp01(proximity);
    const low = clamp01(1 - (altitude - 1.5) / 11);

    // In the menu the jet is heard from outside, far away. In the pause, not at all.
    this.#to(this.out.gain, paused ? 0 : inGame ? 1 : 0.3, paused ? 0.06 : 0.35);

    this.#to(this.rumbleGain.gain, 0.24 + load * 0.17 + burn * 0.18);
    this.#to(this.rumble.frequency, 95 + load * 60 + speed * 40);
    for (const { osc, g, frequency, level } of this.subs) {
      this.#to(osc.frequency, frequency * (1 + load * 0.16 + speed * 0.12), 0.15);
      this.#to(g.gain, level * (0.6 + load * 0.6));
    }
    this.#to(this.roarGain.gain, 0.15 + load * 0.2 + speed * 0.1);
    this.#to(this.roar.frequency, 260 + load * 240 + speed * 260);
    this.#to(this.burnGain.gain, burn * 0.21, burn > 0.5 ? 0.05 : 0.16);
    this.#to(this.burn.frequency, 500 + burn * 700 + speed * 300);
    const pitch = 520 + load * 430 + speed * 300;
    for (const { osc, ratio } of this.whine) this.#to(osc.frequency, pitch * ratio, 0.12);
    this.#to(this.whineGain.gain, 0.0045 + strain * 0.015 + burn * 0.004, 0.2);
    this.#to(this.windGain.gain, 0.02 + speed * speed * 0.15);
    this.#to(this.wind.frequency, 600 + speed * 1100);
    this.#to(this.waterGain.gain, low * low * (0.09 + speed * 0.12), 0.09);
    this.#to(this.water.frequency, 2600 + speed * 1700);
    this.#to(this.rushGain.gain, near * near * (0.26 + speed * 0.3), 0.05);
    this.#to(this.rush.frequency, 300 + speed * 420 + near * 200);
    this.#to(this.chopper.frequency, 9 + speed * 15);
  }

  stop() {
    for (const s of this.sources) s.stop();
    this.out.disconnect();
  }
}
