// Small WebAudio building blocks shared by the engine, the effects and the music.

/** MIDI note to Hz. */
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/** The game's scale, D minor pentatonic: effects always land on notes that fit the music. */
const SCALE = [0, 3, 5, 7, 10];
const ROOT = 62; // D4

/** MIDI note of a step of the scale. Step 0 is D4, 5 is D5… */
export const scaleNote = (step) => ROOT + 12 * Math.floor(step / 5) + SCALE[((step % 5) + 5) % 5];

/** The note of the scale closest to `midi`. */
export function snap(midi) {
  const octave = Math.floor((midi - ROOT) / 12);
  const within = midi - ROOT - octave * 12;
  let best = 12; // the root of the next octave
  for (const s of SCALE) if (Math.abs(s - within) < Math.abs(best - within)) best = s;
  return ROOT + octave * 12 + best;
}

const buffers = new WeakMap(); // context -> { white, brown }

/** Looping noise, made once per context. The ends are crossfaded so the loop has no seam. */
export function noiseBuffer(ctx, color = 'white') {
  if (!buffers.has(ctx)) buffers.set(ctx, {});
  const cache = buffers.get(ctx);
  if (cache[color]) return cache[color];
  const length = Math.floor(ctx.sampleRate * 4);
  const fade = Math.floor(ctx.sampleRate * 0.1);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(length + fade);
    let last = 0;
    for (let i = 0; i < raw.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      raw[i] = color === 'brown' ? last * 3.5 : white;
    }
    const out = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / fade;
      out[i] = i < fade ? raw[i] * Math.sqrt(t) + raw[length + i] * Math.sqrt(1 - t) : raw[i];
    }
  }
  cache[color] = buffer;
  return buffer;
}

/** Impulse response of a big soft space: noise that decays and gets darker. */
export function reverbBuffer(ctx, seconds = 2.6) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let low = 0;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const attack = Math.min(1, i / (ctx.sampleRate * 0.012));
      low += (Math.random() * 2 - 1 - low) * (0.75 - 0.62 * t);
      data[i] = low * attack * (1 - t) ** 3.2;
    }
  }
  return buffer;
}

export function gain(ctx, value, to) {
  const node = ctx.createGain();
  node.gain.value = value;
  if (to) node.connect(to);
  return node;
}

export function filter(ctx, type, frequency, q, to) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = frequency;
  node.Q.value = q;
  if (to) node.connect(to);
  return node;
}

/**
 * One sound made of several short-lived sources. It connects to `to` through a gain and a panner,
 * and takes itself out of the graph when its last source ends.
 */
export class Voice {
  constructor(ctx, to, { at = ctx.currentTime, volume = 1, pan = 0, onEnd } = {}) {
    this.ctx = ctx;
    this.at = at;
    this.open = 0;
    this.onEnd = onEnd;
    this.panner = ctx.createStereoPanner();
    this.panner.pan.value = Math.max(-1, Math.min(1, pan));
    this.out = gain(ctx, volume, this.panner);
    this.panner.connect(to);
  }

  #track(source, start, stop, offset = 0) {
    this.open++;
    source.onended = () => {
      source.disconnect();
      if (--this.open === 0) {
        this.panner.disconnect();
        this.onEnd?.();
      }
    };
    source.start(this.at + start, offset); // oscillators ignore the offset
    source.stop(this.at + stop);
  }

  /** Attack / hold / decay envelope. Never starts or ends with a jump. */
  env(peak, { delay = 0, attack = 0.004, hold = 0, decay = 0.2, to = this.out } = {}) {
    const g = gain(this.ctx, 0, to);
    const t = this.at + delay;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    if (hold) g.gain.setValueAtTime(peak, t + attack + hold);
    g.gain.setTargetAtTime(0, t + attack + hold, decay / 4.6); // -40 dB after `decay`
    g.end = delay + attack + hold + decay * 1.5;
    return g;
  }

  /** Oscillator. `freq` is a number or [from, to] with `glide` seconds; `detune` in cents. */
  tone(type, freq, peak, { detune = 0, glide = 0.1, ...shape } = {}) {
    const g = this.env(peak, shape);
    const osc = this.ctx.createOscillator();
    const t = this.at + (shape.delay ?? 0);
    osc.type = type;
    osc.detune.value = detune;
    if (Array.isArray(freq)) {
      osc.frequency.setValueAtTime(freq[0], t);
      osc.frequency.exponentialRampToValueAtTime(freq[1], t + glide);
    } else osc.frequency.value = freq;
    osc.connect(g);
    this.#track(osc, shape.delay ?? 0, g.end);
    return osc;
  }

  /** Filtered noise. `freq` is a number or a list of [time, Hz] points. */
  noise(type, freq, q, peak, { color = 'white', ...shape } = {}) {
    const g = this.env(peak, shape);
    const f = filter(this.ctx, type, 1000, q, g);
    if (Array.isArray(freq)) {
      freq.forEach(([time, value], i) => {
        const t = this.at + (shape.delay ?? 0) + time;
        if (i) f.frequency.exponentialRampToValueAtTime(value, t);
        else f.frequency.setValueAtTime(value, t);
      });
    } else f.frequency.value = freq;
    const source = this.ctx.createBufferSource();
    source.buffer = noiseBuffer(this.ctx, color);
    source.loop = true;
    source.connect(f);
    this.#track(source, shape.delay ?? 0, g.end, Math.random() * 3);
    return f;
  }

  /** Move across the stereo field. */
  sweep(from, to, seconds) {
    this.panner.pan.setValueAtTime(Math.max(-1, Math.min(1, from)), this.at);
    this.panner.pan.linearRampToValueAtTime(Math.max(-1, Math.min(1, to)), this.at + seconds);
  }
}
