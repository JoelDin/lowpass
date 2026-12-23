// Turntable for looking at the jets.
//   dev/jets.html                      grid with every jet
//   ?jet=levante&livery=ocaso          one jet, turning
//   &angle=rear|front|side|top|under|iso or degrees   fixed view   &views=1  four views at once
//   &throttle=1.4 &roll=1 &pitch=1 &yaw=1 &sweep=1 &quality=low &all=1 (all liveries)
import * as THREE from 'three';
import { JETS, createJet } from '../src/jets/jets.js';

const q = new URLSearchParams(location.search);
document.body.style.cssText = 'margin:0;overflow:hidden;background:#000';
const renderer = new THREE.WebGLRenderer({ canvas: document.body.appendChild(document.createElement('canvas')), antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setScissorTest(true);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fa6b8);
const sun = new THREE.DirectionalLight(0xfff0dc, 2.8);
sun.position.set(-9, 16, -6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 50 });
scene.add(sun, new THREE.HemisphereLight(0xbfd8ff, 0x5a4a38, 0.55));

const VIEWS = { rear: [180, 14], rear34: [148, 18], front: [32, 12], side: [90, 3], left: [-90, 3], top: [180, 88.9], under: [140, -35], iso: [215, 30], nose: [0, 4] };
const camera = new THREE.PerspectiveCamera(24, 1, 0.5, 200);
function aim(deg, elevation, dist, target) {
  const a = THREE.MathUtils.degToRad(deg);
  const e = THREE.MathUtils.degToRad(elevation);
  camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)).multiplyScalar(dist).add(target);
  camera.lookAt(target);
}

const quality = q.get('quality') ?? 'high';
const only = q.get('jet');
const list = [];
const t0 = performance.now();
for (const jet of JETS) {
  if (only && jet.id !== only) continue;
  const liveries = q.has('all') ? jet.liveries : [jet.liveries.find((l) => l.id === q.get('livery')) ?? jet.liveries[0]];
  for (const l of liveries) {
    const t = performance.now();
    const model = createJet(jet.id, l.id, { quality });
    let tris = 0;
    model.traverse((o) => { if (o.isMesh) tris += o.geometry.index.count / 3; });
    console.log(jet.id, l.id, `${tris | 0} tris`, `${model.userData.span.toFixed(1)} x ${model.userData.length.toFixed(1)} m`, `${(performance.now() - t).toFixed(0)} ms`);
    model.visible = false;
    scene.add(model);
    list.push(model);
  }
}
console.log(`built in ${(performance.now() - t0).toFixed(0)} ms`);

const tiles = [];
if (list.length === 1) {
  const angle = q.get('angle');
  const views = q.has('views') ? ['rear34', 'front', 'side', 'top'] : [angle];
  for (const v of views) tiles.push({ model: list[0], view: VIEWS[v] ?? (v ? [Number(v), 14] : null) });
} else {
  const view = VIEWS[q.get('angle')] ?? VIEWS.rear34;
  for (const model of list) tiles.push({ model, view });
}
const cols = tiles.length === 1 ? 1 : tiles.length <= 4 ? 2 : Math.ceil(Math.sqrt(tiles.length * 1.3));
const rows = Math.ceil(tiles.length / cols);
const target = new THREE.Vector3(0, 0.5, Number(q.get('tz') ?? 0));
const clock = new THREE.Clock();
let time = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta());
  time += dt;
  const w = innerWidth / cols;
  const h = innerHeight / rows;
  for (const model of list) {
    model.userData.setThrottle(Number(q.get('throttle') ?? 0.7));
    model.userData.setControls(Number(q.get('roll') ?? 0), Number(q.get('pitch') ?? 0), Number(q.get('yaw') ?? 0));
    if (q.has('sweep')) model.userData.setSweep(Number(q.get('sweep')));
    model.userData.update(dt);
  }
  tiles.forEach(({ model, view }, i) => {
    model.visible = true;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const [a, e] = view ?? [time * 25, 14];
    aim(a, e, Number(q.get('dist') ?? (only ? 36 : 30)) / Math.min(1.1, camera.aspect / 1.6), target);
    const x = (i % cols) * w;
    const y = innerHeight - (Math.floor(i / cols) + 1) * h;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    renderer.render(scene, camera);
    model.visible = false;
  });
});
