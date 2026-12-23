// Thin streaks of dust in the air around the camera. They live in a box that wraps around, so
// a fixed handful of them reads as an endless volume.
import { AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { OUTPUT } from './common.js';

const BOX = [46, 26, 90];

export class SpeedLines {
  constructor(light, count) {
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    geo.setAttribute('seed', new InstancedBufferAttribute(seed, 4));
    this.uniforms = { uOffset: { value: new Vector3() }, uDir: { value: new Vector3(0, 0, -1) }, uAmount: { value: 0 }, uStretch: { value: 1 } };
    this.mesh = new Mesh(geo, new ShaderMaterial({
      name: 'fx-speedlines',
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { ...light, ...this.uniforms },
      vertexShader: `
        attribute vec4 seed; uniform vec3 uOffset, uDir; uniform float uAmount, uStretch; varying vec2 vUv; varying float vAlpha;
        const vec3 BOX = vec3(${BOX.map((v) => v.toFixed(1)).join(', ')});
        void main() {
          // World-anchored position wrapped into a box centred on the camera.
          vec3 p = (fract(seed.xyz - uOffset) - 0.5) * BOX;
          vec4 a = viewMatrix * vec4(p, 0.0);
          vec4 b = viewMatrix * vec4(p - uDir * uStretch * (0.6 + seed.w), 0.0);
          vec3 c = mix(a.xyz, b.xyz, position.y);
          vec2 dir = normalize(a.xy / max(0.6, -a.z) - b.xy / max(0.6, -b.z) + 1e-5);
          c.xy += vec2(-dir.y, dir.x) * position.x * max(0.012 * (0.5 + seed.w), -a.z * 0.0011);
          vUv = position.xy;
          // Keep the middle of the view clean and fade at the walls of the box.
          float off = length(a.xy) / max(1.0, -a.z);
          // Never thinner than a pixel or so: dim it instead.
          float thin = clamp(14.0 / max(1.0, -a.z), 0.25, 1.0);
          vAlpha = uAmount * smoothstep(0.1, 0.5, off) * smoothstep(0.5, 0.36, abs(p.z) / BOX.z) * step(0.0, uAmount - seed.w * 0.7) * (0.35 + 0.65 * seed.x) * thin;
          gl_Position = (a.z > -0.8 || b.z > -0.8 || vAlpha <= 0.0) ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(c, 1.0);
        }`,
      fragmentShader: `
        uniform vec3 uSunColor, uAmbient; varying vec2 vUv; varying float vAlpha;
        void main() {
          // Clamped: multisampling can evaluate just outside the quad.
          float a = max(0.0, 1.0 - vUv.x * vUv.x) * max(0.0, sin(vUv.y * 3.1416)) * vAlpha;
          gl_FragColor = vec4((uAmbient + uSunColor) * a * 0.45, 1.0);
          ${OUTPUT}
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
  }

  update(camera, dir, speed, amount) {
    const u = this.uniforms;
    u.uAmount.value = amount;
    this.mesh.visible = amount > 0.02;
    // Wrapped in double precision before it reaches the shader.
    const wrap = (v, size) => v / size - Math.floor(v / size);
    u.uOffset.value.set(wrap(camera.position.x, BOX[0]), wrap(camera.position.y, BOX[1]), wrap(camera.position.z, BOX[2]));
    u.uDir.value.copy(dir);
    u.uStretch.value = 1.2 + speed * 0.028;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
