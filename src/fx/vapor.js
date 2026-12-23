// Condensation: the cone that flashes around the jet when it lights the burner, and the mist
// that boils over the wings in hard turns. Both are children of the jet.
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, ShaderMaterial } from 'three';
import { OUTPUT } from './common.js';

const SEG = 40;
const ROWS = 10;

export class Vapor {
  constructor(light) {
    this.group = new Group();
    this.group.name = 'fx-vapor';
    this.age = 9;
    this.uniforms = { uAge: { value: 9 }, uLoad: { value: 0 }, uSpan: { value: 5 } };
    this.cone = new Mesh(grid(SEG, ROWS), new ShaderMaterial({
      name: 'fx-cone',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { ...light, ...this.uniforms },
      vertexShader: `
        uniform float uAge, uSpan; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          vUv = position.xy;
          float a = position.x * 6.28318;
          float grow = 1.0 - exp(-uAge * 7.0);
          float r = mix(0.9, uSpan * 1.1, pow(position.y, 0.85)) * mix(0.55, 1.1, grow);
          float z = mix(-3.2, 2.6, position.y) + uAge * 4.0;
          vec4 mv = modelViewMatrix * vec4(cos(a) * r, sin(a) * r * 0.8 + 0.1, z, 1.0);
          vN = normalMatrix * normalize(vec3(cos(a), sin(a), -0.75));
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uNoise; uniform vec3 uSunColor, uAmbient; uniform float uAge, uTime; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          float n = texture2D(uNoise, vec2(vUv.x * 3.0, vUv.y * 0.5 - uTime * 1.5)).r;
          // Soft both face on and at the very silhouette, so the shell has no hard outline.
          float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          float rim = smoothstep(0.1, 0.7, f) * smoothstep(1.0, 0.7, f);
          float life = smoothstep(0.0, 0.07, uAge) * smoothstep(0.62, 0.12, uAge);
          float a = life * smoothstep(0.0, 0.45, vUv.y) * smoothstep(1.0, 0.5, vUv.y) * (0.1 + rim) * smoothstep(0.25, 0.85, n + 0.12) * 0.6;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uAmbient * 0.9 + uSunColor * 0.7, a);
          ${OUTPUT}
        }`,
    }));
    // Two sheets above the wings.
    this.mist = new Mesh(grid(16, 12, true), new ShaderMaterial({
      name: 'fx-mist',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { ...light, ...this.uniforms },
      vertexShader: `
        attribute float side; uniform float uSpan, uLoad; varying vec2 vUv;
        void main() {
          vUv = position.xy;
          float x = mix(0.7, uSpan * 0.94, position.x);
          float z = mix(-1.8 + position.x * 2.6, 5.0 + position.x * 0.6, position.y);
          float y = 0.2 + sin(position.y * 3.1416) * 0.28 * uLoad + position.y * 0.1;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(x * side, y, z, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D uNoise; uniform vec3 uSunColor, uAmbient; uniform float uLoad, uTime; varying vec2 vUv;
        void main() {
          float n = texture2D(uNoise, vec2(vUv.x * 0.7, vUv.y * 0.35 - uTime * 1.9)).r;
          float m = texture2D(uNoise, vec2(vUv.x * 1.9, vUv.y * 0.8 - uTime * 3.1)).g;
          float shape = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.16, vUv.y) * smoothstep(1.0, 0.3, vUv.y);
          float a = shape * shape * smoothstep(0.75 - uLoad * 0.5, 1.35 - uLoad * 0.4, n * 0.8 + m * 0.35 + shape * 0.2) * uLoad * 0.75;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uAmbient + uSunColor * 0.75, a);
          ${OUTPUT}
        }`,
    }));
    for (const m of [this.cone, this.mist]) {
      m.frustumCulled = false;
      m.renderOrder = 5;
      m.visible = false;
      this.group.add(m);
    }
  }

  attach(jet) {
    this.uniforms.uSpan.value = jet.userData.span / 2;
    jet.add(this.group);
  }

  burst() {
    this.age = 0;
  }

  update(dt, load) {
    this.age += dt;
    this.uniforms.uAge.value = this.age;
    this.uniforms.uLoad.value += (load - this.uniforms.uLoad.value) * (1 - Math.exp(-dt * 7));
    this.cone.visible = this.age < 0.62;
    this.mist.visible = this.uniforms.uLoad.value > 0.03;
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.cone, this.mist]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

/** Unit grid in xy, optionally mirrored with a `side` attribute. */
function grid(nx, ny, twin = false) {
  const pos = [];
  const side = [];
  const index = [];
  for (const s of twin ? [1, -1] : [1]) {
    const base = side.length;
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= ny; j++) {
        pos.push(i / nx, j / ny, 0);
        side.push(s);
      }
    }
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const a = base + i * (ny + 1) + j;
        index.push(a, a + ny + 1, a + 1, a + 1, a + ny + 1, a + ny + 2);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('side', new BufferAttribute(new Float32Array(side), 1));
  geo.setIndex(index);
  return geo;
}
