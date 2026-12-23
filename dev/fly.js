// Shared helper for the pages in dev/: renderer + camera flying down the canyon at a fixed speed.
import * as THREE from 'three';
import { Canyon } from '../src/world/canyon.js';
export function flyer({ seed = 7, d = 0, speed = 110, height = 22 } = {}) {
  const q = new URLSearchParams(location.search);
  const canvas = document.body.appendChild(document.createElement('canvas'));
  document.body.style.cssText = 'margin:0;overflow:hidden;background:#000';
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.5, 6000);
  const canyon = new Canyon(Number(q.get('seed') ?? seed));
  const s = { renderer, scene, camera, canyon, position: new THREE.Vector3(), velocity: new THREE.Vector3(), time: 0,
    d: Number(q.get('d') ?? d), speed: Number(q.get('speed') ?? speed), height: Number(q.get('h') ?? height) };
  s.step = (dt) => {
    s.time += dt; s.d += s.speed * dt;
    const a = canyon.heading(s.d);
    s.velocity.set(Math.sin(a) * s.speed, 0, -Math.cos(a) * s.speed);
    s.position.set(canyon.centerX(s.d), s.height, -s.d);
    camera.position.set(canyon.centerX(s.d - 16), s.height + 4, -s.d + 16);
    camera.lookAt(canyon.centerX(s.d + 60), s.height, -s.d - 60);
  };
  s.step(0);
  return s;
}
