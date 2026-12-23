// One pool for every particle in the game. The CPU only writes a particle once, when it is
// born; the vertex shader works out where it is now. One draw call, premultiplied alpha, so
// glowing and smoky particles live together.
import {
  CustomBlending, AddEquation, DynamicDrawUsage, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBufferAttribute,
  BufferAttribute, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector3,
} from 'three';
import { spriteTexture } from './common.js';

const STRIDE = 20;
const REBASE = 900; // metres from the local origin before everything is shifted

/** Particle kinds: how the fragment shader treats them. */
export const KIND = { PUFF: 0, FIRE: 1, GLOW: 2, RING: 3, STAR: 4 };
/** Sprite tiles. */
export const TILE = { PUFF: 0, WISPY: 1, SPLASH: 2, WISP: 3 };

export class Particles {
  constructor(light, capacity) {
    this.capacity = capacity;
    this.origin = new Vector3();
    this.time = 0;
    this.cursor = 0;
    this.dirtyFrom = -1;
    this.dirtyCount = 0;
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = new InstancedInterleavedBuffer(this.data, STRIDE, 1);
    this.buffer.setUsage(DynamicDrawUsage);
    this.lastDeath = 0;

    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    ['aPos', 'aVel', 'aSize', 'aColor', 'aMisc'].forEach((name, i) => geo.setAttribute(name, new InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    geo.instanceCount = capacity;

    this.material = new ShaderMaterial({
      name: 'fx-particles',
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: { ...light, uClock: { value: 0 }, uCamVel: { value: new Vector3() }, uSprites: { value: spriteTexture() } },
      vertexShader: `
        attribute vec4 aPos, aVel, aSize, aColor, aMisc;
        uniform float uClock; uniform vec3 uCamVel;
        varying vec2 vUv; varying vec2 vQuad; varying vec4 vColor; varying vec3 vInfo; varying float vHeight; varying vec2 vTurn;
        void main() {
          float t = uClock - aPos.w;
          float k = t / aVel.w;
          vInfo = vec3(k, aMisc.x < 0.0 ? -aMisc.x - 1.0 : mod(aMisc.x, 8.0), 0.0);
          if (k <= 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          float tile = floor(aMisc.x / 8.0);
          float drag = aMisc.y;
          float ease = drag > 0.001 ? (1.0 - exp(-drag * t)) / drag : t;
          vec3 p = aPos.xyz + aVel.xyz * ease;
          p.y -= 0.5 * aMisc.z * t * t;
          vec3 v = aVel.xyz * exp(-drag * t) - vec3(0.0, aMisc.z * t, 0.0);
          float size = mix(aSize.x, aSize.y, 1.0 - pow(1.0 - k, 2.0));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float a = aSize.z + aSize.w * t;
          vec2 q = position.xy;
          vTurn = vec2(cos(a), sin(a));
          vec2 corner;
          if (aMisc.w > 0.0) {
            // Stretched along its motion relative to the camera.
            vec3 rel = (viewMatrix * vec4(v - uCamVel, 0.0)).xyz;
            vec2 dir = rel.xy + rel.z * mv.xy / max(1.0, -mv.z);
            float len = length(dir);
            dir = len > 0.001 ? dir / len : vec2(1.0, 0.0);
            corner = dir * q.x * (size + min(len * aMisc.w, 0.16 * -mv.z)) + vec2(-dir.y, dir.x) * q.y * size;
            vTurn = vec2(1.0, 0.0);
          } else {
            corner = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x) * size;
          }
          mv.xy += corner;
          vHeight = (p.y + corner.y * 0.9) / max(0.2, size * 0.45);
          vQuad = q;
          vUv = (q * 0.48 + 0.5 + vec2(mod(tile, 2.0), floor(tile / 2.0))) * 0.5;
          vColor = aColor;
          // Puffs that would fill the screen fade away before reaching the lens.
          float near = aMisc.w > 0.0 ? smoothstep(3.0, 12.0, -mv.z) : smoothstep(1.0 + size * 0.35, 3.0 + size * 1.6, -mv.z);
          vColor.a *= near;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uSprites; uniform vec3 uSunView; uniform vec3 uSunColor; uniform vec3 uAmbient;
        varying vec2 vUv; varying vec2 vQuad; varying vec4 vColor; varying vec3 vInfo; varying float vHeight; varying vec2 vTurn;
        void main() {
          float k = vInfo.x;
          int kind = int(vInfo.y + 0.5);
          vec4 c;
          float r = length(vQuad);
          if (kind <= 1) {
            vec4 s = texture2D(uSprites, vUv);
            // Edges dissolve as the puff ages.
            float dens = smoothstep(k * 0.55, k * 0.55 + 0.45, s.r);
            float alpha = dens * smoothstep(0.0, 0.07, k) * (1.0 - k) * vColor.a * smoothstep(0.0, 1.0, vHeight);
            vec2 n2 = s.gb * 2.0 - 1.0;
            n2 = vec2(n2.x * vTurn.x - n2.y * vTurn.y, n2.x * vTurn.y + n2.y * vTurn.x);
            vec3 n = normalize(vec3(n2, 0.75));
            float lit = clamp(dot(n, uSunView) * 0.6 + 0.4, 0.0, 1.0);
            // Light leaking through the thin parts when looking towards the sun.
            float through = pow(max(0.0, -uSunView.z), 3.0) * (1.0 - s.r) * 0.9;
            vec3 col = vColor.rgb * (uAmbient + uSunColor * (lit + through));
            if (kind == 1) {
              float heat = clamp(1.3 - k * 2.4 - (1.0 - s.r) * 1.15, 0.0, 1.0);
              vec3 fire = mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.62, 0.16), heat) * (0.3 + heat * heat * 2.6) + vec3(1.0, 0.8, 0.5) * pow(heat, 6.0) * 1.6;
              float burn = smoothstep(0.02, 0.3, heat);
              alpha = dens * smoothstep(0.0, 0.04, k) * (1.0 - k * k) * vColor.a;
              c = vec4(mix(col, fire, burn) * alpha, alpha * mix(1.0, 0.55, burn));
            } else c = vec4(col * alpha, alpha);
          } else if (kind == 2) {
            // Spark, droplet of light: hot core and soft edge.
            float f = max(0.0, 1.0 - r);
            float a = f * f * (1.0 - k) * vColor.a * smoothstep(0.0, 1.0, vHeight);
            c = vec4(vColor.rgb * (a + a * a * 2.0), 0.0);
          } else if (kind == 3) {
            // Shock ring, thinning as it grows.
            float w = mix(0.16, 0.05, k);
            float a = smoothstep(w, 0.0, abs(r - (1.0 - w))) * pow(1.0 - k, 1.6) * vColor.a * smoothstep(0.0, 1.0, vHeight);
            c = vec4(vColor.rgb * a, a * 0.12);
          } else {
            // Four-pointed twinkle.
            vec2 q = abs(vQuad);
            float cross_ = max(0.0, 1.0 - r) * (0.012 / (q.x * q.y + 0.012)) ;
            float a = cross_ * sin(k * 3.1416) * vColor.a;
            c = vec4(vColor.rgb * a * 2.0, 0.0);
          }
          if (c.a + c.r + c.g + c.b < 0.002) discard;
          gl_FragColor = c;
          #ifdef TONE_MAPPING
            // Straight to the screen: tone map the colour of the puff, not its premultiplied value.
            float cover = kind <= 1 ? max(c.a, 0.001) : 1.0;
            gl_FragColor.rgb /= cover;
            #include <tonemapping_fragment>
            if (kind <= 1) {
              #include <colorspace_fragment>
            }
            gl_FragColor.rgb *= cover;
          #endif
        }`,
    });
    this.mesh = new Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.mesh.name = 'fx-particles';
    this.clear();
  }

  clear() {
    for (let i = 0; i < this.capacity; i++) this.data[i * STRIDE + 3] = -1e6;
    this.buffer.clearUpdateRanges();
    this.buffer.needsUpdate = true;
    this.dirtyCount = 0;
    this.lastDeath = 0;
  }

  /**
   * Adds one particle. World position and velocity are plain numbers (doubles), the rest is style:
   * { life, size0, size1, r, g, b, a, kind, tile, drag, gravity, stretch, spin, delay }
   */
  spawn(x, y, z, vx, vy, vz, style) {
    const o = this.cursor * STRIDE;
    const d = this.data;
    const delay = style.delay ?? 0;
    d[o] = x - this.origin.x;
    d[o + 1] = y;
    d[o + 2] = z - this.origin.z;
    d[o + 3] = this.time + delay - 0.0005;
    d[o + 4] = vx;
    d[o + 5] = vy;
    d[o + 6] = vz;
    d[o + 7] = style.life;
    d[o + 8] = style.size0;
    d[o + 9] = style.size1;
    d[o + 10] = Math.random() * 6.283;
    d[o + 11] = (Math.random() - 0.5) * (style.spin ?? 1.2);
    d[o + 12] = style.r;
    d[o + 13] = style.g;
    d[o + 14] = style.b;
    d[o + 15] = style.a;
    d[o + 16] = (style.kind ?? 0) + 8 * (style.tile ?? 0);
    d[o + 17] = style.drag ?? 0;
    d[o + 18] = style.gravity ?? 0;
    d[o + 19] = style.stretch ?? 0;
    if (this.dirtyFrom < 0) this.dirtyFrom = this.cursor;
    this.dirtyCount++;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.lastDeath = Math.max(this.lastDeath, this.time + delay + style.life);
  }

  update(dt, center) {
    this.time += dt;
    if (Math.abs(center.x - this.origin.x) + Math.abs(center.z - this.origin.z) > REBASE || this.time > 600) this.#rebase(center);
    this.mesh.position.copy(this.origin);
    this.material.uniforms.uClock.value = this.time;
    this.mesh.visible = this.time < this.lastDeath;
    if (this.dirtyCount) {
      this.buffer.clearUpdateRanges();
      if (this.dirtyCount >= this.capacity) this.buffer.addUpdateRange(0, this.data.length);
      else {
        const first = Math.min(this.dirtyCount, this.capacity - this.dirtyFrom);
        this.buffer.addUpdateRange(this.dirtyFrom * STRIDE, first * STRIDE);
        if (first < this.dirtyCount) this.buffer.addUpdateRange(0, (this.dirtyCount - first) * STRIDE);
      }
      this.buffer.needsUpdate = true;
      this.dirtyFrom = -1;
      this.dirtyCount = 0;
    }
  }

  /** Moves the local origin next to the jet (and restarts the clock) without anyone noticing. */
  #rebase(center) {
    const nx = Math.round(center.x);
    const nz = Math.round(center.z);
    const dx = this.origin.x - nx;
    const dz = this.origin.z - nz;
    for (let i = 0; i < this.data.length; i += STRIDE) {
      this.data[i] += dx;
      this.data[i + 2] += dz;
      this.data[i + 3] -= this.time;
    }
    this.lastDeath -= this.time;
    this.time = 0;
    this.origin.set(nx, 0, nz);
    this.dirtyFrom = 0;
    this.dirtyCount = this.capacity;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
