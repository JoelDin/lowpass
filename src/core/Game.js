// Ties everything together: the loop, the state machine and the rules.
import * as THREE from 'three';
import { Canyon } from '../world/canyon.js';
import { World } from '../world/World.js';
import { Obstacles } from '../obstacles/Obstacles.js';
import { JETS, createJet } from '../jets/jets.js';
import { FX } from '../fx/FX.js';
import { UI } from '../ui/UI.js';
import { GameAudio } from '../audio/Audio.js';
import { Save } from './Save.js';
import { MODES, modeById } from './modes.js';
import { Flight, tuning } from './Flight.js';
import { Score, rateNear, CHAIN_TIME } from './Score.js';
import { CameraRig } from './CameraRig.js';
import { Input } from './Input.js';
import { Autopilot } from './Autopilot.js';
import { msg, hasMsg } from './strings.js';
import { holdLandscape, isHandheld, stageSize } from './stage.js';
import { clamp, damp, hashString } from './rng.js';

const RADAR_FILL = 3.2; // seconds above the rim before they fire
const MISSILE_TIME = 3; // seconds to shake it off
const INVULNERABLE = 1.7;
const PIXEL_RATIO = { low: 1, medium: 1.25, high: 2 };
const MAX_PIXELS = { low: 1.3e6, medium: 2.4e6, high: 4.2e6 };
const LEVELS = ['low', 'medium', 'high'];
const UP = new THREE.Vector3(0, 1, 0);

/** Blurred outline of a jet seen from above, nose up. */
function jetShadowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.shadowColor = '#fff';
  c.shadowBlur = 11;
  // Draw off-canvas and keep only the soft shadow of the shape.
  c.shadowOffsetX = 256;
  c.translate(-256, 0);
  c.beginPath();
  const half = [[64, 14], [70, 34], [72, 52], [112, 78], [112, 86], [72, 82], [72, 98], [88, 108], [88, 114], [64, 110]];
  half.forEach(([x, y]) => c.lineTo(x, y));
  half.reverse().forEach(([x, y]) => c.lineTo(128 - x, y));
  c.fill();
  return new THREE.CanvasTexture(canvas);
}

export class Game {
  constructor({ canvas, uiRoot, params }) {
    this.params = params;
    this.save = new Save();
    const settings = this.save.data.settings;
    this.autoQuality = settings.quality === 'auto';
    this.quality = params.get('quality') ?? (this.autoQuality ? 'high' : settings.quality);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (this.autoQuality && !params.has('quality')) this.quality = this.guessQuality();
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.5, 9000);

    this.seed = this.newSeed();
    this.canyon = new Canyon(this.seed);
    this.ui = new UI({ root: uiRoot, save: this.save, jets: JETS, modes: MODES });
    this.audio = new GameAudio(this.save);
    this.flight = new Flight();
    this.score = new Score();
    this.rig = new CameraRig(this.camera);
    this.autopilot = new Autopilot();
    this.input = new Input(canvas, () => this.save.data.settings);
    this.jetHolder = new THREE.Group();
    this.jetHolder.rotation.order = 'YXZ';
    this.scene.add(this.jetHolder);

    // Stands in for the real shadow on low quality: without it height is hard to judge.
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: jetShadowTexture(), color: 0x02080c, transparent: true, depthWrite: false, fog: false }),
    );
    this.blob.visible = false;
    this.scene.add(this.blob);

    this.state = 'loading';
    this.mode = modeById('endless');
    this.time = 0;
    this.timeScale = 1;
    this.hitStop = 0;
    this.hitPoints = [];
    this.scratch = { a: new THREE.Vector3(), b: new THREE.Vector3(), n: new THREE.Vector3() };
    this.hud = {};
    this.bot = params.has('bot');
    this.autopilot.show = params.get('bot') === 'show';
    this.bindEvents();
  }

  /** Starting point for "auto"; watchFrameRate() corrects it while playing. */
  guessQuality() {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    if (/swiftshader|llvmpipe|software|basic render/i.test(name) || matchMedia('(pointer: coarse)').matches) return 'low';
    if (/intel(?!.*arc)|radeon (?:\(tm\) )?graphics|mali|adreno|powervr/i.test(name)) return 'medium';
    return 'high';
  }

  newSeed() {
    const forced = this.params.get('seed');
    if (forced !== null) return Number(forced) >>> 0;
    return (Math.random() * 0xffffffff) >>> 0;
  }

  get lang() {
    return this.save.data.settings.language;
  }

  async load() {
    this.ui.show('loading');
    // Let the loading screen paint before the heavy work.
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
    const { scene, renderer, camera, canyon, quality } = this;
    this.world = new World({ scene, renderer, canyon, quality });
    this.obstacles = new Obstacles({ scene, canyon, world: this.world, quality });
    this.fx = new FX({ scene, camera, renderer, quality });
    this.applyQuality(quality);
    this.equip();
    this.toMenu(true);
    this.last = performance.now();
    renderer.setAnimationLoop((now) => this.frame(now));
    const auto = this.params.get('mode');
    if (auto) this.play(auto);
  }

  // ---------------------------------------------------------------- events

  bindEvents() {
    const { ui, input } = this;
    ui.on('play', ({ mode }) => {
      this.fillPhone();
      this.play(mode);
    });
    ui.on('resume', () => this.resume());
    ui.on('restart', () => this.play(this.mode.id));
    ui.on('menu', () => this.toMenu());
    ui.on('pause', () => this.pause());
    ui.on('select-jet', () => this.equip());
    ui.on('screen', ({ screen }) => {
      if (this.state === 'menu') this.rig.mode = screen === 'hangar' ? 'hangar' : 'menu';
    });
    ui.on('preview-jet', ({ jet, livery }) => this.equip(jet, livery));
    ui.on('setting', ({ key, value }) => this.onSetting(key, value));
    ui.on('ui-sound', ({ kind }) => this.audio.play(kind));
    input.onNavigate = (action) => {
      this.audio.unlock();
      ui.navigate(action);
    };
    input.onAction = (action) => this.onAction(action);
    const unlock = () => this.audio.unlock();
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);
    addEventListener('resize', () => this.resize());
    document.addEventListener('fullscreenchange', holdLandscape);
    document.addEventListener('visibilitychange', () => document.hidden && this.pause());
  }

  onAction(action) {
    if (action === 'fullscreen') return this.toggleFullscreen();
    if (action === 'mute') return this.onMute();
    if (action === 'blur') return this.bot ? undefined : this.pause();
    if (this.state === 'playing') {
      if (action === 'pause') this.pause();
      else if (action === 'camera') this.rig.next();
      else if (action === 'restart') this.play(this.mode.id);
      else if (action.startsWith('roll')) this.roll(action === 'rollLeft' ? -1 : action === 'rollRight' ? 1 : 0);
    } else if (this.state === 'paused' && action === 'pause') {
      // On keyboards Escape is handled by the UI too, which may just go back one screen.
      if (this.ui.current === undefined || this.ui.current === 'pause') this.resume();
    } else if ((this.state === 'gameover' || this.state === 'paused' || this.state === 'dying') && action === 'restart') {
      if (this.state !== 'dying' || this.deathTime > 0.5) this.play(this.mode.id);
    }
    return undefined;
  }

  onMute() {
    this.muted = !this.muted;
    this.applyVolumes();
    if (this.state === 'playing') this.ui.popup(msg(this.lang, this.muted ? 'muted' : 'unmuted'), 'biome');
  }

  applyVolumes() {
    const { master, music, sfx } = this.save.data.settings;
    this.audio.setVolumes({ master: this.muted ? 0 : master, music, sfx });
  }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  /** Phones play in full screen, held sideways. Asked once: whoever leaves it meant to. */
  fillPhone() {
    if (this.askedToFill || !isHandheld()) return;
    this.askedToFill = true;
    if (!document.fullscreenElement) this.toggleFullscreen();
  }

  onSetting(key, value) {
    if (key === 'quality') {
      this.autoQuality = value === 'auto';
      this.applyQuality(this.autoQuality ? this.guessQuality() : value);
    } else if (key === 'fullscreen') {
      if (value !== !!document.fullscreenElement) this.toggleFullscreen();
    } else if (key === 'master' || key === 'music' || key === 'sfx') this.applyVolumes();
  }

  applyQuality(q) {
    this.quality = q;
    this.slowFrames = 0;
    this.renderer.shadowMap.enabled = q !== 'low';
    this.world.setQuality(q);
    // Changing it rebuilds what is on screen: never in the middle of a run.
    if (this.state === 'playing') this.obstaclesStale = true;
    else this.obstacles.setQuality(q);
    this.fx.setQuality(q);
    this.resize();
  }

  resize() {
    const { w, h } = stageSize();
    if (!w || !h || !this.fx) return;
    const dpr = Math.min(devicePixelRatio, PIXEL_RATIO[this.quality], Math.sqrt(MAX_PIXELS[this.quality] / (w * h)));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.resize(w, h, dpr);
  }

  /** Steps the quality down when "auto" can't hold about 50 fps. */
  watchFrameRate(dt) {
    this.fps = this.fps ? this.fps + (1 / dt - this.fps) * 0.05 : 60;
    if (!this.autoQuality || this.state !== 'playing' || this.runTime < 2) return;
    this.slowFrames = Math.max(0, this.slowFrames + (dt > 1 / 48 ? 1 : -0.6));
    const level = LEVELS.indexOf(this.quality);
    if (this.slowFrames > 100 && level > 0) this.applyQuality(LEVELS[level - 1]);
  }

  // ----------------------------------------------------------------- jet

  equip(id = this.save.data.selectedJet, livery = this.save.data.liveries?.[id]) {
    const spec = JETS.find((j) => j.id === id) ?? JETS[0];
    const liveryId = spec.liveries.some((l) => l.id === livery) ? livery : spec.liveries[0].id;
    if (this.jet && this.jetKey === `${spec.id}/${liveryId}`) return;
    if (this.jet) {
      this.jetHolder.remove(this.jet);
      this.jet.userData.dispose();
    }
    this.jetKey = `${spec.id}/${liveryId}`;
    this.spec = spec;
    this.jet = createJet(spec.id, liveryId, { quality: this.quality });
    this.jetHolder.add(this.jet);
    this.hitPoints = this.jet.userData.hitPoints.map(() => new THREE.Vector3());
    this.fx.setJet(this.jet);
  }

  // -------------------------------------------------------------- states

  rebuild(seed, obstacles) {
    if (seed !== this.canyon.seed || !this.primed) {
      this.canyon = new Canyon(seed);
      this.world.reset(this.canyon);
    }
    if (this.obstaclesStale) {
      this.obstaclesStale = false;
      this.obstacles.setQuality(this.quality);
    }
    this.obstacles.configure(obstacles);
    this.obstacles.reset(this.canyon);
    this.world.prime(this.startD);
    this.obstacles.prime(this.startD, this.time);
    this.primed = true;
    this.fx.reset();
  }

  toMenu(first = false) {
    this.state = 'menu';
    this.input.inGame = false;
    this.startD = Number(this.params.get('d') ?? 700);
    this.rebuild(first ? this.seed : this.newSeed(), { rocks: 0, structures: 0, gates: 0, pickups: 0, startAt: 0 });
    this.equip();
    this.flight.reset(this.canyon, tuning(this.spec.stats), this.startD);
    this.flight.position.y = 15;
    this.jetHolder.visible = true;
    this.timeScale = 1;
    this.rig.mode = 'menu';
    this.audio.music('menu');
    this.applyVolumes();
    this.ui.show('menu');
  }

  play(modeId) {
    this.mode = modeById(modeId);
    const { mode } = this;
    const day = new Date();
    this.day = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
    const seed = mode.daily ? hashString(`lowpass ${this.day}`) : this.newSeed();
    this.startD = Number(this.params.get('d') ?? 0);
    this.equip();
    this.rebuild(seed, { ...mode.obstacles, startAt: this.startD + 520 });
    const tune = tuning(this.spec.stats);
    this.flight.reset(this.canyon, tune, this.startD);
    this.score.reset();
    this.maxHull = mode.hull === true ? tune.hull : mode.hull || 0;
    this.hull = this.maxHull;
    this.timer = mode.timer ?? null;
    this.radar = 0;
    this.missile = null;
    this.invulnerable = 1;
    this.proximity = 0;
    this.altitude = 24;
    this.runTime = 0;
    this.deathReason = null;
    this.skimTime = 0;
    this.wallTime = 0;
    this.comboStep = 1;
    this.timeScale = 1;
    this.hitStop = 0;
    this.lastBiome = null;
    this.best = this.save.bestOf(mode.id);
    this.beaten = !this.best;
    this.jetHolder.visible = true;
    this.rig.mode = 'game';
    this.rig.snap();
    this.state = 'playing';
    this.input.inGame = true;
    this.audio.music(mode.id === 'zen' ? 'zen' : 'game');
    this.audio.play('go');
    this.ui.show('hud', { mode: mode.id });
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.inGame = false;
    this.ui.show('pause', { mode: this.mode.id });
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.input.inGame = true;
    this.ui.show('hud', { mode: this.mode.id });
  }

  die(reason) {
    this.state = 'dying';
    this.deathTime = 0;
    this.input.inGame = false;
    this.rig.mode = 'death';
    this.rig.orbit = 0;
    this.score.breakChain();
    if (reason === 'crash') {
      this.fx.explode(this.flight.position, this.flight.velocity);
      this.audio.play('explode');
      this.jetHolder.visible = false;
      this.timeScale = 0.25;
      this.fx.shake(1.4);
    }
    this.deathReason = reason;
  }

  finish() {
    this.state = 'gameover';
    const s = this.score;
    const result = {
      mode: this.mode.id, seed: this.canyon.seed, date: this.day, jet: this.spec.id, reason: this.deathReason,
      score: Math.round(s.score), distance: Math.round(this.flight.d - this.startD), time: this.runTime,
      bestChain: Math.round(s.bestChain), bestMultiplier: s.bestMultiplier, nearMisses: s.nearMisses,
      bridges: s.bridges, gates: s.gates, perfects: s.perfects, coins: s.coins, topSpeed: s.topSpeed,
    };
    const { newRecords, unlocked } = this.save.recordRun(result);
    this.result = result;
    this.ui.show('gameover', { ...result, newRecords, unlocked });
  }

  // ---------------------------------------------------------------- loop

  frame(now) {
    const raw = clamp((now - this.last) / 1000, 0.0005, 0.25);
    this.last = now;
    this.watchFrameRate(raw);
    this.step(Math.min(raw, 1 / 20));
  }

  /** One frame. Tests call it directly to run the game faster than real time. */
  step(real, draw = true) {
    if (this.hitStop > 0) this.hitStop -= real;
    else if (this.state !== 'dying') this.timeScale += (1 - this.timeScale) * damp(7, real);
    else this.timeScale += (0.7 - this.timeScale) * damp(0.8, real);
    const paused = this.state === 'paused';
    const dt = paused ? 0 : real * this.timeScale;
    this.time += dt;

    if (this.state === 'playing') this.updatePlaying(dt);
    else if (this.state === 'dying') {
      this.deathTime += real;
      if (this.deathTime > (this.deathReason === 'crash' ? 1.7 : 1.1)) this.finish();
    }
    if (this.state === 'menu') this.updateMenu(dt);
    if (this.state !== 'playing' && !paused) this.input.read();
    else if (paused) this.input.readGamepad();

    const ghost = this.jetHolder.visible === false;
    if ((this.state === 'dying' || this.state === 'gameover') && !ghost && this.flight.canyon) {
      // Out of time: the jet glides on while the results come in.
      this.flight.update(dt, this.autopilot.cruise(this.flight, this.canyon, this.time));
    }
    if (!paused) this.updateScene(dt, real);
    this.updateAudio(real, paused);
    if (draw) this.fx.render(this.scene, this.camera, real);
  }

  updateMenu(dt) {
    this.flight.update(dt, this.autopilot.cruise(this.flight, this.canyon, this.time));
    this.altitude = this.flight.position.y;
  }

  updatePlaying(dt) {
    const { flight, score, mode, canyon } = this;
    this.runTime += dt;
    let stick = this.input.read();
    if (this.bot) stick = this.autopilot.fly(dt, flight, canyon, this.obstacles);
    const wasBoosting = flight.boosting;
    const rim = canyon.rimHeight(flight.d);
    const steps = Math.max(1, Math.ceil(dt * 62));
    for (let i = 0; i < steps; i++) {
      flight.update(dt / steps, stick, { ceiling: rim + 85, infiniteBoost: mode.id === 'zen' });
    }
    if (flight.boosting && !wasBoosting) {
      this.audio.play('boostStart');
      this.fx.shake(0.18);
    }
    this.placeJet(dt);
    this.senseGround();

    this.invulnerable = Math.max(0, this.invulnerable - dt);
    this.checkObstacles();
    if (this.state !== 'playing') return;
    this.checkGround();
    if (this.state !== 'playing') return;
    if (mode.radar) this.updateRadar(dt, rim);
    if (this.state !== 'playing') return;

    score.fly(dt, { speed: flight.speed, altitude: this.altitude, proximity: this.proximity });
    if (this.proximity > 0.25) flight.boost = Math.min(1, flight.boost + dt * 0.1 * this.proximity);
    flight.boost = Math.min(1, flight.boost + dt * 0.018);
    this.rewardStunts(dt);
    this.checkMilestones();

    if (this.timer !== null) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.timer = 0;
        this.die('time');
      }
    }
    this.ui.updateHud(this.hudState());
  }

  placeJet(dt) {
    const { flight, jetHolder, jet } = this;
    jetHolder.position.copy(flight.position);
    jetHolder.rotation.set(flight.pitch, -flight.yaw, -flight.visualBank);
    // Blink while invulnerable after a hit.
    if (this.state === 'playing') {
      const blink = this.invulnerable > 0 && this.runTime > 1.2 && this.hull < this.maxHull;
      jet.visible = !blink || Math.floor(this.time * 18) % 3 !== 0;
    } else jet.visible = true;
    jet.userData.setThrottle(flight.boosting ? 1.5 : 0.75 + flight.steerY * 0.1);
    jet.userData.setControls(flight.steerX, flight.steerY, flight.steerX * 0.5);
    jet.userData.update(dt);
    jetHolder.updateMatrixWorld(true);
    const local = jet.userData.hitPoints;
    for (let i = 0; i < local.length; i++) this.hitPoints[i].copy(local[i]).applyMatrix4(jet.matrixWorld);
  }

  /** Altitude over whatever is below, and how close the nearest wall is. */
  senseGround() {
    const { canyon, flight } = this;
    const { x, y, z } = flight.position;
    const ground = canyon.height(x, z);
    this.surfaceY = Math.max(0, ground);
    this.overWater = ground < 0;
    this.altitude = Math.max(0, y - this.surfaceY);
    let wall = 60;
    for (let i = -2; i <= 2; i++) {
      if (!i) continue;
      const o = i * 7;
      const h = canyon.height(x + o, z);
      if (h > y) wall = Math.min(wall, Math.abs(o));
      else if (h > 0) wall = Math.min(wall, Math.hypot(o * 0.4, y - h));
    }
    this.wallDistance = wall;
    const nearWall = 1 - clamp((wall - 5) / 11, 0, 1);
    const nearFloor = 1 - clamp((this.altitude - 1.5) / 6.5, 0, 1);
    this.proximity = Math.max(nearWall, nearFloor * 0.75);
  }

  checkGround() {
    const { canyon, flight, scratch } = this;
    let deepest = 0;
    let at = null;
    for (const p of this.hitPoints) {
      const h = canyon.height(p.x, p.z);
      if (h <= 0.6) continue; // water and beaches are handled by the air cushion
      const depth = h - p.y;
      if (depth > deepest) {
        deepest = depth;
        at = p;
      }
    }
    if (!at) return;
    canyon.normal(at.x, at.z, scratch.n, 4);
    // Always come out of the rock, even right after another hit.
    flight.position.y += Math.min(deepest, 6) * 0.6;
    flight.position.addScaledVector(scratch.n, Math.min(deepest, 5) * 0.8 + 0.4);
    const h = canyon.height(flight.position.x, flight.position.z) + 1.5;
    if (flight.position.y < h) flight.position.y = h;
    this.damage(at, scratch.n, 'ground');
  }

  checkObstacles() {
    const { obstacles, score, flight } = this;
    const contact = obstacles.collide(this.hitPoints, 0.7);
    this.handleObstacleEvents();
    if (contact.hit) {
      const { type, normal, point } = contact.hit;
      if (flight.rolling && /rock|boulder/i.test(type) && this.invulnerable <= 0) {
        this.invulnerable = 0.35;
        score.forgetNear();
        this.reward('rolled', 150, 1, 'near');
        this.audio.play('near', { volume: 1 });
        this.fx.sparks(point, normal);
        return;
      }
      if (this.damage(point, normal, type)) return;
    }
    score.trackNear(contact.near, (dist) => {
      if (this.invulnerable > 0.4 && this.hull < this.maxHull) return;
      const rate = rateNear(dist);
      if (!rate) return;
      score.nearMisses++;
      flight.boost = Math.min(1, flight.boost + rate.boost);
      this.reward(rate.key, rate.points, rate.step, 'near');
      this.audio.play('near', { volume: clamp(1.1 - dist / 10, 0.35, 1), pitch: 1 + score.multiplier * 0.02 });
      this.fx.nearMiss(flight.position, clamp(1 - dist / 9, 0.2, 1));
      if (rate.key === 'insane') {
        this.timeScale = 0.35;
        this.hitStop = 0.11;
      }
    });
  }

  handleObstacleEvents() {
    const { obstacles, score, flight, fx, audio } = this;
    for (const e of obstacles.events) {
      switch (e.type) {
        case 'pass': {
          score.markPassed(e.id);
          score.bridges++;
          const tight = e.clearance < 4 ? 2 : e.clearance < 8 ? 1 : 0;
          flight.boost = Math.min(1, flight.boost + 0.12 + tight * 0.06);
          const key = tight === 2 ? 'needle' : hasMsg(e.kind) ? e.kind : 'pass';
          this.reward(key, 200 + tight * 150, 0.5 + tight * 0.5, 'bridge');
          audio.play('bridge');
          fx.nearMiss(flight.position, 0.5);
          break;
        }
        case 'gate': {
          score.gates++;
          if (e.perfect) score.perfects++;
          if (this.timer !== null) {
            const ease = clamp(1 - this.runTime / 300, 0.45, 1);
            this.timer = Math.min(40, this.timer + (e.perfect ? 4 : 2.8) * ease);
          }
          flight.boost = Math.min(1, flight.boost + (e.perfect ? 0.2 : 0.1));
          if (e.perfect) flight.surge = 26;
          this.reward(e.perfect ? 'perfect' : 'gate', e.perfect ? 250 : 120, e.perfect ? 1 : 0.5, 'gate');
          audio.play(e.perfect ? 'perfect' : 'gate', { pitch: 1 + Math.min(score.multiplier, 10) * 0.04 });
          fx.pickup(e.position, 'gate');
          break;
        }
        case 'gateMissed':
          audio.play('gateMissed');
          this.ui.popup(msg(this.lang, 'gateMissed'), 'warning');
          break;
        case 'pickup':
          audio.play(e.kind === 'energy' ? 'pickup' : e.kind, { pitch: 1 + Math.min(score.multiplier, 10) * 0.03 });
          fx.pickup(e.position, e.kind);
          if (e.kind === 'energy') {
            flight.boost = Math.min(1, flight.boost + 0.07);
            score.award(20, 0.05);
          } else if (e.kind === 'coin') {
            score.coins++;
            score.award(30, 0.05);
          } else if (e.kind === 'repair') {
            if (this.maxHull && this.hull < this.maxHull) this.hull++;
            this.ui.popup(msg(this.lang, 'repair'), 'gate');
          }
          break;
        case 'rockfall': {
          const dist = e.position.distanceTo(flight.position);
          const strength = (e.strength ?? 1) * clamp(1 - dist / 320, 0, 1);
          if (strength > 0.05) {
            audio.play('rockfall', { volume: strength, pan: this.panOf(e.position) });
            fx.shake(strength * 0.5);
          }
          if (dist < 900) {
            if (this.canyon.height(e.position.x, e.position.z) < 0) fx.splash(e.position, e.strength ?? 1);
            else fx.dust(e.position, e.strength ?? 1);
          }
          break;
        }
        case 'rockWarning':
          audio.play('rockWarning', { volume: 0.6, pan: this.panOf(e.position) });
          break;
        default:
      }
    }
    obstacles.events.length = 0;
  }

  panOf(position) {
    const { x, y } = this.scratch.a.copy(position).project(this.camera);
    return Number.isFinite(x + y) ? clamp(x, -1, 1) : 0;
  }

  reward(key, points, step, kind) {
    const won = this.score.award(points, step);
    this.ui.popup(msg(this.lang, key), kind, won);
    const level = Math.floor(this.score.multiplier);
    if (level > this.comboStep) this.audio.play('combo', { pitch: level });
    this.comboStep = level;
  }

  /** Long skims and wall rides pay a bonus every couple of seconds. */
  rewardStunts(dt) {
    this.skimTime = this.overWater && this.altitude < 5 ? this.skimTime + dt : 0;
    this.wallTime = this.wallDistance < 10 ? this.wallTime + dt : 0;
    if (this.skimTime > 2.2) {
      this.skimTime = 0;
      this.reward('skim', 60, 0.25, 'near');
    }
    if (this.wallTime > 1.1) {
      this.wallTime = 0;
      this.reward('wall', 120, 0.5, 'near');
    }
    if (this.score.multiplier === 1) this.comboStep = 1;
  }

  checkMilestones() {
    const biome = this.world.biomeAt(this.flight.d);
    if (biome && biome.id !== this.lastBiome) {
      this.lastBiome = biome.id;
      this.ui.popup(biome.name[this.lang] ?? biome.name.en, 'biome');
    }
    if (!this.beaten) {
      const value = this.mode.best === 'distance' ? this.flight.d - this.startD : this.score.score;
      if (value > this.best) {
        this.beaten = true;
        this.ui.popup(msg(this.lang, 'record'), 'record');
        this.audio.play('record');
      }
    }
  }

  updateRadar(dt, rim) {
    const over = this.flight.position.y - (rim + 8);
    if (over > 0) this.radar = Math.min(1, this.radar + (dt / RADAR_FILL) * (0.7 + clamp(over / 60, 0, 1)));
    else this.radar = Math.max(0, this.radar - dt * 0.8);
    this.radarBeep = (this.radarBeep ?? 0) - dt;
    if (this.radar > 0.05 && over > 0 && this.radarBeep <= 0) {
      this.radarBeep = 0.6 - this.radar * 0.42;
      this.audio.play('radar', { pitch: 1 + this.radar * 0.5 });
    }
    if (this.radar >= 1 && this.missile === null) {
      this.missile = 0;
      this.audio.play('missile');
      this.ui.popup(msg(this.lang, 'missile'), 'warning');
    }
    if (this.missile === null) return;
    this.missile += dt / MISSILE_TIME;
    const rolledAway = this.flight.rolling && this.missile > 0.45;
    if (rolledAway || (over < -25 && this.missile > 0.35)) {
      this.missile = null;
      this.radar = 0.3;
      this.reward('dodged', 300, 1, 'near');
      this.scratch.a.copy(this.flight.position).addScaledVector(this.flight.velocity, -0.3);
      this.fx.sparks(this.scratch.a, UP);
      this.audio.play('explode', { volume: 0.35 });
      this.fx.shake(0.5);
    } else if (this.missile >= 1) {
      this.missile = null;
      this.radar = 0.2;
      this.invulnerable = 0;
      this.damage(this.flight.position, UP, 'missile');
    }
  }

  roll(dir) {
    if (this.flight.startRoll(dir)) this.audio.play('roll');
  }

  /** @returns true if the hit counted */
  damage(point, normal, source) {
    if (this.invulnerable > 0) return false;
    const { flight, fx, score } = this;
    this.scratch.b.copy(normal);
    flight.bounce(this.scratch.b, source === 'ground' ? 34 : 26);
    fx.sparks(point, this.scratch.b);
    fx.shake(0.9);
    this.invulnerable = INVULNERABLE;
    score.forgetNear();
    score.breakChain();
    this.comboStep = 1;
    if (this.maxHull) {
      this.hull--;
      if (this.hull <= 0) {
        this.die('crash');
        return true;
      }
      fx.flash(0xff3b1f, 0.35);
      this.ui.popup(msg(this.lang, 'hit'), 'warning');
    }
    this.audio.play('hit');
    this.timeScale = 0.4;
    this.hitStop = 0.09;
    return true;
  }

  // -------------------------------------------------------------- output

  updateScene(dt, real) {
    const { flight, fx, world, canyon } = this;
    if (this.state !== 'playing') this.placeJet(dt);
    const d = flight.d;
    const frame = (this.sceneFrame ??= {});
    frame.position = flight.position;
    frame.velocity = flight.velocity;
    frame.d = d;
    frame.time = this.time;
    frame.camera = this.camera;
    frame.difficulty = Canyon.difficulty(d);
    // Obstacles were moved by the last frame's update and tested against this one's jet.
    this.obstacles.update(dt, frame);
    if (this.state !== 'playing') this.obstacles.events.length = 0;

    this.rig.update(real, {
      flight, canyon, time: this.time, shake: fx.shakeOffset, shakeAmount: this.save.data.settings.shake ?? 1,
    });
    world.update(dt, frame);

    const f = (this.fxFrame ??= { world });
    f.jet = this.jet;
    f.position = flight.position;
    f.velocity = flight.velocity;
    f.speed = flight.speed;
    f.speedRatio = clamp((flight.speed - 80) / 140, 0, 1);
    f.boost = flight.boosting;
    f.altitude = this.altitude;
    f.surfaceY = this.surfaceY ?? 0;
    f.overWater = this.overWater ?? true;
    f.turn = flight.steerX;
    f.time = this.time;
    f.jetVisible = this.jetHolder.visible;
    f.damage = this.state === 'playing' && this.maxHull > 1 && this.hull === 1 ? 0.5 : 0;
    if (this.state === 'menu') this.senseGround();
    fx.update(dt, f);

    this.blob.visible = this.quality === 'low' && this.jetHolder.visible && this.altitude < 60;
    if (this.blob.visible) {
      const spread = 1 + this.altitude / 40;
      this.blob.position.set(flight.position.x, f.surfaceY + 0.4, flight.position.z);
      this.blob.scale.set(6 * spread * (0.35 + 0.65 * Math.abs(Math.cos(flight.bank))), 1, 7.5 * spread);
      this.blob.rotation.y = -flight.yaw;
      this.blob.material.opacity = 0.6 * (1 - this.altitude / 60);
    }
  }

  updateAudio(real, paused) {
    const { flight } = this;
    const a = (this.audioFrame ??= {});
    const playing = this.state === 'playing';
    a.speedRatio = clamp((flight.speed - 80) / 140, 0, 1);
    a.throttle = flight.boosting ? 1 : 0.6;
    a.boost = flight.boosting;
    a.altitude = this.altitude;
    a.proximity = playing ? this.proximity : 0;
    a.inGame = playing || paused;
    a.paused = paused;
    a.intensity = playing
      ? clamp(this.score.multiplier / 8 + Canyon.difficulty(flight.d) * 0.4 + (flight.boosting ? 0.2 : 0), 0, 1)
      : 0;
    this.audio.update(real, a);
  }

  hudState() {
    const { hud, score, flight } = this;
    hud.score = Math.floor(score.score);
    hud.multiplier = score.multiplier;
    hud.chainTimer = clamp(score.chainLeft / CHAIN_TIME, 0, 1);
    hud.chainPoints = Math.floor(score.chainPoints);
    hud.speed = flight.speed;
    hud.altitude = this.altitude;
    hud.hull = this.hull;
    hud.maxHull = this.maxHull;
    hud.boost = flight.boost;
    hud.boosting = flight.boosting;
    hud.distance = flight.d - this.startD;
    hud.best = this.best;
    hud.bestIsDistance = this.mode.best === 'distance';
    hud.timer = this.timer;
    hud.radar = this.radar;
    hud.missile = this.missile;
    hud.proximity = this.proximity;
    hud.biome = this.lastBiome;
    hud.coins = score.coins;
    hud.mode = this.mode.id;
    hud.fps = this.fps;
    hud.rollReady = flight.rollCooldown <= 0;
    return hud;
  }
}
