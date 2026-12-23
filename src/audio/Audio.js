// All the sound of the game, synthesised with WebAudio: no files.
//
//   engine loops + effects -> world (muffled in the pause) -> sfx volume ---.
//   interface sounds -------------------------------------> sfx volume -----+-> glue -> limiter -> clip -> master
//   music -> music filter (muffled in the pause) -> duck -> music volume ---'
import { EngineSound } from './engine.js';
import { Music } from './music.js';
import { MIX, SOUNDS, UI_SOUNDS } from './sfx.js';
import { Voice, filter, gain } from './synth.js';

const LOOK_AHEAD = 0.35; // seconds of music scheduled in advance: survives a slow frame
const TICK = 60; // ms
const MAX_VOICES = 26;
const OPEN = 20000; // Hz, a low-pass that lets everything through
const MUFFLED = 420;

/** Volume sliders feel even when the gain grows with the square. */
const curve = (v) => Math.min(1, Math.max(0, v)) ** 2;

export class GameAudio {
  /** @param options.context use this context (an OfflineAudioContext in the tests) */
  constructor(save, { context = null } = {}) {
    const { master = 0.8, music = 0.6, sfx = 0.8 } = save?.data?.settings ?? {};
    this.volumes = { master, music, sfx };
    this.track = null;
    this.paused = false;
    this.voices = 0;
    this.lastPlayed = new Map();
    this.ctx = null;
    if (context) this.#build(context);
  }

  /** Browsers only allow sound after a gesture: call this from the first click or key. */
  unlock() {
    if (!this.ctx) {
      const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Context) return;
      try {
        this.#build(new Context({ latencyHint: 'interactive' }));
      } catch (error) {
        console.warn('No sound:', error.message);
        return;
      }
      setInterval(() => this.#tick(), TICK);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.ctx.suspend();
        else this.ctx.resume();
      });
    }
    if (this.ctx.state === 'suspended' && !document.hidden) this.ctx.resume();
  }

  #build(ctx) {
    this.ctx = ctx;
    const master = gain(ctx, 0, ctx.destination);
    const clip = ctx.createWaveShaper();
    clip.curve = softClip();
    clip.connect(master);
    const limiter = compressor(ctx, { threshold: -7, knee: 2, ratio: 20, attack: 0.001, release: 0.12 });
    limiter.connect(gain(ctx, 0.72, clip)); // takes back the make-up gain that browsers add
    const glue = compressor(ctx, { threshold: -20, knee: 12, ratio: 2.5, attack: 0.012, release: 0.22 });
    glue.connect(limiter);

    const sfx = gain(ctx, 0, glue);
    const music = gain(ctx, 0, glue);
    this.levels = { master, music, sfx };
    this.worldFilter = filter(ctx, 'lowpass', OPEN, 0.3, sfx);
    this.world = gain(ctx, 1, this.worldFilter);
    this.interface = gain(ctx, 0.8, sfx);
    this.duck = gain(ctx, 1, music);
    this.musicFilter = filter(ctx, 'lowpass', OPEN, 0.3, this.duck);

    this.engine = new EngineSound(ctx, gain(ctx, 0.5, this.world));
    this.player = new Music(ctx, gain(ctx, 0.8, this.musicFilter));
    this.setVolumes(this.volumes, 0.01);
    if (this.track) this.player.start(this.track);
  }

  #tick() {
    if (this.ctx.state === 'running') this.player.tick(this.ctx.currentTime + LOOK_AHEAD);
  }

  /** Every frame. Fields as in Game.updateAudio(). */
  update(dt, state) {
    if (!this.ctx) return;
    if (state.paused !== this.paused) this.#setPaused(state.paused);
    this.engine.update(dt, state);
    // Gone from the game: keep the last layers for a moment, the track will change on its own.
    if (state.inGame && !state.paused) this.player.setIntensity(state.intensity);
  }

  #setPaused(paused) {
    this.paused = paused;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.setTargetAtTime(paused ? MUFFLED : OPEN, now, paused ? 0.09 : 0.2);
    this.worldFilter.frequency.setTargetAtTime(paused ? MUFFLED : OPEN, now, 0.08);
    this.duck.gain.cancelScheduledValues(now);
    this.duck.gain.setTargetAtTime(paused ? 0.6 : 1, now, 0.15);
  }

  /** Play one of SOUNDS. `pitch` moves musical sounds along the scale; for 'combo' it is the multiplier. */
  play(name, { volume = 1, pitch = 1, pan = 0 } = {}) {
    const recipe = SOUNDS[name];
    if (!this.ctx || !recipe || this.ctx.state === 'closed') return;
    // While suspended the clock stands still: sounds would pile up and burst out later.
    if (this.ctx.state === 'suspended' && !(this.ctx instanceof OfflineAudioContext)) return;
    const { level = 1, gap = 0.02, duck = 0 } = MIX[name] ?? {};
    const now = this.ctx.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < gap || this.voices >= MAX_VOICES) return;
    this.lastPlayed.set(name, now);
    this.voices++;
    const voice = new Voice(this.ctx, UI_SOUNDS.has(name) ? this.interface : this.world, {
      at: now + 0.005, volume: level * Math.min(1.2, Math.max(0, volume)), pan, onEnd: () => { this.voices--; },
    });
    recipe(voice, { pitch: name === 'combo' ? pitch : Math.min(2, Math.max(0.5, pitch)), pan });
    if (duck && !this.paused) {
      const { gain: g } = this.duck;
      g.cancelScheduledValues(now);
      g.setTargetAtTime(0.35, now, 0.03);
      g.setTargetAtTime(1, now + duck * 0.5, duck * 0.4);
    }
  }

  /** 'menu' | 'game' | 'zen' | null */
  music(track) {
    this.track = track;
    this.player?.start(track);
  }

  setVolumes({ master = this.volumes.master, music = this.volumes.music, sfx = this.volumes.sfx }, time = 0.04) {
    this.volumes = { master, music, sfx };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.levels.master.gain.setTargetAtTime(curve(master), now, time);
    this.levels.music.gain.setTargetAtTime(curve(music), now, time);
    this.levels.sfx.gain.setTargetAtTime(curve(sfx), now, time);
  }
}

function compressor(ctx, options) {
  const node = ctx.createDynamicsCompressor();
  for (const [name, value] of Object.entries(options)) node[name].value = value;
  return node;
}

/** Straight up to 0.7, then bends and never goes over 0.98. */
function softClip() {
  const n = 2049;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const a = Math.abs(x);
    out[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28));
  }
  return out;
}
