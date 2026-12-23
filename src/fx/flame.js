// Exhaust plumes. Each nozzle has a small box; the fragment shader marches through it adding up
// a glowing jet with shock diamonds, so the flame looks right from any side, even from behind.
import { AdditiveBlending, BoxGeometry, Color, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import { OUTPUT_LIGHT } from './common.js';

const VERTEX = `
  uniform vec2 uSize; uniform float uLength;
  varying vec3 vPos; varying vec3 vCam;
  void main() {
    // The box is modelled from -1 to 1 across and 0 to 1 along +Z.
    vPos = vec3(position.xy * (uSize * 1.7 + 0.12), position.z * uLength);
    vCam = (inverse(modelViewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vPos, 1.0);
  }`;

const FRAGMENT = `
  uniform vec2 uSize; uniform float uLength; uniform float uPower; uniform float uBurn; uniform float uTime; uniform float uSeed;
  uniform vec3 uCore; uniform vec3 uSheath; uniform sampler2D uNoise;
  varying vec3 vPos; varying vec3 vCam;
  void main() {
    vec3 dir = normalize(vPos - vCam);
    vec3 box = vec3(uSize * 1.7 + 0.12, uLength);
    vec3 inv = 1.0 / (dir + step(abs(dir), vec3(1e-5)) * 1e-5);
    vec3 a = (vec3(-box.xy, 0.0) - vPos) * inv;
    vec3 b = (vec3(box.xy, box.z) - vPos) * inv;
    vec3 far = max(a, b);
    float dist = max(0.0, min(far.x, min(far.y, far.z)));
    float stepLen = dist / float(STEPS);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec3 sum = vec3(0.0);
    float radius = min(uSize.x, uSize.y);
    float cell = sqrt(uSize.x * uSize.y) * mix(3.0, 4.2, uBurn);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = vPos + dir * stepLen * (float(i) + jitter);
      float t = clamp(p.z / uLength, 0.0, 1.0);
      vec2 q = p.xy / uSize;
      float r0 = length(q);
      float wob = texture2D(uNoise, vec2(p.z * 0.05 - uTime * 2.3 + uSeed, 0.5 + r0 * 0.05)).r - 0.5;
      float width = mix(0.9, 0.34, t) + 0.1 * sin(min(1.0, t * 3.0) * 3.1416);
      float r = r0 / (width * (1.0 + wob * 0.5 * smoothstep(0.05, 0.6, t)));
      float fade = pow(1.0 - t, 1.7) * smoothstep(0.0, 0.03, t);
      float core = exp(-r * r * 5.5);
      float sheath = exp(-r * r * 1.7) * smoothstep(1.7, 0.9, r);
      // Shock diamonds: bright lens at each node, dark waist between them.
      float c = abs(fract(p.z / cell - 0.32) - 0.5);
      float gem = smoothstep(0.34, 0.0, c + r * 0.42) * exp(-t * 2.2);
      // Blue at the root, turning into the warm sheath further back.
      vec3 body = mix(uCore, uSheath * vec3(1.0, 1.35, 1.6), smoothstep(0.0, 0.3, t) * uBurn);
      sum += (body * core * 0.9 + uSheath * sheath * (0.5 + wob) * mix(0.12, 0.6, uBurn) + vec3(1.0, 0.8, 0.5) * gem * 4.0 * uBurn) * fade;
    }
    sum *= stepLen / radius * uPower;
    gl_FragColor = vec4(sum, 1.0);
    ${OUTPUT_LIGHT}
  }`;

const GLOW_FRAGMENT = `
  uniform vec3 uColor; varying vec2 vUv;
  void main() {
    float r = length(vUv);
    float g = max(0.0, 1.0 - r);
    gl_FragColor = vec4(uColor * (g * g * g * 0.5 + pow(g, 9.0) * 2.0), 1.0);
    ${OUTPUT_LIGHT}
  }`;

export class Flames {
  constructor(light, quality) {
    this.light = light;
    this.group = new Group();
    this.group.name = 'fx-flames';
    this.steps = quality === 'low' ? 10 : 14;
    this.box = new BoxGeometry(2, 2, 1).translate(0, 0, 0.5);
    this.plane = new PlaneGeometry(2, 2);
    // Drawn straight to the screen, each layer is tone mapped on its own and adds up brighter.
    this.gain = quality === 'low' ? 0.7 : 1;
    this.items = [];
    this.power = 0.3;
    this.burn = 0;
  }

  attach(jet) {
    this.detach();
    const { nozzles, nozzleSizes, flame } = jet.userData;
    const core = new Color(flame?.core ?? 0x4f8cff);
    const sheath = new Color(flame?.sheath ?? 0xff7a1c);
    nozzles.forEach((n, i) => {
      const size = nozzleSizes?.[i]?.clone() ?? new Vector2(0.45, 0.45);
      const material = new ShaderMaterial({
        name: 'fx-flame',
        defines: { STEPS: this.steps },
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { ...this.light, uSize: { value: size }, uLength: { value: 2 }, uPower: { value: 0 }, uBurn: { value: 0 }, uSeed: { value: i * 0.37 }, uCore: { value: core }, uSheath: { value: sheath } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
      });
      const mesh = new Mesh(this.box, material);
      mesh.position.copy(n);
      mesh.position.z -= 0.06;
      mesh.renderOrder = 6;
      mesh.frustumCulled = false;
      const glow = new Mesh(this.plane, new ShaderMaterial({
        name: 'fx-glow',
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { uColor: { value: new Color() }, uRadius: { value: 1 } },
        vertexShader: `uniform float uRadius; varying vec2 vUv;
          void main() { vUv = position.xy; vec4 p = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); p.xy += position.xy * uRadius; p.z += 0.4; gl_Position = projectionMatrix * p; }`,
        fragmentShader: GLOW_FRAGMENT,
      }));
      glow.position.copy(n);
      glow.position.z += 0.25;
      glow.renderOrder = 7;
      glow.frustumCulled = false;
      this.group.add(mesh, glow);
      this.items.push({ mesh, glow, size: Math.sqrt(size.x * size.y), core, sheath });
    });
    jet.add(this.group);
  }

  detach() {
    for (const { mesh, glow } of this.items) {
      mesh.material.dispose();
      glow.material.dispose();
    }
    this.items.length = 0;
    this.group.clear();
    this.group.removeFromParent();
  }

  /** throttle 0..1 dry, boost turns the afterburner on. */
  update(dt, throttle, boost, time) {
    const k = 1 - Math.exp(-dt * (boost ? 9 : 5));
    this.burn += ((boost ? 1 : 0) - this.burn) * k;
    this.power += ((boost ? 1 : 0.12 + throttle * 0.3) - this.power) * k;
    const flicker = 0.93 + 0.05 * Math.sin(time * 71) + 0.04 * Math.sin(time * 113 + 1);
    for (const { mesh, glow, size, core, sheath } of this.items) {
      const u = mesh.material.uniforms;
      u.uPower.value = this.power * flicker * 1.15 * this.gain;
      u.uBurn.value = this.burn;
      u.uLength.value = Math.min(10, (1.6 + this.power * 5 + this.burn * 9) * (0.35 + size)) * (0.97 + 0.03 * flicker);
      glow.material.uniforms.uRadius.value = size * (1.8 + this.burn * 3.6) * flicker;
      glow.material.uniforms.uColor.value.copy(core).multiplyScalar(0.5).lerp(sheath, this.burn).multiplyScalar(0.12 + this.burn * 0.9);
    }
  }

  dispose() {
    this.detach();
    this.box.dispose();
    this.plane.dispose();
  }
}
