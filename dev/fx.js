// Workbench for the effects: a jet over plain water.
//   dev/fx.html?jet=levante&h=4&speed=120&boost=1&turn=0.9&quality=high&land=1&far=1 (200 km out)
//   &world=1 real scenery (&biome=night)   &cam=chase|side|front|high   &do=explode|sparks|splash|dust|pickup|near|flash  &every=1.5  &freeze=0.4 (seconds, stops time)
import * as THREE from 'three';
import { flyer } from './fly.js';
import { createJet } from '../src/jets/jets.js';
import { FX } from '../src/fx/FX.js';
import { World } from '../src/world/World.js';
import { BIOME_LENGTH } from '../src/world/biomeOrder.js';

const q = new URLSearchParams(location.search);
const num = (k, d) => Number(q.get(k) ?? d);
const f = flyer({ height: num('h', 4), speed: num('speed', 120), d: q.has('far') ? 200000 : 1500 });
const { scene, camera, renderer } = f;
renderer.shadowMap.type = THREE.PCFShadowMap;

const quality = q.get('quality') ?? 'high';
const real = q.has('world') ? new World({ scene, renderer, canyon: f.canyon, quality }) : null;
if (q.has('biome')) {
  let i = Math.floor(f.d / BIOME_LENGTH);
  while (f.canyon.biomes.id(i) !== q.get('biome')) i++;
  f.d = i * BIOME_LENGTH + 900;
}
const world = real ?? {
  sunDirection: new THREE.Vector3(num('sx', -0.5), num('sy', 0.55), num('sz', -0.65)).normalize(),
  sun: new THREE.DirectionalLight(0xffe9cf, 3),
  currentBiome: { fog: new THREE.Color(0xa9c3d6), ground: new THREE.Color(0xa07850) },
  exposure: 1,
};
if (!real) scene.background = new THREE.Color(0x9fc0da);
if (!real) {
  scene.fog = new THREE.Fog(0x9fc0da, 200, 1500);
  scene.add(world.sun, world.sun.target, new THREE.HemisphereLight(0xbfd8ff, 0x3c5a5a, 1));
  world.sun.castShadow = true;
  world.sun.shadow.mapSize.set(2048, 2048);
  Object.assign(world.sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 120 });
}

const land = q.has('land');
const plane = new THREE.Mesh(
  new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2),
  new THREE.MeshStandardMaterial({ color: land ? 0x9a7449 : 0x14505c, roughness: land ? 1 : 0.18, metalness: 0 }),
);
plane.receiveShadow = true;
if (!real) scene.add(plane);
// Posts on both banks, to feel the speed.
const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 26, 3).translate(0, 13, 0), new THREE.MeshStandardMaterial({ color: 0x8a6a50 }), 60);
posts.frustumCulled = false;
if (!real) scene.add(posts);
const m = new THREE.Matrix4();

const jet = createJet(q.get('jet') ?? 'levante', q.get('livery'), { quality });
scene.add(jet);
const fx = new FX({ scene, camera, renderer, quality });
fx.setJet(jet);
const state = { jet, position: f.position, velocity: f.velocity, speed: f.speed, speedRatio: 0, boost: false, altitude: f.height, surfaceY: 0, overWater: !land, turn: 0, time: 0, world };

const trigger = {
  explode: () => fx.explode(f.position, f.velocity),
  sparks: () => fx.sparks(new THREE.Vector3(3, 0, -2).add(f.position), new THREE.Vector3(-1, 0, 0)),
  splash: () => fx.splash(new THREE.Vector3(14, 0, -90).add(f.position), 1.2),
  dust: () => fx.dust(new THREE.Vector3(-14, 0, -90).add(f.position).setY(0), 1.4, world),
  pickup: () => fx.pickup(new THREE.Vector3(0, 0, -6).add(f.position), q.get('kind') ?? 'coin'),
  near: () => fx.nearMiss(new THREE.Vector3(5, 0.5, -4).add(f.position), 1),
  flash: () => fx.flash(0xffffff, 0.8),
  boost: () => { state.boost = !state.boost; },
};
const bar = document.body.appendChild(document.createElement('div'));
bar.style.cssText = 'position:fixed;left:8px;top:8px;display:flex;gap:4px;font:12px sans-serif';
for (const name of Object.keys(trigger)) {
  const b = bar.appendChild(document.createElement('button'));
  b.textContent = name;
  b.onclick = trigger[name];
}
if (q.has('shot')) bar.remove();

const CAMS = { side: [26, 5, 2], front: [9, 4, -20], high: [10, 24, 26], rear: [0, 5, 34], close: [5, 1.6, 13] };
const clock = new THREE.Clock();
let since = 0;
let total = 0;
const every = num('every', 1.5);
const freeze = num('freeze', 1e9);
let frames = 0;
let cost = 0;
renderer.info.autoReset = false;
window.fx = fx;
window.stats = () => ({ fps: frames / total, ms: cost / frames, calls: renderer.info.render.calls, tris: renderer.info.render.triangles });

function frame(dt) {
  total += dt;
  f.step(dt);
  const turn = num('turn', 0) * (q.has('wobble') ? Math.sin(total * 1.5) : 1);
  jet.position.copy(f.position);
  jet.rotation.set(num('pitch', 0), -f.canyon.heading(f.d), -turn * 1.1, 'YXZ');
  jet.userData.setControls(turn, Math.abs(turn) * 0.6, 0);
  const boost = state.boost || (q.has('boost') && total > num('boost', 0));
  jet.userData.setThrottle(boost ? 1.5 : 0.75);
  jet.userData.update(dt);
  const cam = CAMS[q.get('cam')];
  if (cam) {
    camera.position.set(f.position.x + cam[0], Math.max(1.2, f.position.y + cam[1]), f.position.z + cam[2]);
    camera.lookAt(f.position.x, f.position.y, f.position.z + (q.get('cam') === 'side' ? 6 : 0));
  } else {
    camera.position.y = f.position.y + 4.2;
    camera.position.add(fx.shakeOffset);
  }
  camera.updateMatrixWorld();
  if (real) real.update(dt, { position: f.position, d: f.d, time: f.time, camera });
  else {
    world.sun.position.copy(f.position).addScaledVector(world.sunDirection, 60);
    world.sun.target.position.copy(f.position);
  }
  plane.position.set(f.position.x, 0, f.position.z);
  for (let i = 0; i < 60; i++) {
    const d = (Math.floor(f.d / 40) + (i >> 1) - 3) * 40;
    posts.setMatrixAt(i, m.makeTranslation(f.canyon.centerX(d) + (i & 1 ? 34 : -34) - f.position.x, 0, -d - f.position.z));
  }
  posts.position.copy(f.position).setY(0);
  posts.instanceMatrix.needsUpdate = true;
  Object.assign(state, { speed: f.speed, speedRatio: THREE.MathUtils.clamp((f.speed - 60) / 160, 0, 1), altitude: f.position.y, turn, time: total });
  const was = state.boost;
  state.boost = boost;
  since += dt;
  if (q.has('do') && since > every) {
    since = 0;
    for (const name of q.get('do').split(',')) trigger[name]();
  }
  fx.update(dt, state);
  state.boost = was;
}

f.step(0);
if (real) real.prime(f.d);
if (freeze < 1e8) {
  // Deterministic still: simulate up to that moment and keep the picture.
  while (total < freeze) frame(1 / 60);
  renderer.setAnimationLoop(() => { renderer.info.reset(); fx.render(scene, camera, 0); });
} else {
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta());
    const t = performance.now();
    renderer.info.reset();
    frame(dt);
    fx.render(scene, camera, dt);
    cost += performance.now() - t;
    frames++;
  });
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  fx.resize(innerWidth, innerHeight, renderer.getPixelRatio());
});
