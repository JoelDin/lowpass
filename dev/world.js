// Fly through the world without a game.
// ?d=5000 start distance, ?seed=7, ?speed=110, ?h=22 height, ?q=low|medium|high,
// ?x=0 sideways offset, ?yaw=0 ?pitch=0 camera turn in degrees, ?biome=night first segment with that biome,
// ?bench=1 logs frame times, ?gate=1 adds plain bridges, ?fx=1 draws through the game's post-processing.
import * as THREE from 'three';
import { World } from '../src/world/World.js';
import { BIOME_LENGTH } from '../src/world/biomeOrder.js';
import { flyer } from './fly.js';

const query = new URLSearchParams(location.search);
const num = (k, v) => Number(query.get(k) ?? v);
const fly = flyer({ height: 20 });
const { renderer, scene, camera, canyon } = fly;
const world = new World({ scene, renderer, canyon, quality: query.get('q') ?? 'high' });

if (query.get('biome')) {
  let i = Math.floor(fly.d / BIOME_LENGTH);
  while (canyon.biomes.id(i) !== query.get('biome')) i++;
  fly.d = i * BIOME_LENGTH + num('into', 700);
}
fly.step(0);

// A stand-in jet and a post, to judge scale and shadows.
const jet = new THREE.Mesh(new THREE.ConeGeometry(1.2, 13, 8).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8dde4, roughness: 0.5 }));
const wing = new THREE.Mesh(new THREE.BoxGeometry(10, 0.3, 3), jet.material);
jet.add(wing);
jet.castShadow = wing.castShadow = true;
jet.visible = !query.has('nojet');
scene.add(jet);

const fx = query.has('fx') ? new (await import('../src/fx/FX.js')).FX({ scene, camera, renderer, quality: query.get('q') ?? 'high' }) : null;
fx?.resize(innerWidth, innerHeight, 1);

const t0 = performance.now();
world.prime(fly.d);
const primeMs = performance.now() - t0;

const frames = [];
const updates = [];
let last = performance.now();
renderer.info.autoReset = false;
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  frames.push(now - last);
  last = now;
  fly.step(dt);
  camera.position.x += num('x', 0);
  fly.position.x += num('x', 0);
  camera.position.y = Math.max(camera.position.y, canyon.surface(camera.position.x, camera.position.z) + 2);
  camera.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, (-num('yaw', 0) * Math.PI) / 180);
  camera.rotateX((num('pitch', 0) * Math.PI) / 180);
  camera.updateMatrixWorld();
  jet.position.copy(fly.position);
  jet.rotation.y = -canyon.heading(fly.d);
  const u0 = performance.now();
  world.update(dt, { position: fly.position, d: fly.d, time: fly.time, camera });
  updates.push(performance.now() - u0);
  renderer.toneMappingExposure = world.exposure;
  renderer.info.reset();
  if (fx) fx.render(scene, camera, dt);
  else renderer.render(scene, camera);
});

/** Frame statistics since the last call. */
window.stats = () => {
  const sorted = (a) => a.slice(3).sort((x, y) => x - y);
  const pick = (a, p) => +(a[Math.floor((a.length - 1) * p)] ?? 0).toFixed(2);
  const f = sorted(frames);
  const u = sorted(updates);
  const out = {
    frames: f.length, frameMedian: pick(f, 0.5), frame99: pick(f, 0.99), frameMax: pick(f, 1),
    updateMedian: pick(u, 0.5), update99: pick(u, 0.99), updateMax: pick(u, 1),
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, primeMs: +primeMs.toFixed(0), d: Math.round(fly.d), biome: world.currentBiome.id,
  };
  frames.length = updates.length = 0;
  return out;
};
// Bridge-like post and lintel in a plain standard material, to check readability.
if (query.has('gate')) {
  const m = new THREE.MeshStandardMaterial({ color: world.biomeAt(fly.d).rock, roughness: 0.9 });
  for (let i = 1; i < 14; i++) {
    const d = fly.d + i * 160;
    const g = new THREE.Group();
    for (const [x, y, w, h] of [[-30, 18, 7, 44], [30, 18, 7, 44], [0, 40, 78, 7]]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), m);
      box.position.set(x, y, 0);
      box.castShadow = box.receiveShadow = true;
      g.add(box);
    }
    g.position.set(canyon.centerX(d), 0, -d);
    g.rotation.y = -canyon.heading(d);
    scene.add(g);
  }
}
window.world = world;
window.fly = fly;
if (query.has('bench')) setInterval(() => console.log(JSON.stringify(window.stats())), 4000);
