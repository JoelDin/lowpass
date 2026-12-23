// Listen to every sound, or measure them without ears.
//   dev/audio.html                 buttons and sliders
//   dev/audio.html?measure=sfx     renders each effect offline and prints its levels
//   dev/audio.html?measure=music   the same for the tracks, with spectrograms
//   dev/audio.html?measure=engine  and for the engine in several situations
import { GameAudio } from '../src/audio/Audio.js';
import { SOUNDS } from '../src/audio/sfx.js';

const RATE = 44100;
const q = new URLSearchParams(location.search);
const db = (v) => (v > 0 ? (20 * Math.log10(v)).toFixed(1) : '-inf').padStart(6);
const FLIGHT = { speedRatio: 0.3, throttle: 0.6, boost: false, altitude: 25, proximity: 0, inGame: true, paused: false, intensity: 0 };

/** Render `seconds` of audio. `play(audio, ctx)` prepares it; `each(audio, time)` runs every 100 ms. */
async function render(seconds, volumes, play, each) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * RATE), RATE);
  const audio = new GameAudio({ data: { settings: { master: 1, music: 0, sfx: 0, ...volumes } } }, { context: ctx });
  play?.(audio, ctx);
  if (each) {
    for (let t = 0; t < seconds; t += 0.1) {
      ctx.suspend(t).then(() => { each(audio, t); ctx.resume(); });
    }
  }
  const started = performance.now();
  const buffer = await ctx.startRendering();
  return { buffer, cost: (performance.now() - started) / 1000 / seconds };
}

function measure(buffer, from = 0) {
  const data = [buffer.getChannelData(0), buffer.getChannelData(1)];
  let peak = 0;
  let sum = 0;
  let jump = 0;
  let last = 0;
  let n = 0;
  for (const ch of data) {
    for (let i = Math.floor(from * RATE); i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (!Number.isFinite(v)) return 'NOT A NUMBER';
      peak = Math.max(peak, v);
      sum += v * v;
      n++;
      if (i) jump = Math.max(jump, Math.abs(ch[i] - ch[i - 1]));
      if (v > 0.002) last = Math.max(last, i / RATE);
    }
  }
  return `peak ${db(peak)}  rms ${db(Math.sqrt(sum / n))}  jump ${jump.toFixed(2)}  lasts ${last.toFixed(2)}s`;
}

/** Level of seven bands, to see the balance. */
async function bands(buffer) {
  const edges = [30, 80, 200, 500, 1200, 3000, 8000, 18000];
  const out = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const ctx = new OfflineAudioContext(1, buffer.length, RATE);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    let node = source;
    for (const [type, f] of [['highpass', edges[i]], ['highpass', edges[i]], ['lowpass', edges[i + 1]], ['lowpass', edges[i + 1]]]) {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      node = node.connect(b);
    }
    node.connect(ctx.destination);
    source.start();
    const data = (await ctx.startRendering()).getChannelData(0);
    let sum = 0;
    for (const v of data) sum += v * v;
    out.push(`${edges[i]}:${db(Math.sqrt(sum / data.length)).trim()}`);
  }
  return out.join('  ');
}

/** Spectrogram, log frequency from 40 Hz to 16 kHz. */
function draw(buffer, title) {
  const size = 2048;
  const width = Math.min(1500, Math.floor(buffer.length / 512));
  const height = 200;
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  document.body.append(Object.assign(document.createElement('div'), { textContent: title }), canvas);
  const c = canvas.getContext('2d');
  const image = c.createImageData(width, height);
  const data = buffer.getChannelData(0);
  const hop = Math.floor((data.length - size) / width);
  const re = new Float32Array(size);
  const im = new Float32Array(size);
  for (let x = 0; x < width; x++) {
    for (let i = 0; i < size; i++) {
      re[i] = data[x * hop + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
      im[i] = 0;
    }
    fft(re, im);
    for (let y = 0; y < height; y++) {
      const k = (40 * 400 ** ((height - y) / height) * size) / RATE;
      const i = Math.floor(k);
      const level = 20 * Math.log10(Math.hypot(re[i], im[i]) / size + 1e-7) + 95;
      const v = Math.max(0, Math.min(1, level / 75));
      image.data.set([255 * v, 190 * v * v, 90 * (1 - v) * v * 3, 255], (y * width + x) * 4);
    }
  }
  c.putImageData(image, 0, 0);
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= n; len <<= 1) {
    const a = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(a * k);
        const s = Math.sin(a * k);
        const p = i + k;
        const r = p + len / 2;
        const x = re[r] * c - im[r] * s;
        const y = re[r] * s + im[r] * c;
        re[r] = re[p] - x; im[r] = im[p] - y;
        re[p] += x; im[p] += y;
      }
    }
  }
}

const print = (...parts) => {
  console.log(parts.join(' '));
  document.body.append(Object.assign(document.createElement('div'), { textContent: parts.join(' ') }));
};

/** Move the flight from its defaults, starting with the engine already running. */
const flying = (state) => [(audio) => audio.update(1, { ...FLIGHT, ...state }), (audio) => audio.update(0.1, { ...FLIGHT, ...state })];

const TESTS = {
  async sfx() {
    for (const name of Object.keys(SOUNDS)) {
      const { buffer } = await render(4, { sfx: 0.8 }, (_, ctx) => ctx, (audio, t) => t === 0.1 && audio.play(name, { pitch: name === 'combo' ? 5 : 1 }));
      print(name.padEnd(12), measure(buffer));
      if (q.has('draw')) draw(buffer, name);
    }
    const all = await render(4, { sfx: 1, music: 1 }, null, (audio) => {
      for (const name of ['explode', 'hit', 'rockfall', 'bridge', 'missile']) audio.play(name);
      audio.update(0.1, { ...FLIGHT, speedRatio: 1, boost: true, altitude: 2, proximity: 1, intensity: 1 });
    });
    print('EVERYTHING  ', measure(all.buffer));
  },
  async engine() {
    const cases = {
      menu: { inGame: false }, cruise: {}, fast: { speedRatio: 0.6 }, boost: { speedRatio: 0.9, boost: true },
      skim: { altitude: 2, speedRatio: 0.5 }, wall: { proximity: 1, speedRatio: 0.5 }, paused: { paused: true },
    };
    for (const [name, state] of Object.entries(cases)) {
      const { buffer, cost } = await render(5, { sfx: 0.8 }, ...flying(state));
      print(name.padEnd(8), measure(buffer, 2), `cpu ${(cost * 100).toFixed(1)}%`);
      print('         ', await bands(buffer));
    }
    const { buffer } = await render(12, { sfx: 0.8 }, null, (audio, t) => {
      const boost = t > 3 && t < 6;
      audio.update(0.1, { ...FLIGHT, boost, speedRatio: boost ? 0.9 : 0.35, altitude: t > 7.5 && t < 9 ? 2 : 25, proximity: t > 9.5 && t < 10.5 ? 1 : 0 });
    });
    draw(buffer, 'cruise, boost 3-6 s, skim 7.5-9 s, wall 9.5-10.5 s');
  },
  async music() {
    const cases = [['menu', 0, 40], ['zen', 0, 40], ['game', 0.13, 34], ['game', 0.4, 34], ['game', 1, 34]];
    for (const [track, intensity, seconds] of cases) {
      const { buffer, cost } = await render(seconds, { music: 0.6 }, (audio) => audio.music(track), (audio, t) => {
        audio.player.setIntensity(intensity);
        audio.player.tick(t + 0.4);
      });
      print(`${track} ${intensity}`.padEnd(10), measure(buffer, 2), `cpu ${(cost * 100).toFixed(1)}%`);
      print('          ', await bands(buffer));
      draw(buffer, `${track} ${intensity}`);
    }
  },
};

if (q.has('measure')) {
  await TESTS[q.get('measure')]();
  print('done');
  window.done = true;
} else {
  const audio = new GameAudio({ data: { settings: { master: 0.8, music: 0.6, sfx: 0.8 } } });
  const state = { ...FLIGHT, inGame: false };
  const button = (text, fn) => {
    const b = Object.assign(document.createElement('button'), { textContent: text, onclick: () => { audio.unlock(); fn(); } });
    document.body.append(b);
  };
  let combo = 0;
  for (const name of Object.keys(SOUNDS)) button(name, () => audio.play(name, { pitch: name === 'combo' ? (combo++ % 12) + 1 : 1 }));
  document.body.append(document.createElement('hr'));
  for (const track of ['menu', 'game', 'zen', null]) button(`music: ${track}`, () => audio.music(track));
  document.body.append(document.createElement('hr'));
  for (const key of ['inGame', 'boost', 'paused']) button(key, () => { state[key] = !state[key]; });
  for (const [key, max] of [['speedRatio', 1], ['altitude', 40], ['proximity', 1], ['intensity', 1]]) {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'range', min: 0, max, step: 0.01, value: state[key] });
    input.oninput = () => { state[key] = Number(input.value); };
    label.append(key, input);
    document.body.append(label);
  }
  setInterval(() => audio.update(1 / 60, state), 1000 / 60);
}
