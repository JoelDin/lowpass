// The good things: race gates and pickups. Cyan, gold and mint, always glowing, so
// they never look like something that could hurt you.
import {
  AdditiveBlending, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry,
  Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3,
} from 'three';
import { Mesher } from './Mesher.js';

export const GATE_RADIUS = 11;
const PERFECT = 0.35; // share of the radius
const PICKUP_REACH = 7.5; // generous on purpose
const MAX_GATES = 16;
const MAX_PICKUPS = 220;

const m4 = new Matrix4();
const pos = new Vector3();
const scale = new Vector3();
const quat = new Quaternion();
const spin = new Quaternion();
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
const color = new Color();

const KINDS = {
  energy: { glow: [0.04, 0.5, 1], size: 12 },
  coin: { glow: [1, 0.42, 0.04], size: 9 },
  repair: { glow: [0.1, 1, 0.3], size: 16 },
};

/** Shiny material that lights itself: bright rim, moving glint, vertex colours. */
function gemMaterial() {
  return new ShaderMaterial({
    name: 'obstacle-gem',
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */ `
      attribute vec3 color;
      varying vec3 vC;
      varying vec3 vN;
      varying vec3 vV;
      #include <fog_pars_vertex>
      void main() {
        vC = color;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        vV = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC;
      varying vec3 vN;
      varying vec3 vV;
      uniform float uTime;
      #include <fog_pars_fragment>
      void main() {
        vec3 n = normalize(vN);
        float rim = pow(max(0.0, 1.0 - abs(dot(n, normalize(vV)))), 2.0);
        float top = 0.62 + 0.38 * n.y;
        float glint = pow(max(0.0, dot(n, normalize(vec3(0.35, 0.75, 0.55)))), 18.0);
        gl_FragColor = vec4(vC * (top + rim * 1.6) + vec3(1.0, 0.95, 0.85) * glint * 1.4, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    fog: true,
  });
}

/** Thin veil of energy inside a gate, with the perfect zone marked in the middle. */
function veilMaterial() {
  return new ShaderMaterial({
    name: 'obstacle-veil',
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */ `
      attribute vec4 aTint;
      varying vec2 vUv;
      varying vec4 vTint;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv * 2.0 - 1.0;
        vTint = aTint;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec4 vTint;
      uniform float uTime;
      #include <fog_pars_fragment>
      void main() {
        float r = length(vUv);
        if (r > 1.0) discard;
        float a = atan(vUv.y, vUv.x);
        float edge = pow(r, 6.0) * 0.55;
        float waves = pow(max(0.0, 0.5 + 0.5 * sin(r * 26.0 - uTime * 7.0)), 6.0) * 0.16 * r;
        float dash = step(0.35, fract(a * 1.2732 + uTime * 0.35));
        float inner = smoothstep(0.03, 0.0, abs(r - 0.35)) * dash * 0.95;
        float cross_ = smoothstep(0.012, 0.0, min(abs(vUv.x), abs(vUv.y))) * smoothstep(0.1, 0.09, r);
        float glow = (edge + waves + inner + cross_) * vTint.a;
        gl_FragColor = vec4(vTint.rgb * glow * 1.6, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef USE_FOG
          gl_FragColor.rgb *= smoothstep(1700.0, 500.0, vFogDepth);
        #endif
      }`,
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: 2, fog: true,
  });
}

function buildRing(m) {
  // Unit: radius of the opening is 1. White, coloured per instance.
  const tube = (r, w, n, from = 0, to = Math.PI * 2, z = 0) => {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const a = from + ((to - from) * i) / n;
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, z, r: w });
    }
    m.tube(pts, 7);
  };
  m.tint(0xffffff, 1);
  tube(1.03, 0.034, 56);
  m.tint(0xffffff, 0.4);
  for (let k = 0; k < 4; k++) tube(1.15, 0.022, 12, k * (Math.PI / 2) + 0.2, k * (Math.PI / 2) + 1.37);
  // Four darts pointing at the middle.
  m.tint(0xffffff, 1.3);
  for (let k = 0; k < 4; k++) {
    const a = k * (Math.PI / 2) + Math.PI / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    m.tube([{ x: c * 1.26, y: s * 1.26, z: 0, r: 0.085 }, { x: c * 1.06, y: s * 1.06, z: 0, r: 0.005 }], 4, { capStart: true });
  }
}

function buildEnergy(m) {
  m.tint(new Color(0.1, 1.05, 1.7));
  // Cut crystal: two pointed halves.
  m.tube([{ x: 0, y: -2, z: 0, r: 0.02 }, { x: 0, y: -0.35, z: 0, r: 1.05 }, { x: 0, y: 0.35, z: 0, r: 1.05 }, { x: 0, y: 2, z: 0, r: 0.02 }], 6);
  m.tint(new Color(0.75, 1.7, 2));
  const ring = [];
  for (let i = 0; i <= 28; i++) ring.push({ x: Math.cos((i / 28) * 6.2832) * 1.9, y: Math.sin((i / 28) * 6.2832) * 0.35, z: Math.sin((i / 28) * 6.2832) * 1.86, r: 0.12 });
  m.tube(ring, 5);
}

function buildCoin(m) {
  const gold = new Color(1.1, 0.5, 0.04);
  m.tint(gold);
  m.tube([{ x: 0, y: 0, z: -0.24, r: 1.75 }, { x: 0, y: 0, z: 0.24, r: 1.75 }], 28, { capStart: true, capEnd: true });
  m.tint(gold, 1.35);
  for (const z of [-0.3, 0.3]) {
    const ring = [];
    for (let i = 0; i <= 28; i++) ring.push({ x: Math.cos((i / 28) * 6.2832) * 1.55, y: Math.sin((i / 28) * 6.2832) * 1.55, z, r: 0.17 });
    m.tube(ring, 5);
    // A little jet stamped on it.
    m.box(0, 0.1, z, 0.32, 1.7, 0.2);
    m.box(0, -0.05, z, 1.7, 0.34, 0.2);
    m.box(0, -0.65, z, 0.85, 0.26, 0.2);
  }
}

function buildRepair(m) {
  m.tint(new Color(0.2, 1.4, 0.5));
  m.box(0, 0, 0, 2.6, 0.95, 0.95);
  m.box(0, 0, 0, 0.95, 2.6, 0.95);
  m.tint(new Color(1.3, 1.6, 1.4));
  for (let k = 0; k < 2; k++) {
    const ring = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * 6.2832;
      ring.push(k ? { x: Math.cos(a) * 2.5, y: Math.sin(a) * 2.5, z: 0, r: 0.13 } : { x: 0, y: Math.sin(a) * 2.5, z: Math.cos(a) * 2.5, r: 0.13 });
    }
    m.tube(ring, 6);
  }
}

export class Collectibles {
  constructor({ parent, sprites }) {
    this.sprites = sprites;
    this.gates = Array.from({ length: MAX_GATES }, () => ({ state: 0 }));
    this.items = Array.from({ length: MAX_PICKUPS }, () => ({ state: 0 }));
    this.gem = gemMaterial();
    this.veil = veilMaterial();
    this.ringMaterial = new MeshBasicMaterial({ name: 'obstacle-ring', vertexColors: true });
    const m = new Mesher(1);
    const instanced = (build, material, count) => {
      build(m);
      const mesh = new InstancedMesh(m.finish(), material, count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    };
    this.meshes = {
      energy: instanced(buildEnergy, this.gem, MAX_PICKUPS),
      coin: instanced(buildCoin, this.gem, MAX_PICKUPS),
      repair: instanced(buildRepair, this.gem, 8),
    };
    this.rings = instanced(buildRing, this.ringMaterial, MAX_GATES);
    this.rings.setColorAt(0, color.set(1, 1, 1));
    this.rings.instanceColor.setUsage(DynamicDrawUsage);
    const disc = new PlaneGeometry(2, 2);
    disc.setAttribute('aTint', new InstancedBufferAttribute(new Float32Array(MAX_GATES * 4), 4).setUsage(DynamicDrawUsage));
    this.veils = new InstancedMesh(disc, this.veil, MAX_GATES);
    this.veils.instanceMatrix.setUsage(DynamicDrawUsage);
    this.veils.frustumCulled = false;
    this.veils.renderOrder = 4;
    this.veils.count = 0;
    parent.add(...Object.values(this.meshes), this.rings, this.veils);
    this.reset();
  }

  reset() {
    for (const g of this.gates) g.state = 0;
    for (const p of this.items) p.state = 0;
    this.expected = 0; // index of the gate the player should take next
  }

  addGate(index, x, y, z, heading) {
    const g = this.gates.find((q) => q.state === 0);
    if (!g) return;
    Object.assign(g, { state: 1, index, x, y, z, heading, cos: Math.cos(heading), sin: Math.sin(heading), age: 0, perfect: false });
  }

  addPickup(kind, x, y, z) {
    const p = this.items.find((q) => q.state === 0);
    if (!p) return;
    Object.assign(p, { state: 1, kind, x, y, z, age: 0, phase: -z * 0.02 });
  }

  /** Checks what the jet flew through between two positions. */
  collect(from, to, emit) {
    const vx = to.x - from.x;
    const vy = to.y - from.y;
    const vz = to.z - from.z;
    const len2 = vx * vx + vy * vy + vz * vz || 1e-9;
    for (const g of this.gates) {
      if (g.state !== 1) continue;
      const a = -g.sin * (from.x - g.x) + g.cos * (from.z - g.z);
      const b = -g.sin * (to.x - g.x) + g.cos * (to.z - g.z);
      if (b > 0) continue;
      const t = a > 0 ? a / (a - b) : 1;
      const x = from.x + vx * t - g.x;
      const z = from.z + vz * t - g.z;
      const y = from.y + vy * t - g.y;
      const off = Math.hypot(g.cos * x + g.sin * z, y);
      const hit = a > 0 && off < GATE_RADIUS + 1;
      g.state = hit ? 2 : 3;
      g.age = 0;
      g.perfect = off < GATE_RADIUS * PERFECT;
      this.expected = g.index + 1;
      emit(hit ? 'gate' : 'gateMissed', g);
    }
    for (const p of this.items) {
      if (p.state !== 1) continue;
      if (p.z - to.z > 60) {
        p.state = 0;
        continue;
      }
      const t = Math.min(1, Math.max(0, ((p.x - from.x) * vx + (p.y - from.y) * vy + (p.z - from.z) * vz) / len2));
      const dx = from.x + vx * t - p.x;
      const dy = from.y + vy * t - p.y;
      const dz = from.z + vz * t - p.z;
      if (dx * dx + dy * dy + dz * dz > PICKUP_REACH * PICKUP_REACH) continue;
      p.state = 2;
      p.age = 0;
      emit('pickup', p);
    }
  }

  update(dt, time, jet, originZ) {
    const { halo } = this.sprites;
    this.gem.uniforms.uTime.value = this.veil.uniforms.uTime.value = time % 600;
    // --- gates
    const tint = this.veils.geometry.attributes.aTint;
    let n = 0;
    for (const g of this.gates) {
      if (g.state === 0) continue;
      g.age += dt;
      if ((g.state > 1 && g.age > 0.7) || g.z - jet.z > 80) {
        g.state = 0;
        continue;
      }
      let size = GATE_RADIUS * Math.min(1, 0.4 + g.age * 2);
      let alpha = 1;
      const next = g.index === this.expected;
      if (g.state === 3) color.setRGB(1.2, 0.12, 0.08);
      else if (next || g.state === 2) color.setRGB(1.7, 0.8, 0.08);
      else color.setRGB(0.04, 0.75, 1.3);
      if (g.state === 2) {
        const t = g.age / 0.7;
        size *= 1 + t * (g.perfect ? 1.4 : 0.7);
        alpha = 1 - t;
      } else if (g.state === 3) alpha = Math.max(0, 1 - g.age / 0.7);
      else if (next) alpha = 0.95 + 0.25 * Math.sin(time * 6);
      else alpha = 0.6;
      const roll = time * (next ? 0.9 : 0.35) + (g.state === 2 ? g.age * 5 : 0);
      quat.setFromAxisAngle(Y, -g.heading).multiply(spin.setFromAxisAngle(Z, roll));
      m4.compose(pos.set(g.x, g.y, g.z - originZ), quat, scale.setScalar(size));
      this.rings.setMatrixAt(n, m4);
      this.veils.setMatrixAt(n, m4);
      tint.setXYZW(n, color.r, color.g, color.b, alpha);
      this.rings.setColorAt(n, color.multiplyScalar(0.55 + 0.75 * alpha));
      n++;
    }
    this.rings.count = this.veils.count = n;
    this.rings.instanceMatrix.needsUpdate = this.veils.instanceMatrix.needsUpdate = true;
    this.rings.instanceColor.needsUpdate = tint.needsUpdate = true;

    // --- pickups
    for (const k in this.meshes) this.meshes[k].count = 0;
    for (const p of this.items) {
      if (p.state === 0) continue;
      const mesh = this.meshes[p.kind];
      let s = p.kind === 'repair' ? 1.25 : 1.1;
      let glow = 1;
      if (p.state === 2) {
        // Taken: flies into the jet and is gone.
        p.age += dt;
        if (p.age > 0.22) {
          p.state = 0;
          continue;
        }
        const k = Math.min(1, dt * 16);
        p.x += (jet.x - p.x) * k;
        p.y += (jet.y - p.y) * k;
        p.z += (jet.z - p.z) * k;
        s *= 1 - p.age / 0.22;
        glow = 2.2 * s;
      }
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      const y = p.y + Math.sin(time * 2.2 + p.phase) * 0.5;
      quat.setFromAxisAngle(Y, time * 2.6 + p.phase * 3);
      m4.compose(pos.set(p.x, y, p.z - originZ), quat, scale.setScalar(s));
      mesh.setMatrixAt(mesh.count++, m4);
      const { glow: c, size } = KINDS[p.kind];
      halo.put(p.x, y, p.z - originZ, size * (0.94 + 0.1 * Math.sin(time * 5 + p.phase * 5)), c[0], c[1], c[2], 0.32 * glow);
    }
    for (const k in this.meshes) this.meshes[k].instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const m of [...Object.values(this.meshes), this.rings, this.veils]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    for (const m of [this.gem, this.veil, this.ringMaterial]) m.dispose();
  }
}
