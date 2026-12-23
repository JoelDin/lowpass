// Soft camera-facing sprites: dust and spray (blended) and light halos (added).
// Two draw calls for all of them, fixed pools, no allocations after creation.
import {
  AdditiveBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending,
  PlaneGeometry, ShaderMaterial, UniformsLib, UniformsUtils,
} from 'three';

const VERTEX = /* glsl */ `
  attribute vec4 iPos;   // position, size
  attribute vec4 iColor;
  attribute float iSpin;
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vSeed;
  #include <fog_pars_vertex>
  void main() {
    vUv = position.xy * 2.0;
    vColor = iColor;
    vSeed = iSpin;
    vec4 mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0);
    float c = cos(iSpin), s = sin(iSpin);
    mvPosition.xy += mat2(c, s, -s, c) * position.xy * iPos.w;
    #ifdef HALO
      mvPosition.xyz *= 0.985; // in front of the lamp it belongs to
      vColor.a *= smoothstep(2.0, 14.0, -mvPosition.z);
    #else
      vColor.a *= smoothstep(10.0, 75.0, -mvPosition.z); // never a wall of dust in the face
    #endif
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;

const FRAGMENT = /* glsl */ `
  varying vec2 vUv;
  varying vec4 vColor;
  varying float vSeed;
  uniform vec3 uLight;
  #include <fog_pars_fragment>
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
  float n(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
  }
  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;
    #ifdef HALO
      float a = pow(max(0.0, 1.0 - r), 3.0) + 0.25 * smoothstep(0.16, 0.0, r);
      gl_FragColor = vec4(vColor.rgb * a * vColor.a, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #ifdef USE_FOG
        #ifdef ATMO // the world's own air (world/atmosphere.js)
          gl_FragColor.rgb *= 1.0 - 0.85 * atmoFog(vFogRel).a;
        #elif defined( FOG_EXP2 )
          gl_FragColor.rgb *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth * 0.6);
        #endif
      #endif
    #else
      vec2 p = vUv * 2.2 + vSeed * 9.0;
      float puff = n(p) * 0.6 + n(p * 2.3) * 0.4;
      float a = smoothstep(1.0, 0.25, r + (puff - 0.5) * 0.9) * vColor.a;
      // Lit from above.
      gl_FragColor = vec4(vColor.rgb * uLight * (0.72 + 0.28 * vUv.y + (puff - 0.5) * 0.5), a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    #endif
  }`;

class Layer {
  constructor(capacity, halo, light) {
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    this.pos = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.color = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.spin = new InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(DynamicDrawUsage);
    g.setAttribute('iPos', this.pos);
    g.setAttribute('iColor', this.color);
    g.setAttribute('iSpin', this.spin);
    g.instanceCount = 0;
    const material = new ShaderMaterial({
      name: halo ? 'obstacle-halo' : 'obstacle-dust',
      defines: halo ? { HALO: 1 } : {},
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uLight: light },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: true,
      blending: halo ? AdditiveBlending : NormalBlending,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = halo ? 6 : 5;
    this.capacity = capacity;
    this.count = 0;
  }

  begin() {
    this.count = 0;
  }

  put(x, y, z, size, r, g, b, a, spin = 0) {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.pos.setXYZW(i, x, y, z, size);
    this.color.setXYZW(i, r, g, b, a);
    this.spin.setX(i, spin);
  }

  end() {
    this.mesh.geometry.instanceCount = this.count;
    for (const a of [this.pos, this.color, this.spin]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.count * a.itemSize);
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

const FIELDS = 13; // x y z vx vy vz age life size grow drag gravity spin

export class Sprites {
  /** @param light uniform { value: Color } with the brightness of the day. */
  constructor(parent, quality, light) {
    this.max = quality === 'low' ? 140 : 320;
    this.dust = new Layer(this.max, false, light);
    this.halo = new Layer(260, true, light);
    parent.add(this.dust.mesh, this.halo.mesh);
    this.p = new Float64Array(this.max * FIELDS);
    this.tint = new Float32Array(this.max * 4);
    this.next = 0;
  }

  /** One puff. Coordinates are world space. */
  puff(x, y, z, vx, vy, vz, { life = 1.6, size = 5, grow = 6, drag = 1.4, gravity = 0, r = 1, g = 1, b = 1, a = 0.7 }) {
    const k = this.next;
    this.next = (k + 1) % this.max;
    const { p, tint } = this;
    const i = k * FIELDS;
    p[i] = x;
    p[i + 1] = y;
    p[i + 2] = z;
    p[i + 3] = vx;
    p[i + 4] = vy;
    p[i + 5] = vz;
    p[i + 6] = 0;
    p[i + 7] = life;
    p[i + 8] = size;
    p[i + 9] = grow;
    p[i + 10] = drag;
    p[i + 11] = gravity;
    p[i + 12] = Math.random() * 6.28;
    tint[k * 4] = r;
    tint[k * 4 + 1] = g;
    tint[k * 4 + 2] = b;
    tint[k * 4 + 3] = a;
  }

  /** Moves the puffs and writes them, relative to the pool's origin. */
  update(dt, originZ) {
    const { p, tint, dust } = this;
    dust.begin();
    for (let k = 0; k < this.max; k++) {
      const i = k * FIELDS;
      const life = p[i + 7];
      if (life <= 0) continue;
      const age = (p[i + 6] += dt);
      if (age >= life) {
        p[i + 7] = 0;
        continue;
      }
      const slow = Math.exp(-p[i + 10] * dt);
      p[i + 3] *= slow;
      p[i + 4] = p[i + 4] * slow - p[i + 11] * dt;
      p[i + 5] *= slow;
      p[i] += p[i + 3] * dt;
      p[i + 1] += p[i + 4] * dt;
      p[i + 2] += p[i + 5] * dt;
      const t = age / life;
      const fade = Math.min(1, t * 9) * (1 - t) * (1 - t * 0.4);
      dust.put(p[i], p[i + 1], p[i + 2] - originZ, p[i + 8] + p[i + 9] * Math.sqrt(t), tint[k * 4], tint[k * 4 + 1], tint[k * 4 + 2], tint[k * 4 + 3] * fade, p[i + 12] + t * 0.6);
    }
    dust.end();
  }

  reset() {
    this.p.fill(0);
  }

  dispose() {
    this.dust.dispose();
    this.halo.dispose();
  }
}
