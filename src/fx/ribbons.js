// Vapour trails: camera-facing ribbons fed with one point per frame step from the wing tips.
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';
import { OUTPUT } from './common.js';

const POINTS = 72;

export class Ribbons {
  constructor(light, count) {
    this.count = count;
    this.origin = new Vector3();
    this.points = Array.from({ length: count }, () => ({ xyz: new Float64Array(POINTS * 3), strength: new Float32Array(POINTS), age: new Float32Array(POINTS), used: 0 }));
    const n = count * POINTS * 2;
    this.position = new Float32Array(n * 3);
    this.tangent = new Float32Array(n * 3);
    this.info = new Float32Array(n * 4); // side, strength, age, distance
    const index = [];
    for (let r = 0; r < count; r++) {
      for (let i = 0; i < POINTS - 1; i++) {
        const a = (r * POINTS + i) * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new BufferGeometry();
    for (const [name, array, size] of [['position', this.position, 3], ['tangent3', this.tangent, 3], ['info', this.info, 4]]) {
      const attribute = new BufferAttribute(array, size);
      attribute.setUsage(DynamicDrawUsage);
      geo.setAttribute(name, attribute);
    }
    geo.setIndex(index);
    this.mesh = new Mesh(geo, new ShaderMaterial({
      name: 'fx-ribbons',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { ...light },
      vertexShader: `
        attribute vec3 tangent3; attribute vec4 info; varying vec4 vInfo;
        void main() {
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          vec3 t = (viewMatrix * vec4(tangent3, 0.0)).xyz;
          vec2 dir = t.xy - t.z * p.xy / min(-0.5, p.z);
          float l = length(dir);
          dir = l > 1e-4 ? dir / l : vec2(1.0, 0.0);
          float width = 0.035 + info.z * 0.3;
          p.xy += vec2(-dir.y, dir.x) * info.x * width;
          vInfo = info;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        uniform vec3 uSunColor; uniform vec3 uAmbient; uniform sampler2D uNoise; varying vec4 vInfo;
        void main() {
          float across = max(0.0, 1.0 - vInfo.x * vInfo.x);
          float n = texture2D(uNoise, vec2(vInfo.w * 0.021, vInfo.x * 0.12 + 0.3)).r;
          float age = vInfo.z;
          float a = across * vInfo.y * exp(-age * 2.1) * smoothstep(0.0, 0.02, age + 0.012) * mix(1.0, smoothstep(0.25, 0.8, n), min(1.0, age * 2.0));
          if (a < 0.004) discard;
          gl_FragColor = vec4(uAmbient + uSunColor * 0.75, a * 0.8);
          ${OUTPUT}
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
    this.travelled = 0;
  }

  /** Pushes the current position of ribbon i (world space, doubles). */
  push(i, x, y, z, strength) {
    const p = this.points[i];
    p.xyz.copyWithin(3, 0, (POINTS - 1) * 3);
    p.strength.copyWithin(1, 0, POINTS - 1);
    p.age.copyWithin(1, 0, POINTS - 1);
    p.xyz[0] = x;
    p.xyz[1] = y;
    p.xyz[2] = z;
    p.strength[0] = strength;
    p.age[0] = 0;
    p.used = Math.min(POINTS, p.used + 1);
  }

  update(dt, center, speed) {
    this.travelled = (this.travelled + speed * dt) % 4096;
    this.origin.set(Math.round(center.x), 0, Math.round(center.z));
    this.mesh.position.copy(this.origin);
    let alive = false;
    for (let r = 0; r < this.count; r++) {
      const p = this.points[r];
      for (let i = 0; i < POINTS; i++) {
        p.age[i] += dt;
        const k = Math.min(i, Math.max(0, p.used - 1));
        const a = Math.max(0, k - 1);
        const b = Math.min(Math.max(0, p.used - 1), k + 1);
        const live = i < p.used && p.age[k] < 2.2 ? p.strength[k] : 0;
        if (live > 0.01) alive = true;
        for (let s = 0; s < 2; s++) {
          const v = (r * POINTS + i) * 2 + s;
          this.position[v * 3] = p.xyz[k * 3] - this.origin.x;
          this.position[v * 3 + 1] = p.xyz[k * 3 + 1];
          this.position[v * 3 + 2] = p.xyz[k * 3 + 2] - this.origin.z;
          this.tangent[v * 3] = p.xyz[a * 3] - p.xyz[b * 3];
          this.tangent[v * 3 + 1] = p.xyz[a * 3 + 1] - p.xyz[b * 3 + 1];
          this.tangent[v * 3 + 2] = p.xyz[a * 3 + 2] - p.xyz[b * 3 + 2];
          this.info[v * 4] = s ? 1 : -1;
          this.info[v * 4 + 1] = live;
          this.info[v * 4 + 2] = p.age[k];
          this.info[v * 4 + 3] = this.travelled - p.age[k] * speed;
        }
      }
    }
    this.mesh.visible = alive;
    if (alive) for (const name of ['position', 'tangent3', 'info']) this.mesh.geometry.attributes[name].needsUpdate = true;
  }

  clear() {
    for (const p of this.points) {
      p.used = 0;
      p.strength.fill(0);
    }
    this.mesh.visible = false;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
