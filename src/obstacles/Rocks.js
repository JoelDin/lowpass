// Falling rocks. Each one breaks off the canyon wall, tumbles down the slope, leaps
// off a ledge and hits the river just before the jet gets there. A red ring on the
// water marks the spot from the moment it starts to move.
//
// The path is a chain of arcs worked out in advance, so where a rock will be at any
// moment is a formula: that gives exact timing, predictions and fair collisions.
import {
  Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  PlaneGeometry, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3,
} from 'three';
import { clamp, lerp, makeRng, smoothstep } from '../core/rng.js';
import { Mesher } from './Mesher.js';
import { boulder } from './structures/parts.js';

const MAX = 72;
const NODES = 6;
const GRAVITY = 21;
const WARN_TIME = 1.5; // dust and pebbles before it lets go
export const ROCK_HIT = 0.88; // share of the drawn radius that can hit you

const FREE = 0;
const WAITING = 1;
const WARNING = 2;
const FALLING = 3;
const SINKING = 4;
const RESTING = 5;

const m4 = new Matrix4();
const pos = new Vector3();
const scale = new Vector3();
const spinAxis = new Vector3();
const turn = new Quaternion();
const flat = new Quaternion();
const tint = new Color();

class Rock {
  constructor() {
    this.state = FREE;
    this.id = 0;
    // Nodes of the path: x, y, z, start time of the arc that leaves it, arc height.
    this.nodes = new Float64Array(NODES * 5);
    this.count = 0;
    this.tint = new Color();
    this.quat = new Quaternion();
    this.x = this.y = this.z = 0;
    this.px = this.py = this.pz = 0;
  }
}

/** Ring on the water and curtain of light above it (warning), or foam after a splash. */
function markerMaterial(curtain) {
  return new ShaderMaterial({
    name: curtain ? 'obstacle-curtain' : 'obstacle-marker',
    defines: curtain ? { CURTAIN: 1 } : {},
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uTime: { value: 0 } }]),
    vertexShader: /* glsl */ `
      attribute vec3 aMark; // progress 0..1, alpha, 1 = foam
      varying vec3 vMark;
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vMark = aMark;
        vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vMark;
      varying vec2 vUv;
      uniform float uTime;
      #include <fog_pars_fragment>
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float k = vMark.x;
        vec3 hot = mix(vec3(1.0, 0.34, 0.05), vec3(1.0, 0.05, 0.03), k);
        float beat = 0.65 + 0.35 * sin(uTime * mix(9.0, 26.0, k));
        #ifdef CURTAIN
          float a = pow(max(0.0, 1.0 - vUv.y), 1.8) * 0.7;
          float bars = step(0.5, fract(vUv.x * 12.0 + uTime * 0.7));
          a *= 0.55 + 0.45 * bars;
          hot = mix(hot, vec3(1.0, 0.85, 0.55), smoothstep(0.1, 0.0, vUv.y) * 0.8);
          gl_FragColor = vec4(hot * 2.2, a * beat * vMark.y);
        #else
          vec2 q = vUv * 2.0 - 1.0;
          float r = length(q);
          if (r > 1.0) discard;
          if (vMark.z > 0.5) {
            // Two broken rings of foam, running outwards.
            float lace = n(q * 9.0) * 0.6 + n(q * 21.0 + 4.0) * 0.4;
            float w = smoothstep(k - 0.16, k, r) * smoothstep(k + 0.05, k, r)
              + 0.6 * smoothstep(k * 0.6 - 0.12, k * 0.6, r) * smoothstep(k * 0.6 + 0.05, k * 0.6, r);
            float bits = smoothstep(0.32 + k * 0.2, 0.62 + k * 0.2, lace);
            gl_FragColor = vec4(vec3(0.86, 0.93, 0.95), w * bits * vMark.y);
          } else {
            float edge = smoothstep(0.80, 0.86, r) * smoothstep(1.0, 0.94, r);
            // A second ring closes in as the rock comes down.
            float in_ = mix(0.98, 0.12, k);
            float closing = smoothstep(in_ - 0.09, in_ - 0.03, r) * smoothstep(in_ + 0.05, in_, r);
            float fill = 0.16 + 0.24 * k;
            float a = max(max(edge, closing), fill) * vMark.y;
            // The shadow of the rock grows in the middle.
            float shade = smoothstep(0.75, 0.2, r) * k * 0.75;
            gl_FragColor = vec4(mix(hot * 1.8 * beat, vec3(0.02), shade * (1.0 - closing)), max(a, shade * vMark.y));
          }
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, side: DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12,
  });
}

function markerMesh(geometry, material, count) {
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  geometry.setAttribute('aMark', new InstancedBufferAttribute(new Float32Array(count * 3), 3).setUsage(DynamicDrawUsage));
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.count = 0;
  return mesh;
}

export class Rocks {
  /** @param env { parent, materials, sprites, quality, emit(type, x, y, z, strength), color(d) } */
  constructor(env) {
    this.env = env;
    this.list = Array.from({ length: MAX }, () => new Rock());
    this.ripples = Array.from({ length: 12 }, () => ({ x: 0, z: 0, r: 0, t: 1 }));
    this.nextRipple = 0;
    this.nextId = 0;
    const segs = env.quality === 'low' ? 11 : 18;
    // Three lumps, each its own mesh; the visible surface is never inside the collider.
    this.meshes = [11, 47, 83].map((seed, i) => {
      const g = new Mesher(1);
      boulder(g, 0, 0, 0, 0.93, seed, [1, 0.94, 1.02][i], segs);
      const mesh = new InstancedMesh(g.finish(), env.materials.boulder, MAX);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.setColorAt(0, tint.set(1, 1, 1));
      mesh.instanceColor.setUsage(DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.count = 0;
      return mesh;
    });
    const small = new Mesher(1);
    boulder(small, 0, 0, 0, 1, 5, 0.9, 5);
    this.debris = new InstancedMesh(small.finish(), env.materials.boulder, env.quality === 'low' ? 50 : 130);
    this.debris.instanceMatrix.setUsage(DynamicDrawUsage);
    this.debris.setColorAt(0, tint.set(1, 1, 1));
    this.debris.instanceColor.setUsage(DynamicDrawUsage);
    this.debris.frustumCulled = false;
    this.debris.count = 0;
    this.bits = new Float64Array(this.debris.instanceMatrix.count * 9); // x y z vx vy vz age size shade
    this.nextBit = 0;
    this.debrisTint = new Color(1, 1, 1);

    const plane = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    this.rings = markerMesh(plane, markerMaterial(false), 40);
    const tube = new CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0);
    this.curtains = markerMesh(tube, markerMaterial(true), 24);
    env.parent.add(...this.meshes, this.debris, this.rings, this.curtains);
  }

  reset() {
    for (const r of this.list) r.state = FREE;
    for (const r of this.ripples) r.t = 1;
    this.bits.fill(0);
    this.nextId = 0;
  }

  /** Takes a planned rock. `spec` comes from the spawner. */
  add(spec) {
    const rock = this.list.find((r) => r.state === FREE);
    if (!rock) return;
    const rng = makeRng(spec.seed);
    const { site, side, x, radius } = spec;
    rock.id = -(++this.nextId); // negative: never the id of a structure
    rock.state = WAITING;
    rock.d = spec.d;
    rock.radius = radius;
    rock.lead = spec.lead;
    rock.stays = spec.stays;
    rock.shape = rng.int(0, 2);
    rock.tint.copy(this.env.color(spec.d)).multiplyScalar(rng.range(0.8, 1.15));
    rock.seed = spec.seed;
    rock.time = 0;
    rock.rate = 1;
    rock.dust = 0;
    rock.hop = 0;
    this.plotPath(rock, site, side, x, rng);
    // Turns the way it rolls: down towards the river.
    rock.axisX = -side * site.sin;
    rock.axisZ = side * site.cos;
    rock.spin = (rng.range(5, 8) * 3) / Math.max(radius, 1.6);
    rock.quat.setFromAxisAngle(spinAxis.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), rng() * 6);
    this.locate(rock, 0, rock);
    rock.px = rock.x;
    rock.py = rock.y;
    rock.pz = rock.z;
  }

  /** From the wall to the landing point, hopping down the slope. */
  plotPath(rock, site, side, landX, rng) {
    const n = rock.nodes;
    const r = rock.radius;
    const high = site.rim * rng.range(0.55, 0.8);
    const leap = high * rng.range(0.45, 0.62);
    const from = site.reach(side, high);
    const ledge = site.reach(side, leap);
    const hops = 2;
    const drift = rng.range(-7, 7);
    let t = 0;
    let k = 0;
    const node = (x, y, z, arc) => {
      const i = k++ * 5;
      n[i] = site.worldX(x, z);
      n[i + 1] = y;
      n[i + 2] = site.worldZ(x, z);
      n[i + 3] = t;
      n[i + 4] = arc;
    };
    for (let h = 0; h < hops; h++) {
      const s = h / hops;
      const x = lerp(from, ledge, s);
      const T = 0.62 + 0.1 * h;
      node(x, site.ground(x, drift * (1 - s)) + r * 0.7, drift * (1 - s), (GRAVITY * T * T) / 8);
      t += T;
    }
    const y = Math.max(site.ground(ledge, 0) + r * 0.7, 12);
    const T = Math.sqrt((2 * y) / GRAVITY) * 1.14;
    node(ledge, y, 0, (GRAVITY * T * T) / 8);
    t += T;
    node(landX, 0, 0, 0);
    rock.count = k;
    rock.fall = t;
  }

  /** Position of a rock `time` seconds after letting go, into out {x,y,z}. */
  locate(rock, time, out) {
    const n = rock.nodes;
    const last = rock.count - 1;
    let k = 0;
    while (k < last - 1 && time >= n[(k + 1) * 5 + 3]) k++;
    const a = k * 5;
    const b = a + 5;
    const s = clamp((time - n[a + 3]) / (n[b + 3] - n[a + 3]), 0, 1);
    out.x = lerp(n[a], n[b], s);
    out.y = lerp(n[a + 1], n[b + 1], s) + 4 * n[a + 4] * s * (1 - s);
    out.z = lerp(n[a + 2], n[b + 2], s);
    return k;
  }

  update(dt, d, speed, originZ) {
    for (const rock of this.list) {
      if (rock.state === FREE) continue;
      if (rock.d < d - 140) {
        rock.state = FREE;
        continue;
      }
      rock.px = rock.x;
      rock.py = rock.y;
      rock.pz = rock.z;
      this.advance(rock, dt, d, speed);
    }
    this.draw(dt, originZ);
  }

  advance(rock, dt, d, speed) {
    const { emit, sprites } = this.env;
    // Seconds until the moment it should land.
    const eta = (rock.d - d) / Math.max(speed, 40) - rock.lead;
    if (rock.state === WAITING) {
      if (eta > WARN_TIME + rock.fall) return;
      rock.state = WARNING;
      rock.time = -WARN_TIME;
      emit('rockWarning', rock.x, rock.y, rock.z, rock.radius / 8);
    }
    if (rock.state === WARNING || rock.state === FALLING) {
      // The player may speed up or slow down: stretch the fall a little to stay in time.
      const left = rock.fall - rock.time;
      const want = eta > 0.25 ? clamp(left / eta, 0.8, 1.55) : rock.rate;
      rock.rate += (want - rock.rate) * Math.min(1, dt * 5);
      rock.time += dt * rock.rate;
    }
    if (rock.state === WARNING) {
      // Shakes loose: dust and pebbles from under it.
      rock.dust -= dt;
      if (rock.dust <= 0) {
        rock.dust = 0.11;
        this.crumble(rock, 1, 0.55);
      }
      if (rock.time >= 0) {
        rock.state = FALLING;
        this.crumble(rock, 6, 1);
      } else {
        this.locate(rock, 0, rock);
        rock.x += Math.sin(rock.time * 61 + rock.id) * 0.18;
        rock.y += Math.sin(rock.time * 53) * 0.12;
      }
    }
    if (rock.state === FALLING) {
      const hop = this.locate(rock, rock.time, rock);
      turn.setFromAxisAngle(spinAxis.set(rock.axisX, 0, rock.axisZ), -rock.spin * dt * rock.rate);
      rock.quat.premultiply(turn).normalize();
      if (hop > rock.hop) {
        rock.hop = hop;
        this.crumble(rock, 5, 1);
        if (rock.radius > 3.5) emit('rockfall', rock.x, rock.y, rock.z, rock.radius / 20);
      }
      rock.dust -= dt;
      if (rock.dust <= 0) {
        rock.dust = 0.07;
        const c = this.dustColor(rock);
        sprites.puff(rock.x, rock.y, rock.z, 0, 1.5, 0, { life: 1.5, size: rock.radius * 1.9, grow: rock.radius * 2.6, r: c.r, g: c.g, b: c.b, a: 0.6 });
      }
      if (rock.time >= rock.fall) {
        this.splash(rock);
        rock.state = rock.stays ? RESTING : SINKING;
        rock.time = 0;
      }
    } else if (rock.state === RESTING) {
      // Plunges, bobs up and settles with its back out of the water.
      rock.time += dt;
      const rest = rock.radius * 0.18;
      rock.y = rest - Math.exp(-rock.time * 3) * Math.sin(rock.time * 7) * rock.radius * 0.8 - rest * Math.exp(-rock.time * 5);
    } else if (rock.state === SINKING) {
      rock.time += dt;
      rock.y = -rock.time * rock.radius * 2.6;
      if (rock.time > 1.2) rock.state = FREE;
    }
  }

  dustColor(rock) {
    return tint.copy(rock.tint).lerp(WHITISH, 0.6);
  }

  /** Dust and pebbles where a rock breaks loose or bounces. */
  crumble(rock, amount, power) {
    const { r, g, b } = this.dustColor(rock);
    this.debrisTint.copy(rock.tint);
    const s = rock.radius;
    for (let i = 0; i < amount; i++) {
      this.env.sprites.puff(
        rock.x + (Math.random() - 0.5) * s * 1.6, rock.y - s * 0.4 + Math.random() * s * 0.6, rock.z + (Math.random() - 0.5) * s * 1.6,
        (Math.random() - 0.5) * 9 * power, 2 + Math.random() * 4 * power, (Math.random() - 0.5) * 9 * power,
        { life: 2 + Math.random() * 1.4, size: s * 1.8 + 2, grow: s * 3.4 + 3, r, g, b, a: 0.8 },
      );
      this.pebble(rock.x + (Math.random() - 0.5) * s, rock.y - s * 0.3, rock.z + (Math.random() - 0.5) * s, -Math.sign(rock.axisZ || 1) * (4 + Math.random() * 10), 2 + Math.random() * 9 * power, (Math.random() - 0.5) * 12, 0.3 + Math.random() * s * 0.22);
    }
  }

  pebble(x, y, z, vx, vy, vz, size) {
    const max = this.bits.length / 9;
    const i = this.nextBit * 9;
    this.nextBit = (this.nextBit + 1) % max;
    const b = this.bits;
    b[i] = x;
    b[i + 1] = y;
    b[i + 2] = z;
    b[i + 3] = vx;
    b[i + 4] = vy;
    b[i + 5] = vz;
    b[i + 6] = 3.2;
    b[i + 7] = size;
    b[i + 8] = 0.75 + Math.random() * 0.4;
  }

  splash(rock) {
    const { sprites, emit } = this.env;
    const s = rock.radius;
    emit('rockfall', rock.x, 0, rock.z, clamp(s / 6, 0.25, 1.3));
    const n = Math.round(12 + s * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28;
      const out = Math.random() * s * 2.4;
      const up = (0.4 + Math.random() * 0.8) * (13 + s * 5);
      sprites.puff(rock.x + Math.cos(a) * s * 0.5, 0.5, rock.z + Math.sin(a) * s * 0.5, Math.cos(a) * out, up, Math.sin(a) * out,
        { life: 0.8 + Math.random() * 0.7, size: s * 0.7, grow: s * 1.1, drag: 0.35, gravity: 36, r: 0.86, g: 0.92, b: 0.95, a: 0.95 });
    }
    const ripple = this.ripples[this.nextRipple];
    this.nextRipple = (this.nextRipple + 1) % this.ripples.length;
    ripple.x = rock.x;
    ripple.z = rock.z;
    ripple.r = s * 5;
    ripple.t = 0;
  }

  /** Writes every pool. Positions are relative to originZ to keep float precision. */
  draw(dt, originZ) {
    const [a, b, c] = this.meshes;
    a.count = b.count = c.count = 0;
    let rings = 0;
    let curtains = 0;
    const ringMark = this.rings.geometry.attributes.aMark;
    const curtainMark = this.curtains.geometry.attributes.aMark;
    for (const rock of this.list) {
      if (rock.state === FREE) continue;
      const mesh = this.meshes[rock.shape];
      const i = mesh.count++;
      m4.compose(pos.set(rock.x, rock.y, rock.z - originZ), rock.quat, scale.setScalar(rock.radius));
      mesh.setMatrixAt(i, m4);
      mesh.setColorAt(i, rock.tint);
      if (rock.state === WARNING || rock.state === FALLING) {
        const k = clamp((rock.time + WARN_TIME) / (rock.fall + WARN_TIME), 0, 1);
        const alpha = smoothstep(0, 0.12, k);
        const land = (rock.count - 1) * 5;
        const size = rock.radius * 1.9 + 2.5;
        if (rings < 28) {
          m4.compose(pos.set(rock.nodes[land], 0.45, rock.nodes[land + 2] - originZ), flat, scale.set(size, 1, size));
          this.rings.setMatrixAt(rings, m4);
          ringMark.setXYZ(rings++, k, alpha, 0);
        }
        if (curtains < 24) {
          m4.compose(pos, flat, scale.set(size * 0.96, 11 + rock.radius * 2, size * 0.96));
          this.curtains.setMatrixAt(curtains, m4);
          curtainMark.setXYZ(curtains++, k, alpha, 0);
        }
      }
    }
    for (const r of this.ripples) {
      if (r.t >= 1) continue;
      r.t += dt / 2.6;
      m4.compose(pos.set(r.x, 0.4, r.z - originZ), flat, scale.set(r.r, 1, r.r));
      this.rings.setMatrixAt(rings, m4);
      ringMark.setXYZ(rings++, Math.sqrt(Math.min(1, r.t)) * 0.95, 1 - r.t, 1);
    }
    for (const mesh of this.meshes) flush(mesh);
    this.rings.count = rings;
    this.curtains.count = curtains;
    for (const m of [this.rings, this.curtains]) {
      m.instanceMatrix.needsUpdate = true;
      m.geometry.attributes.aMark.needsUpdate = true;
    }
    this.drawDebris(dt, originZ);
  }

  drawDebris(dt, originZ) {
    const b = this.bits;
    let n = 0;
    for (let i = 0; i < b.length; i += 9) {
      if (b[i + 6] <= 0) continue;
      b[i + 6] -= dt;
      b[i + 4] -= GRAVITY * dt;
      b[i] += b[i + 3] * dt;
      b[i + 1] += b[i + 4] * dt;
      b[i + 2] += b[i + 5] * dt;
      if (b[i + 1] < -1) b[i + 6] = 0;
      spinAxis.set(b[i + 3], b[i + 5], b[i + 7]).normalize();
      turn.setFromAxisAngle(spinAxis, b[i + 6] * 9);
      m4.compose(pos.set(b[i], b[i + 1], b[i + 2] - originZ), turn, scale.setScalar(b[i + 7]));
      this.debris.setMatrixAt(n, m4);
      this.debris.setColorAt(n++, tint.copy(this.debrisTint).multiplyScalar(b[i + 8]));
    }
    this.debris.count = n;
    flush(this.debris);
  }

  setTime(time) {
    this.rings.material.uniforms.uTime.value = time % 600;
    this.curtains.material.uniforms.uTime.value = time % 600;
  }

  dispose() {
    for (const m of [...this.meshes, this.debris, this.rings, this.curtains]) {
      m.removeFromParent();
      m.geometry.dispose();
      m.dispose();
    }
    this.rings.material.dispose();
    this.curtains.material.dispose();
  }
}

const WHITISH = new Color(0.8, 0.72, 0.6);

function flush(mesh) {
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
}

export { FREE, SINKING, WAITING, WARNING, FALLING, RESTING };
