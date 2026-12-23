// Materials shared by every obstacle. Colour is in the vertices; the shaders add what
// makes things belong in the river: a wet dark line at the water, moss above it, rain
// streaks, and rock with layers that is textured from three sides (no stretching).
import {
  Color, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, ShaderMaterial, UniformsLib, UniformsUtils, Vector4,
} from 'three';
import { surfaceTextures } from './textures.js';

const SIZE = { low: 256, medium: 512, high: 512 };

const WEATHER = /* glsl */ `
  // Object space is metres above the water for everything that stands still.
  float grime = texture2D(map, vObj.xy * 0.021 + vObj.zz * 0.017).r;
  diffuseColor.rgb *= 0.72 + grime * 0.42;
  float line = vObj.y + (grime - 0.6) * 3.0;
  float moss = smoothstep(7.5, 2.0, line) * 0.4;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.62, 0.78, 0.5), moss);
  float wet = 1.0 - smoothstep(1.0, 2.2, line);
  diffuseColor.rgb *= 1.0 - wet * 0.55;
`;

/** Adds the waterline and dirt to a standard material of something that stands in the river. */
function weathered(material) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n{${WEATHER}}`);
  };
  material.customProgramCacheKey = () => 'lp-weathered';
  return material;
}

/**
 * Rock that belongs to the cliffs around it: three tones of the biome picked by layers
 * and relief, turf where it is flat and greenery on the walls, the same recipe as the
 * terrain. The texture is projected along the three axes, so it never stretches.
 * Vertex colour is only light and shade here; the palette comes in uniforms.
 */
function rocky(material, palette) {
  const u = {
    uRock: { value: new Color() },
    uRockDark: { value: new Color() },
    uRockLight: { value: new Color() },
    uTurf: { value: new Color() },
    uTurf2: { value: new Color() },
    uCover: { value: new Vector4() }, // turf from, turf to, moss, layers
    uLayer: { value: 1 },
  };
  if (palette) {
    u.uRock.value.copy(palette.rock);
    u.uRockDark.value.copy(palette.rockDark);
    u.uRockLight.value.copy(palette.rockLight ?? new Color().copy(palette.rock).lerp(new Color(1, 0.95, 0.85), 0.35));
    u.uTurf.value.copy(palette.ground);
    u.uTurf2.value.copy(palette.ground2 ?? palette.ground);
    u.uCover.value.set(palette.coverLo ?? 0.62, palette.coverHi ?? 0.8, palette.moss ?? 0.15, palette.strata ?? 0.6);
    u.uLayer.value = palette.strataScale ?? 1;
    material.defines = { ...material.defines, STANDING: 1 };
  }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;\nvarying vec3 vObjN;\nvarying mat3 vToView;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vObj = position;
        vObjN = normal;
        #ifdef USE_INSTANCING
          vObj = vObj * length(instanceMatrix[0].xyz) + float(gl_InstanceID % 7) * 3.1;
          vToView = normalMatrix * mat3(normalize(instanceMatrix[0].xyz), normalize(instanceMatrix[1].xyz), normalize(instanceMatrix[2].xyz));
        #else
          vToView = normalMatrix;
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec3 vObj;
        varying vec3 vObjN;
        varying mat3 vToView;
        uniform vec3 uRock, uRockDark, uRockLight, uTurf, uTurf2;
        uniform vec4 uCover;
        uniform float uLayer;
        vec3 gW;
        float gSoft;
        // Triplanar grey value; v is always up on the sides.
        float tri(sampler2D t, vec3 q) {
          return texture2D(t, q.zy).r * gW.x + texture2D(t, q.xy).r * gW.z + texture2D(t, q.xz).r * gW.y;
        }
        vec3 triBump(sampler2D t, vec3 q) {
          vec2 nx = texture2D(t, q.zy).xy * 2.0 - 1.0;
          vec2 ny = texture2D(t, q.xz).xy * 2.0 - 1.0;
          vec2 nz = texture2D(t, q.xy).xy * 2.0 - 1.0;
          return vec3(0.0, nx.y, nx.x) * gW.x + vec3(ny.x, 0.0, ny.y) * gW.y + vec3(nz.xy, 0.0) * gW.z;
        }`)
      .replace('#include <map_fragment>', '')
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          vec3 n0 = normalize(vObjN);
          gW = pow(abs(n0), vec3(5.0));
          gW /= gW.x + gW.y + gW.z;
          // Stretched upwards: gullies and columns, like the canyon walls.
          float r1 = tri(map, vObj * vec3(0.034, 0.015, 0.034));
          float broad = tri(map, vObj * 0.0061 + 0.37);
          #ifdef USE_NORMALMAP_TANGENTSPACE
            float r2 = tri(map, vObj * vec3(0.12, 0.085, 0.12) + 0.5);
          #else
            float r2 = 0.5;
          #endif
          float shade = (r1 - 0.5) * 1.15 + (r2 - 0.5) * 1.0;
          #ifdef STANDING
            float relief = r1 + (r2 - 0.5) * 0.4;
            float h = (vObj.y + (broad - 0.5) * 12.0 + (r1 - 0.5) * 2.5) * uLayer;
            float layers = (smoothstep(0.4, 0.6, texture2D(map, vec2(0.31, h * 0.0113)).r) - 0.5)
              + (texture2D(map, vec2(0.67, h * 0.047)).r - 0.5) * 1.3;
            float tone = layers * (0.25 + uCover.w) * 1.2 * (1.0 - gW.y * 0.7) + shade * 0.8 + (broad - 0.5) * 0.35;
            vec3 c = tone < 0.0 ? mix(uRock, uRockDark, min(1.0, -tone * 1.15)) : mix(uRock, uRockLight, min(1.0, tone * 1.15));
            vec3 turf = mix(uTurf, uTurf2, smoothstep(0.35, 0.65, broad * 0.5 + r2 * 0.5)) * (0.5 + r2);
            float up = n0.y + (relief - 0.5) * 0.4 + (broad - 0.5) * 0.3;
            float cover = smoothstep(uCover.x, uCover.y, up) * smoothstep(4.0, 9.0, vObj.y);
            float moss = uCover.z * smoothstep(0.5, 0.68, broad * 0.75 + relief * 0.3 + n0.y * 0.26 - 0.03) * smoothstep(3.0, 14.0, vObj.y);
            c = mix(c, mix(uTurf * 0.62, turf, 0.45) * (0.5 + r1), moss * (1.0 - cover));
            c = mix(c, turf, cover);
            float wet = 1.0 - smoothstep(0.4, 2.6, vObj.y + (r1 - 0.5) * 2.6);
            c *= 1.0 - wet * 0.52;
            gSoft = max(cover, moss * 0.4);
            diffuseColor.rgb *= c;
          #else
            gSoft = 0.0;
            diffuseColor.rgb *= clamp(1.0 + shade * 0.62 + (broad - 0.5) * 0.5, 0.25, 1.8);
          #endif
        }`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 on = normalize(vObjN) + (triBump(normalMap, vObj * vec3(0.034, 0.015, 0.034)) * 1.2 + triBump(normalMap, vObj * vec3(0.12, 0.085, 0.12) + 0.5)) * normalScale.x * (1.0 - 0.7 * gSoft);
          normal = normalize(vToView * normalize(on));
        #endif`);
  };
  material.customProgramCacheKey = () => `lp-rock-${palette ? 'standing' : 'loose'}`;
  return material;
}

/** Foam where something stands in the current. uv.x = 0 at the wall, 1 at the outer edge. */
function foamMaterial(light) {
  return new ShaderMaterial({
    name: 'obstacle-foam',
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: { value: 0 }, uLight: light },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform vec3 uLight;
      #include <fog_pars_fragment>
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 4375.5); }
      float n(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
      }
      void main() {
        float r = vUv.x;
        float rip = n(vec2(vUv.y * 0.9, r * 5.0 - uTime * 0.7)) * 0.6 + n(vec2(vUv.y * 2.3 + 7.0, r * 11.0 - uTime * 1.1)) * 0.4;
        float a = smoothstep(r * 0.95, r * 0.95 + 0.25, rip) * (1.0 - r) * 0.85;
        a = max(a, (1.0 - smoothstep(0.02, 0.16, r)) * 0.7);
        if (a < 0.01) discard;
        gl_FragColor = vec4(vec3(0.8, 0.88, 0.9) * uLight, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
    transparent: true, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
  });
}

/** Falling water: dam spillways and cave drips. uv.y runs down in metres. */
function fallsMaterial(foam) {
  const m = foam.clone();
  m.name = 'obstacle-falls';
  m.side = DoubleSide;
  m.polygonOffset = false;
  m.uniforms.uTime = foam.uniforms.uTime;
  m.uniforms.uLight = foam.uniforms.uLight;
  m.fragmentShader = foam.fragmentShader.replace(/void main\(\) \{[\s\S]*?if \(a < 0\.01\) discard;/, /* glsl */ `
      void main() {
        // Threads of water: fine across, long downwards, breaking up as they fall.
        float x = vUv.x * 9.0;
        float s = n(vec2(x, vUv.y * 0.16 - uTime * 2.6)) * 0.4 + n(vec2(x * 2.3 + 5.0, vUv.y * 0.3 - uTime * 4.2)) * 0.35
          + n(vec2(x * 5.1, vUv.y * 0.9 - uTime * 7.0)) * 0.25;
        float rag = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
        float a = smoothstep(0.62 - rag * 0.5, 0.95 - rag * 0.35, s + 0.12) * 0.9;`);
  return m;
}

export class Materials {
  constructor(quality) {
    this.quality = quality;
    const size = SIZE[quality] ?? 512;
    const aniso = quality === 'low' ? 2 : 6;
    this.surfaces = {};
    for (const name of ['stone', 'rock', 'steel', 'concrete', 'paint']) this.surfaces[name] = surfaceTextures(name, size, aniso);
    const bumpy = quality !== 'low';
    const make = (this.make = (name, extra) =>
      new MeshStandardMaterial({
        name: `obstacle-${name}`,
        vertexColors: true,
        map: this.surfaces[name].map,
        normalMap: bumpy ? this.surfaces[name].normalMap : null,
        ...extra,
      }));
    this.stone = weathered(make('stone', { roughness: 0.92 }));
    this.concrete = weathered(make('concrete', { roughness: 0.88 }));
    this.steel = weathered(make('steel', { roughness: 0.62, metalness: 0.25 }));
    this.paint = weathered(make('paint', { roughness: 0.45, metalness: 0.05 }));
    // The same paint for things that move (their object space is not the river's).
    this.moving = make('paint', { roughness: 0.42, metalness: 0.05 });
    this.boulder = rocky(make('rock', { roughness: 0.95 }), null);
    this.leaf = new MeshStandardMaterial({ name: 'obstacle-leaf', vertexColors: true, roughness: 0.95 });
    this.rocks = new Map(); // one rock material per palette
    // Windows, lamps and signs: vertex colours above 1 feed the bloom.
    this.glow = new MeshBasicMaterial({ name: 'obstacle-glow', vertexColors: true });
    this.light = { value: new Color(1, 1, 1) }; // how bright white things look now
    this.foam = foamMaterial(this.light);
    this.falls = fallsMaterial(this.foam);
  }

  /** Rock in the colours of a biome. They all share one shader program. */
  rockFor(palette) {
    let m = this.rocks.get(palette);
    if (!m) {
      m = rocky(this.make('rock', { roughness: 0.95 }), palette);
      this.rocks.set(palette, m);
    }
    return m;
  }

  /** Forgets the rock of a one-off palette (a blend between two biomes). */
  dropRock(palette) {
    this.rocks.get(palette)?.dispose();
    this.rocks.delete(palette);
  }

  get all() {
    return [this.stone, this.concrete, this.steel, this.paint, this.moving, this.leaf, this.glow, this.foam, this.falls];
  }

  /** @param mood palette of the biome around the camera, if there is a world */
  update(time, mood) {
    this.foam.uniforms.uTime.value = time % 600;
    if (!mood?.sunPower) return;
    const l = this.light.value.copy(mood.sun).multiplyScalar(mood.sunPower * 0.14);
    const { ambSky: s, ambient: k } = mood;
    l.setRGB(Math.min(1.05, l.r + s.r * k * 0.55), Math.min(1.05, l.g + s.g * k * 0.55), Math.min(1.05, l.b + s.b * k * 0.55));
  }

  dispose() {
    for (const s of Object.values(this.surfaces)) {
      s.map.dispose();
      s.normalMap.dispose();
    }
    for (const m of [...this.all, this.boulder, ...this.rocks.values()]) m.dispose();
  }
}
