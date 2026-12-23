// The world around the jet: streams canyon chunks, moves the sun and its shadows,
// and blends the mood from one biome to the next.
import { Box3, DirectionalLight, Frustum, Group, HemisphereLight, Matrix4, Vector3 } from 'three';
import { clearAtmosphere, createFog, writeAtmosphere } from './atmosphere.js';
import { BIOMES, createPalette, mixBiome } from './biomes.js';
import { BIOME_LENGTH } from './biomeOrder.js';
import { bakeTextures } from './textures.js';
import { CHUNK, GridTemplate, TerrainBuilder, TerrainChunk } from './terrain.js';
import { advanceFlow, createShared, createTerrainMaterial, createWaterMaterial, writePalettes } from './materials.js';
import { PropLibrary } from './props.js';
import { PropSet, Scatter } from './Scatter.js';
import { Sky } from './Sky.js';
import { Life } from './Life.js';
import { Environment } from './Environment.js';

const QUALITY = {
  low: { view: 1400, props: 520, detail: 40, texture: 512, shadow: 0, shadowRange: 1, budget: 1.2 },
  medium: { view: 1900, props: 1000, detail: 80, texture: 1024, shadow: 1536, shadowRange: 150, budget: 1.6 },
  high: { view: 2450, props: 1500, detail: 105, texture: 1024, shadow: 2048, shadowRange: 200, budget: 2 },
};
const BEHIND = 190; // metres kept behind the jet, for the chase camera
const FADE_ORDER = -20; // blended chunks go before every other transparent object
const SMALL_PROPS = 460; // stones, grass and bushes stop here

const wrapIndex = (i, n) => ((i % n) + n) % n;

export class World {
  constructor({ scene, renderer, canyon, quality = 'high' }) {
    this.scene = scene;
    this.renderer = renderer;
    this.canyon = canyon;

    this.group = new Group();
    this.group.name = 'World';
    this.group.matrixAutoUpdate = false;
    scene.add(this.group);
    this._oldFog = scene.fog;
    scene.fog = createFog();

    this.sun = new DirectionalLight(0xffffff, 3);
    this.sky = new HemisphereLight(0xffffff, 0xffffff, 2);
    scene.add(this.sun, this.sun.target, this.sky);
    this.environment = new Environment(renderer, scene);

    this.sunDirection = new Vector3(0, 1, 0);
    this.currentBiome = createPalette();
    this.exposure = 1;
    this._mix = {};
    this._right = new Vector3();
    this._upward = new Vector3();
    this._focus = new Vector3();
    this._frustum = new Frustum();
    this._matrix = new Matrix4();
    this._box = new Box3();
    this._d = 0;
    this._time = 0;

    this._build(quality);
    this._mood(0);
  }

  // ------------------------------------------------------------ public API

  /** Move the world along. Streams chunks within a small time budget per frame. */
  update(dt, { position, d, time, camera }) {
    this._d = d;
    this._time = time ?? this._time + dt;
    if (!this._covers(d)) this.prime(d);
    else this._stream(d, this.settings.budget);
    this._refreshChunks(d, camera);
    this._mood(d);
    this._aimSun(position, d);
    advanceFlow(this.shared, dt);
    const fall = this.shared.uFallFlow.value;
    fall.set((fall.x + dt * 0.16) % 1, (fall.y + dt * 0.3) % 1);
    this.shared.uBorder.value = this._border * BIOME_LENGTH + camera.position.z;
    this.life.update(dt, { d, camera, palette: this.currentBiome, canyon: this.canyon, pixelHeight: this.renderer.domElement.height });
  }

  /** Build everything visible around d right now. Takes a few hundred milliseconds. */
  prime(d) {
    this._d = d;
    this._stream(d, Infinity);
    this._refreshChunks(d);
    this._mood(d);
  }

  /** Start over with another canyon. The next prime() or update() fills it. */
  reset(canyon) {
    this.canyon = canyon;
    this._job = null;
    for (const c of this.chunks) {
      c.index = null;
      this._show(c, false);
    }
    this.life.birdD = -1;
  }

  setQuality(quality) {
    if (quality === this.quality) return;
    this._teardown();
    this._build(quality);
    this.prime(this._d);
  }

  /** Palette of the biome at d. Shared object inside a biome, a new blend near a border. */
  biomeAt(d) {
    const m = this.canyon.biomes.at(d, this._mix);
    if (m.t <= 0) return BIOMES[m.a];
    if (m.t >= 1) return BIOMES[m.b];
    return mixBiome(createPalette(), BIOMES[m.a], BIOMES[m.b], m.t);
  }

  /** Metres of world drawn ahead: anything spawned beyond this is invisible. */
  get viewDistance() {
    return this.settings.view;
  }

  dispose() {
    this._teardown();
    this.scene.remove(this.group, this.sun, this.sun.target, this.sky);
    this.sun.dispose();
    this.sky.dispose();
    this.environment.dispose();
    this.scene.fog = this._oldFog;
    clearAtmosphere();
  }

  // ------------------------------------------------------------ set-up

  _build(quality) {
    this.quality = quality;
    const q = (this.settings = QUALITY[quality]);
    this.textures = bakeTextures(this.renderer, q.texture);
    this.shared = createShared(this.textures);
    this.shared.uShadowRange.value = q.shadowRange;
    this.shared.uPropFar.value = q.props;
    this.materials = {
      terrain: createTerrainMaterial(this.shared, { quality, fade: false }),
      terrainFar: createTerrainMaterial(this.shared, { quality, fade: true }),
      water: createWaterMaterial(this.shared, { quality, fade: false }),
      waterFar: createWaterMaterial(this.shared, { quality, fade: true }),
    };
    this.grid = new GridTemplate(quality);
    this.builder = new TerrainBuilder(this.grid);
    this.library = new PropLibrary();
    this.scatter = new Scatter({ shared: this.shared, library: this.library, quality });

    // A ring of chunks: stretch i always lives in slot i mod n.
    const count = Math.ceil((q.view + BEHIND) / CHUNK) + 1;
    this.chunks = Array.from({ length: count }, () => {
      const c = new TerrainChunk(this.grid, this.materials);
      c.props = new PropSet(quality, this.library);
      c.ready = false;
      this.group.add(...c.meshes, ...c.props.slots.map((s) => s.mesh));
      return c;
    });
    this._job = null;

    this.dome = new Sky(this.textures.noise, quality);
    this.life = new Life(quality);
    this.group.add(this.dome.mesh, this.life.motes, this.life.birds);

    this.sun.castShadow = q.shadow > 0;
    if (q.shadow) {
      const s = this.sun.shadow;
      s.mapSize.set(q.shadow, q.shadow);
      s.map?.dispose();
      s.map = null;
      const r = q.shadowRange;
      Object.assign(s.camera, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 1100 });
      s.camera.updateProjectionMatrix();
      s.bias = -0.0006;
      s.normalBias = 0.5;
      s.radius = 2;
    }
  }

  _teardown() {
    for (const c of this.chunks) {
      if (c.props.fall) this.group.remove(c.props.fall);
      this.group.remove(...c.meshes, ...c.props.slots.map((s) => s.mesh));
      c.props.dispose();
      c.dispose();
    }
    this.chunks = [];
    this.group.remove(this.dome.mesh, this.life.motes, this.life.birds);
    this.dome.dispose();
    this.life.dispose();
    this.scatter.dispose();
    this.library.dispose();
    this.grid.nearIndex = this.grid.farIndex = this.grid.waterIndex = null;
    for (const m of Object.values(this.materials)) m.dispose();
    this.textures.dispose();
  }

  // ------------------------------------------------------------ streaming

  _first(d) {
    return Math.floor((d - BEHIND) / CHUNK);
  }

  _slot(index) {
    return this.chunks[wrapIndex(index, this.chunks.length)];
  }

  /** True if the ground right here exists. */
  _covers(d) {
    const i = Math.floor(d / CHUNK);
    for (let k = 0; k < 3; k++) {
      const c = this._slot(i + k);
      if (!c.ready || c.index !== i + k) return false;
    }
    return true;
  }

  /** Build missing chunks, nearest first, until `budget` milliseconds are spent. */
  _stream(d, budget) {
    const end = performance.now() + budget;
    const first = this._first(d);
    const last = first + this.chunks.length - 1;
    do {
      if (!this._job) {
        let index = null;
        // Ahead of the jet first, then what is behind it.
        const here = Math.floor(d / CHUNK);
        for (let i = here; i <= last && index === null; i++) if (this._slot(i).index !== i) index = i;
        for (let i = here - 1; i >= first && index === null; i--) if (this._slot(i).index !== i) index = i;
        if (index === null) return;
        const chunk = this._slot(index);
        this._show(chunk, false);
        this.builder.begin(chunk, index, this.canyon);
        this._job = { chunk, planting: false };
      }
      const { chunk } = this._job;
      if (!this._job.planting) {
        if (this.builder.step()) {
          this._job.planting = true;
          this.scatter.begin(chunk.props, chunk, this.canyon);
        }
      } else if (this.scatter.step()) {
        chunk.ready = true;
        chunk.setVisible(true);
        this._job = null;
      }
    } while (performance.now() < end);
  }

  _show(chunk, on) {
    chunk.ready = on;
    chunk.setVisible(on);
    for (const s of chunk.props.slots) s.mesh.visible = false;
    if (chunk.props.fall) chunk.props.fall.visible = false;
  }

  /** Level of detail and materials by distance. Cheap: a few comparisons per chunk. */
  _refreshChunks(d, camera) {
    const q = this.settings;
    const m = this.materials;
    if (camera) {
      camera.updateMatrixWorld();
      this._matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._frustum.setFromProjectionMatrix(this._matrix);
    }
    for (const chunk of this.chunks) {
      if (!chunk.ready) continue;
      // Chunks are wide and flat, so Three's bounding spheres would never cull them.
      const inView = !camera || this._frustum.intersectsBox(this._bounds(chunk));
      chunk.setVisible(inView);
      if (!inView) {
        for (const s of chunk.props.slots) s.mesh.visible = false;
        if (chunk.props.fall) chunk.props.fall.visible = false;
        continue;
      }
      const start = chunk.index * CHUNK - d;
      const away = Math.max(0, start, -start - CHUNK);
      const fading = away + CHUNK > q.view * 0.76;
      chunk.near.material = chunk.far.material = fading ? m.terrainFar : m.terrain;
      chunk.surface.material = fading ? m.waterFar : m.water;
      const order = fading ? FADE_ORDER : 0;
      for (const mesh of chunk.meshes) mesh.renderOrder = order;
      chunk.near.castShadow = away < q.shadowRange * 1.6;
      const { slots, fall, hasFall } = chunk.props;
      if (fall) fall.visible = hasFall;
      for (const s of slots) {
        const { mesh, rule } = s;
        const small = rule && (rule.near || rule.kind === 'reed' || rule.kind === 'bush');
        const reach = small ? Math.min(SMALL_PROPS, q.props) : q.props;
        mesh.visible = mesh.count > 0 && away < reach;
        if (!mesh.visible) continue;
        const close = away < q.detail * (small ? 0.6 : 1);
        mesh.geometry = close ? s.geometry.near : s.geometry.far;
        mesh.renderOrder = order;
        mesh.material = this.scatter.material(rule, fading);
        mesh.castShadow = away < 64 && rule.kind !== 'reed';
      }
    }
  }

  /** World box of a chunk, with room for what the camera moves before the frame is drawn. */
  _bounds(chunk) {
    const z = -chunk.index * CHUNK;
    const x = this.canyon.centerX(-z);
    this._box.min.set(x - 1600, -5, z - CHUNK - 12);
    this._box.max.set(x + 1600, 900, z + 12);
    return this._box;
  }

  // ------------------------------------------------------------ light and mood

  _mood(d) {
    const m = this.canyon.biomes.at(d, this._mix);
    const a = BIOMES[m.a];
    const b = BIOMES[m.b];
    const p = mixBiome(this.currentBiome, a, b, m.t);
    this._border = m.index + 1;
    if (this._paletteA !== a || this._paletteB !== b || this._paletteOwner !== this.shared) {
      writePalettes(this.shared, a, b);
      this._paletteA = a;
      this._paletteB = b;
      this._paletteOwner = this.shared;
    }
    this.sunDirection.copy(p.sunDir);
    this.exposure = p.exposure;
    this.sun.color.copy(p.sun);
    this.sun.intensity = p.sunPower;
    this.sky.color.copy(p.ambSky);
    this.sky.groundColor.copy(p.ambGround);
    this.sky.intensity = p.ambient * Math.PI * 0.55;
    this.scene.fog.color.copy(p.horizon);
    this.scene.fog.density = p.density;
    writeAtmosphere(p, p.sunDir, this.settings.view, this._time);
    this.environment.update(m);
  }

  /** Centre the shadow map ahead of the jet, moving in whole texels so edges don't crawl. */
  _aimSun(position, d) {
    const dir = this.sunDirection;
    const range = this.settings.shadowRange;
    const heading = this.canyon.heading(d);
    const f = this._focus.set(position.x + Math.sin(heading) * range * 0.72, 30, position.z - Math.cos(heading) * range * 0.72);
    if (this.sun.castShadow) {
      const r = this._right.set(dir.z, 0, -dir.x).normalize();
      const u = this._upward.crossVectors(dir, r);
      const texel = (range * 2) / this.settings.shadow;
      const x = f.dot(r);
      const y = f.dot(u);
      f.addScaledVector(r, Math.round(x / texel) * texel - x).addScaledVector(u, Math.round(y / texel) * texel - y);
    }
    this.sun.target.position.copy(f);
    this.sun.position.copy(f).addScaledVector(dir, 600);
    this.sun.updateMatrixWorld();
    this.sun.target.updateMatrixWorld();
  }
}
