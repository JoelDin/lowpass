// The signature effect: flying low tears the river open. Two pieces share the jet's recent path:
//  - `foam`, a strip lying on the water with a churned middle and two spreading arms (the V)
//  - `walls`, two curtains of water thrown up and outwards that ride along with the jet
// Droplets and mist come from the particle pool (see FX.js).
import { BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3 } from 'three';
import { OUTPUT } from './common.js';

const POINTS = 56;
const SPACING = 5; // metres between stored points
const COLUMNS = 12;
const WALL_U = 44;
const WALL_V = 14;

export class Wake {
  constructor(light) {
    this.origin = new Vector3();
    // Path history: x, z, strength, age, direction.
    this.path = Array.from({ length: POINTS }, () => ({ x: 0, z: 0, s: 0, age: 9, dx: 0, dz: -1 }));
    this.used = 0;
    this.travel = 0;
    this.since = 0;
    this.strength = 0;
    this.#buildFoam(light);
    this.#buildWalls(light);
  }

  #buildFoam(light) {
    const n = POINTS * COLUMNS;
    this.position = new Float32Array(n * 3);
    this.info = new Float32Array(n * 4); // across -1..1, strength, age, along
    const index = [];
    for (let i = 0; i < POINTS - 1; i++) {
      for (let j = 0; j < COLUMNS - 1; j++) {
        const a = i * COLUMNS + j;
        index.push(a, a + COLUMNS, a + 1, a + 1, a + COLUMNS, a + COLUMNS + 1);
      }
    }
    const geo = new BufferGeometry();
    for (const [name, array, size] of [['position', this.position, 3], ['info', this.info, 4]]) {
      const attribute = new BufferAttribute(array, size);
      attribute.setUsage(DynamicDrawUsage);
      geo.setAttribute(name, attribute);
    }
    geo.setIndex(index);
    this.foam = new Mesh(geo, new ShaderMaterial({
      name: 'fx-foam',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -8,
      uniforms: { ...light },
      vertexShader: `
        attribute vec4 info; varying vec4 vInfo;
        void main() { vInfo = info; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform sampler2D uNoise; uniform vec3 uSunColor; uniform vec3 uAmbient; uniform float uTime; varying vec4 vInfo;
        void main() {
          float x = abs(vInfo.x);
          float age = vInfo.z;
          float half_ = 1.6 + age * 17.0;
          vec2 uv = vec2(vInfo.x * half_ * 0.055, vInfo.w * 0.03);
          vec4 n = texture2D(uNoise, uv);
          vec4 m = texture2D(uNoise, uv * 2.7 + vec2(0.31, uTime * 0.05));
          // Arms of the V, the churned middle and thin ripples between them.
          float arm = smoothstep(0.13 + 0.05 * age, 0.0, abs(x - 0.86)) * (0.55 + n.r);
          float middle = smoothstep(0.34, 0.0, x) * exp(-age * 2.2) * 1.35;
          float ripples = pow(0.5 + 0.5 * sin((x * half_ - age * 6.0) * 3.4 + n.r * 5.0), 5.0) * smoothstep(0.9, 0.55, x) * 0.24;
          float foam = (arm + middle + ripples) * vInfo.y;
          float lace = smoothstep(0.75 - foam * 0.75, 1.12 - foam * 0.6, n.b * 0.45 + m.g * 0.6 + foam * 0.2);
          float a = clamp(foam * 1.5, 0.0, 1.0) * lace * smoothstep(2.6, 0.7, age);
          if (a < 0.004) discard;
          gl_FragColor = vec4((uAmbient + uSunColor * 0.72) * 0.95, a);
          ${OUTPUT}
        }`,
    }));
    this.foam.frustumCulled = false;
    this.foam.renderOrder = 4;
    this.foam.visible = false;
  }

  #buildWalls(light) {
    const uv = [];
    const side = [];
    const index = [];
    for (const s of [-1, 1]) {
      const base = side.length;
      for (let i = 0; i <= WALL_U; i++) {
        for (let j = 0; j <= WALL_V; j++) {
          uv.push(i / WALL_U, j / WALL_V, 0);
          side.push(s);
        }
      }
      for (let i = 0; i < WALL_U; i++) {
        for (let j = 0; j < WALL_V; j++) {
          const a = base + i * (WALL_V + 1) + j;
          index.push(a, a + 1, a + WALL_V + 1, a + 1, a + WALL_V + 2, a + WALL_V + 1);
        }
      }
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(uv), 3));
    geo.setAttribute('side', new BufferAttribute(new Float32Array(side), 1));
    geo.setIndex(index);
    this.wallUniforms = { uStrength: { value: 0 }, uSpeed: { value: 100 }, uScroll: { value: 0 }, uBend: { value: 0 }, uLift: { value: 0 } };
    this.walls = new Mesh(geo, new ShaderMaterial({
      name: 'fx-walls',
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { ...light, ...this.wallUniforms },
      vertexShader: `
        attribute float side; uniform float uStrength, uSpeed, uScroll, uBend, uTime; uniform sampler2D uNoise;
        varying vec3 vUvs; varying float vView; varying vec3 vNormalView;
        const float LENGTH = 58.0;
        vec3 shape(float u, float v) {
          float z = u * LENGTH;
          float t = z / uSpeed; // seconds since that water was hit
          float n = texture2D(uNoise, vec2((z - uScroll) * 0.021, side * 0.31 + 0.4)).r;
          float power = uStrength * (0.55 + 0.9 * n);
          float up = (2.4 + uSpeed * 0.017) * power;
          float height = max(0.0, up * min(1.0, z / 9.0) * (1.0 - u) * (1.0 + 0.6 * sin(min(1.0, u * 1.6) * 3.1416)));
          float spread = 0.8 + pow(t, 0.7) * 11.0;
          float lean = v * v * height * 1.1 + v * height * 0.35;
          vec3 p = vec3(side * (spread + lean), height * sin(v * 1.45), z);
          p.x += uBend * z * z;
          return p;
        }
        void main() {
          float u = position.x; float v = position.y;
          vec3 p = shape(u, v);
          vec3 du = shape(u + 0.01, v) - p;
          vec3 dv = shape(u, v + 0.02) - p;
          vNormalView = normalize(normalMatrix * (cross(du, dv + vec3(side * 0.001, 0.001, 0.0)) * side));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vView = -mv.z;
          vUvs = vec3(u * LENGTH, v, u);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uNoise; uniform vec3 uSunColor, uAmbient, uSunView; uniform float uStrength, uScroll, uTime;
        varying vec3 vUvs; varying float vView; varying vec3 vNormalView;
        void main() {
          float v = vUvs.y;
          float along = vUvs.x - uScroll;
          // Jets of water: noise pulled out along the throw, leaning backwards.
          float lean = along - v * 3.2;
          float a1 = texture2D(uNoise, vec2(lean * 0.047, v * 0.35 - uTime * 0.25)).r;
          float a2 = texture2D(uNoise, vec2(lean * 0.16, v * 0.8 - uTime * 0.6)).g;
          vec4 fine = texture2D(uNoise, vec2(lean * 0.30, v * 2.2 - uTime * 1.1));
          float body = a1 * 0.62 + a2 * 0.5;
          float edge = 0.1 + pow(v, 0.7) * 0.78 + vUvs.z * 0.3;
          float sheet = smoothstep(edge, edge + 0.34, body);
          float drops = smoothstep(0.25, 0.7, fine.a) * smoothstep(edge - 0.32, edge + 0.12, body) * 0.8;
          float a = max(sheet * (0.35 + 0.65 * a2), drops);
          a *= smoothstep(0.0, 0.05, vUvs.z) * smoothstep(1.0, 0.45, vUvs.z) * smoothstep(1.0, 0.8, v);
          a *= smoothstep(3.0, 13.0, vView) * min(1.0, uStrength * 1.6) * smoothstep(-0.02, 0.12, v);
          if (a < 0.004) discard;
          vec3 n = normalize(vNormalView) * (gl_FrontFacing ? 1.0 : -1.0);
          float lit = 0.45 + 0.55 * abs(dot(n, uSunView));
          float through = pow(max(0.0, -uSunView.z), 4.0) * 0.8;
          vec3 col = uAmbient * (0.8 + 0.35 * v) + uSunColor * (lit * (0.55 + 0.5 * a2) + through) + uSunColor * drops * 0.35;
          gl_FragColor = vec4(col, a * 0.92);
          ${OUTPUT}
        }`,
    }));
    this.walls.frustumCulled = false;
    this.walls.renderOrder = 9;
    this.walls.visible = false;
  }

  /**
   * strength 0..1: how hard the water is being hit now. heading: unit direction of flight (x, z).
   */
  update(dt, position, hx, hz, speed, strength) {
    // Grows fast, dies slowly.
    this.strength += (strength - this.strength) * (1 - Math.exp(-dt * (strength > this.strength ? 7 : 3.5)));
    const step = speed * dt;
    this.travel = (this.travel + step) % 8192;
    this.since += step;
    if (this.since >= SPACING || !this.used) {
      this.since = 0;
      const last = this.path.pop();
      this.path.unshift(last);
      last.age = 0;
      this.used = Math.min(POINTS, this.used + 1);
    }
    const first = this.path[0];
    first.x = position.x;
    first.z = position.z;
    first.s = this.strength;
    first.dx = hx;
    first.dz = hz;
    first.age = 0;
    let alive = false;
    for (let i = 1; i < this.used; i++) {
      this.path[i].age += dt;
      if (this.path[i].s > 0.02 && this.path[i].age < 2.6) alive = true;
    }

    this.foam.visible = alive;
    if (alive) this.#writeFoam(position);

    const w = this.wallUniforms;
    this.walls.visible = this.strength > 0.015;
    if (this.walls.visible) {
      w.uStrength.value = this.strength;
      w.uSpeed.value = Math.max(40, speed);
      w.uScroll.value = (w.uScroll.value + step * 0.62) % 1000;
      // Bend the curtains along the path just flown: sideways offset 30 m behind.
      let bend = 0;
      let run = 0;
      for (let i = 1; i < this.used && run < 30; i++) {
        const p = this.path[i];
        run = (p.x - position.x) * -hx + (p.z - position.z) * -hz;
        const sideways = (p.x - position.x) * -hz + (p.z - position.z) * hx;
        if (run > 8) bend = sideways / (run * run);
      }
      w.uBend.value += (Math.max(-0.02, Math.min(0.02, bend)) - w.uBend.value) * (1 - Math.exp(-dt * 8));
      this.walls.position.set(position.x + hx * 2, 0.02, position.z + hz * 2);
      this.walls.rotation.y = Math.atan2(-hx, -hz);
    }
  }

  #writeFoam(position) {
    this.origin.set(Math.round(position.x), 0.14, Math.round(position.z));
    this.foam.position.copy(this.origin);
    let along = this.travel;
    for (let i = 0; i < POINTS; i++) {
      const p = this.path[Math.min(i, this.used - 1)];
      if (i > 0 && i < this.used) along -= Math.hypot(p.x - this.path[i - 1].x, p.z - this.path[i - 1].z);
      const half = 1.6 + p.age * 17;
      for (let j = 0; j < COLUMNS; j++) {
        const a = (j / (COLUMNS - 1)) * 2 - 1;
        const v = i * COLUMNS + j;
        this.position[v * 3] = p.x - p.dz * a * half - this.origin.x;
        this.position[v * 3 + 1] = 0;
        this.position[v * 3 + 2] = p.z + p.dx * a * half - this.origin.z;
        this.info[v * 4] = a;
        this.info[v * 4 + 1] = i < this.used ? p.s : 0;
        this.info[v * 4 + 2] = p.age;
        this.info[v * 4 + 3] = along;
      }
    }
    this.foam.geometry.attributes.position.needsUpdate = true;
    this.foam.geometry.attributes.info.needsUpdate = true;
  }

  clear() {
    this.used = 0;
    this.strength = 0;
    this.foam.visible = this.walls.visible = false;
  }

  dispose() {
    for (const m of [this.foam, this.walls]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
