// Workbench for the obstacles: http://localhost:5173/dev/obstacles.html
//   ?type=viaduct   one structure up close (any key of TYPES), or rocks | gates | pickups
//   ?dist=160       metres between the camera and it     ?side=40 &h=30  move the camera
//   ?level=0.5      difficulty used for its size         ?q=low|medium|high
//   ?night=1        dark palette                         ?biome=0..3
//   ?world=1        use the real World instead of the plain terrain drawn here
//   ?mode=race      fly a real run, with ?d= ?speed=     ?hold=1 stops the camera
import * as THREE from 'three';
import { flyer } from './fly.js';
import { Obstacles } from '../src/obstacles/Obstacles.js';
import { Spawner, neededHeight, neededWidth } from '../src/obstacles/spawner.js';
import { Site } from '../src/obstacles/site.js';
import { TYPES } from '../src/obstacles/structures/index.js';
import { modeById } from '../src/core/modes.js';
import { makeRng } from '../src/core/rng.js';

const q = new URLSearchParams(location.search);
const num = (k, v) => Number(q.get(k) ?? v);
const type = q.get('type');
const night = q.has('night');
const fly = flyer({ d: type ? 3000 : 0, speed: 110, height: 24 });
const { scene, camera, renderer, canyon } = fly;

const BIOMES = [
  { rock: 0x9a5b38, rockDark: 0x4f2b1e, ground: 0x6b7a35, fog: 0xe0b48c, sky: 0x8fb7d8, sun: 0xffe2b8 },
  { rock: 0x7d8288, rockDark: 0x41464f, ground: 0x4f7046, fog: 0xb9cddc, sky: 0x7fa9d6, sun: 0xfff4e0 },
  { rock: 0x8f8a80, rockDark: 0x57524c, ground: 0x7d8a48, fog: 0xd9d2c0, sky: 0x9cc4dd, sun: 0xfff0d0 },
  { rock: 0x3d3a40, rockDark: 0x1b1a20, ground: 0x3a4a2e, fog: 0x6b4a4a, sky: 0x3b3550, sun: 0xffa070 },
];
const biome = Object.fromEntries(Object.entries(BIOMES[num('biome', 0)]).map(([k, v]) => [k, new THREE.Color(v)]));
if (night) {
  biome.fog.set(0x0d1526);
  biome.sky.set(0x0a1020);
}

let world = null;
if (q.has('world')) {
  const { World } = await import('../src/world/World.js');
  world = new World({ scene, renderer, canyon, quality: q.get('q') ?? 'high' });
  world.prime(fly.d);
} else {
  world = { biomeAt: () => biome, currentBiome: biome, plain: true };
  scene.background = biome.fog;
  scene.fog = new THREE.FogExp2(biome.fog, 0.00065);
  scene.add(new THREE.HemisphereLight(night ? 0x223355 : biome.sky, biome.rockDark, night ? 0.8 : 1.9));
  const sun = new THREE.DirectionalLight(night ? 0x6f8fd0 : biome.sun, night ? 0.5 : 3.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -180, right: 180, top: 180, bottom: -180, near: 1, far: 900 });
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);
  world.sunlight = sun;
  terrain();
}

const obstacles = new Obstacles({ scene, canyon, world, quality: q.get('q') ?? 'high' });
Object.assign(window, { obstacles, fly, THREE, world });

if (type) showcase();
else obstacles.configure({ ...modeById(q.get('mode') ?? 'endless').obstacles, startAt: num('startAt', Math.max(600, fly.d + 300)) });
if (!type) obstacles.prime(fly.d);

/** Puts one structure of the wanted type ahead and nothing else. */
function showcase() {
  const off = { rocks: 0, structures: 0, gates: 0, pickups: 0, startAt: 1e9 };
  if (type === 'rocks') off.rocks = num('density', 1);
  if (type === 'gates') Object.assign(off, { gates: 1, pickups: 1 });
  if (type === 'pickups') off.pickups = 1;
  obstacles.configure(off);
  const level = num('level', 0.3);
  if (['rocks', 'gates', 'pickups'].includes(type)) {
    const s = new Spawner(canyon, { ...off, startAt: fly.d + 500 }, obstacles.spawner.out);
    for (let i = 0; i < 6; i++) {
      if (type === 'rocks') s.cursor = s.rocks(true, level).end + 260;
      else {
        s.leadTo(s.cursor + 420, null, 18, level, 'rest');
        s.cursor += 420;
      }
    }
    s.cursor = 1e9;
    obstacles.spawner = s;
    return;
  }
  const rng = makeRng(num('n', 1) * 7919);
  for (let d = fly.d + 200; d < fly.d + 60000; d += 40) {
    const site = new Site(canyon, d);
    const seed = Math.floor(rng() * 4294967296);
    const blueprint = TYPES[type].design(site, makeRng(seed), { level, easy: false, needW: neededWidth(level), needH: neededHeight(level) });
    if (!blueprint) continue;
    obstacles.spawner.out.structure(type, site, blueprint, seed);
    fly.d = d - num('dist', 170) - blueprint.z1;
    fly.site = site;
    fly.blueprint = blueprint;
    if (q.has('colliders')) drawColliders(obstacles.structures[0]);
    return;
  }
  console.error(`no place found for ${type}`);
}

/** Red dots wherever the distance function says there is a surface. */
function drawColliders(s) {
  const pts = [];
  const p = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < 160000; i++) {
    p.x = (Math.random() - 0.5) * 240;
    p.y = Math.random() * 110;
    p.z = s.z0 - 4 + Math.random() * (s.z1 - s.z0 + 8);
    if (Math.abs(s.distance(p.x, p.y, p.z)) < 0.25) pts.push(p.x, p.y, p.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  s.group.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xff00ff, size: 0.7, depthTest: false })));
}

/** Terrain and water good enough to judge an obstacle against. */
function terrain() {
  const size = 2600;
  const nx = 160;
  const nz = 420;
  const g = new THREE.PlaneGeometry(1, 1, nx, nz);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const base = fly.d;
  const cx = canyon.centerX(base);
  const c = new THREE.Color();
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i;
      const u = (i / nx) * 2 - 1;
      const d = base - 200 + (j / nz) * size;
      const x = canyon.centerX(d) + Math.sign(u) * (Math.abs(u) ** 1.7) * 700;
      const y = canyon.height(x, -d);
      pos.setXYZ(k, x - cx, y, -(d - base));
      const slope = Math.abs(canyon.height(x + 3, -d) - canyon.height(x - 3, -d)) / 6;
      c.copy(biome.ground).lerp(biome.rock, Math.min(1, slope * 1.2)).multiplyScalar(0.8 + 0.25 * Math.sin(y * 0.4));
      c.toArray(col, k * 3);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  land.position.set(cx, 0, -base);
  land.receiveShadow = true;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 6000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: night ? 0x0a1a26 : 0x2f6f78, roughness: 0.25, metalness: 0.1 }));
  water.position.set(cx, 0, -base);
  water.receiveShadow = true;
  scene.add(land, water);
}

// ?stats=1 logs the cost of the obstacles: draw calls, triangles, milliseconds.
const cost = { frames: 0, sum: 0, max: 0, calls: 0, triangles: 0 };
if (q.has('stats')) setInterval(() => {
  console.log(`update avg ${(cost.sum / cost.frames).toFixed(2)} ms, max ${cost.max.toFixed(1)} ms; whole scene ${renderer.info.render.calls} calls, ${(renderer.info.render.triangles / 1000).toFixed(0)}k triangles; obstacles ${cost.calls} calls, ${(cost.triangles / 1000).toFixed(0)}k; ${cost.frames} frames`);
  cost.frames = cost.sum = cost.max = 0;
}, 1900);

function measure(ms) {
  cost.frames++;
  cost.sum += ms;
  cost.max = Math.max(cost.max, ms);
  cost.calls = cost.triangles = 0;
  obstacles.group.traverse((o) => {
    if (!o.isMesh || o.count === 0) return;
    cost.calls++;
    cost.triangles += ((o.geometry.index?.count ?? 0) / 3) * (o.count ?? (o.geometry.isInstancedBufferGeometry ? o.geometry.instanceCount : 1));
  });
}

// ?swap=low changes the quality after two seconds, and ?leak=1 checks dispose().
if (q.has('swap')) setTimeout(() => obstacles.setQuality(q.get('swap')), 2000);
if (q.has('leak')) setTimeout(() => {
  const before = { ...renderer.info.memory };
  for (let i = 0; i < 6; i++) {
    obstacles.reset(canyon);
    obstacles.prime(fly.d);
    renderer.render(scene, camera);
  }
  const { geometries, textures } = renderer.info.memory;
  obstacles.dispose();
  renderer.info.reset();
  console.log(`geometries ${before.geometries} -> ${geometries} after 6 resets -> ${renderer.info.memory.geometries} disposed; textures ${before.textures} -> ${textures} -> ${renderer.info.memory.textures}`);
  frame = () => {};
}, 2500);

const clock = { last: performance.now() };
const hold = q.has('hold') || (type && !['rocks', 'gates', 'pickups'].includes(type) && !q.has('go'));
let frame = () => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - clock.last) / 1000);
  clock.last = now;
  if (hold) {
    const speed = fly.speed;
    fly.speed = 0;
    fly.step(dt);
    fly.speed = speed;
  } else fly.step(dt);
  camera.position.x += num('side', 0);
  if (q.has('yaw')) camera.rotation.y += num('yaw', 0);
  if (q.has('look')) camera.lookAt(fly.site.x, num('look', 30), fly.site.z);
  fly.velocity.setLength(hold ? 0.001 : fly.speed);
  const t0 = performance.now();
  obstacles.update(dt, { position: fly.position, velocity: fly.velocity, d: fly.d, time: fly.time, difficulty: 0 });
  if (q.has('stats')) measure(performance.now() - t0);
  obstacles.events.length = 0;
  if (world.plain) {
    const s = world.sunlight;
    s.target.position.set(fly.position.x, 0, fly.position.z - 130);
    s.position.copy(s.target.position).add(new THREE.Vector3(-180, 260, 130));
  } else world.update(dt, { position: fly.position, d: fly.d, time: fly.time, camera });
  renderer.toneMappingExposure = world.exposure ?? 1;
  renderer.render(scene, camera);
  requestAnimationFrame(() => frame());
};
frame();
