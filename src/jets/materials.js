// Materials shared by all the jets.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, DataUtils, DoubleSide, EquirectangularReflectionMapping,
  HalfFloatType, LinearFilter, LinearSRGBColorSpace, MeshPhysicalMaterial, MeshStandardMaterial, Points, RGBAFormat,
  ShaderMaterial, Vector2,
} from 'three';

let studio = null;

/**
 * Small HDR sky painted in code: gives paint, metal and glass something to reflect when the
 * scene has no environment of its own (the hangar, or before the world is ready).
 */
export function studioEnvironment() {
  if (studio) return studio;
  const w = 256;
  const h = 128;
  const data = new Uint16Array(w * h * 4);
  const zenith = [0.16, 0.34, 0.72];
  const horizon = [1.05, 1.1, 1.15];
  const ground = [0.2, 0.17, 0.13];
  for (let j = 0; j < h; j++) {
    const up = (j / (h - 1)) * 2 - 1; // row 0 is straight down
    for (let i = 0; i < w; i++) {
      const a = (i / w) * Math.PI * 2;
      const c = [0, 0, 0];
      const ridge = 0.05 + 0.05 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11 + 2);
      const sun = Math.exp(-((a - 1.1) ** 2) * 14 - (up - 0.62) ** 2 * 30) * 16;
      const cloud = Math.max(0, Math.sin(a * 3 + up * 9) * Math.sin(a * 7 + 1.3 - up * 5)) * Math.max(0, 1 - Math.abs(up - 0.32) * 4) * 0.7;
      for (let k = 0; k < 3; k++) {
        const sky = zenith[k] + (horizon[k] - zenith[k]) * Math.pow(1 - Math.max(0, up), 3.5);
        const land = ground[k] * (0.45 + 0.7 * Math.pow(1 + Math.min(0, up), 3));
        const t = Math.min(1, Math.max(0, (up - ridge) * 14 + 0.5));
        c[k] = land + (sky + cloud + sun * [1, 0.92, 0.78][k] - land) * t;
      }
      const o = (j * w + i) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = DataUtils.toHalfFloat(c[k]);
      data[o + 3] = DataUtils.toHalfFloat(1);
    }
  }
  studio = new DataTexture(data, w, h, RGBAFormat, HalfFloatType);
  studio.mapping = EquirectangularReflectionMapping;
  studio.colorSpace = LinearSRGBColorSpace;
  studio.minFilter = studio.magFilter = LinearFilter;
  studio.needsUpdate = true;
  return studio;
}

/** Painted skin: one packed texture feeds bump (r), roughness (g) and metalness (b). */
export function skinMaterial(textures, livery, quality) {
  const coated = quality === 'high' && livery.finish !== 'matte';
  // Physical even without the clear coat: specularIntensity keeps grazing wings from going milky.
  const Material = quality === 'low' ? MeshStandardMaterial : MeshPhysicalMaterial;
  const m = new Material({ vertexColors: true, roughness: 1, metalness: 1 });
  if (quality !== 'low') m.specularIntensity = livery.finish === 'metal' ? 1 : 0.4;
  if (textures) {
    m.map = textures.map;
    m.roughnessMap = m.metalnessMap = textures.detail;
    if (quality !== 'low') {
      m.bumpMap = textures.detail;
      m.bumpScale = 0.6;
    }
  } else {
    m.color.set(livery.primary);
    m.roughness = 0.5;
    m.metalness = 0.1;
  }
  if (coated) {
    m.clearcoat = livery.finish === 'gloss' ? 0.3 : 0.08;
    m.clearcoatRoughness = 0.18;
  }
  // Saturated paint goes milky under a bright sky, so reflections are kept low except on metal.
  m.envMapIntensity = livery.finish === 'metal' ? 1 : 0.6;
  m.name = 'jet-skin';
  return m;
}

/** Bare metal of the exhausts. `uniforms.petals` opens and closes them, `uniforms.heat` makes them glow. */
export function metalMaterial(uniforms) {
  const m = new MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.42 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uPetals = uniforms.petals;
    shader.uniforms.uHeat = uniforms.heat;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 petal;\nuniform float uPetals;\nvarying vec2 vPetal;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPetal = petal.zw;
        transformed.xy = petal.xy + (transformed.xy - petal.xy) * mix(1.0, uPetals, petal.z);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uHeat;\nvarying vec2 vPetal;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float deep = (1.0 - vPetal.x) * (1.0 - vPetal.x);
        totalEmissiveRadiance += vPetal.y * uHeat * mix(vec3(0.1, 0.012, 0.002), vec3(2.2, 0.5, 0.09), deep);`)
      // No sky reaches the inside of the pipe.
      .replace('#include <opaque_fragment>', `outgoingLight = mix(outgoingLight, totalEmissiveRadiance + outgoingLight * 0.1, vPetal.y);
        #include <opaque_fragment>`);
  };
  m.name = 'jet-metal';
  return m;
}

/** Cockpit interior, pilots, intake ducts: matte and coloured per vertex. */
export function darkMaterial() {
  const m = new MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.62, side: DoubleSide });
  m.name = 'jet-dark';
  return m;
}

/** Tinted canopy: see-through face on, mirror-like at grazing angles. */
export function glassMaterial(tint) {
  const m = new MeshPhysicalMaterial({ color: tint, metalness: 0, roughness: 0.04, ior: 1.6, specularIntensity: 1, transparent: true, opacity: 0.34, depthWrite: false, envMapIntensity: 1.5 });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      float shine = max(max(reflectedLight.indirectSpecular.r + reflectedLight.directSpecular.r, reflectedLight.indirectSpecular.g + reflectedLight.directSpecular.g), reflectedLight.indirectSpecular.b + reflectedLight.directSpecular.b);
      diffuseColor.a = saturate(diffuseColor.a + rim * 0.55 + shine * 0.8);
      #include <opaque_fragment>`);
  };
  m.name = 'jet-glass';
  return m;
}

/** Hot turbine face deep inside the exhaust. */
export function burnerMaterial(uniforms) {
  return new ShaderMaterial({
    name: 'jet-burner',
    uniforms: { uPower: uniforms.power, uTime: uniforms.time },
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uPower; uniform float uTime; varying vec2 vUv;
      void main() {
        float r = length(vUv);
        float a = atan(vUv.y, vUv.x);
        float spokes = smoothstep(0.25, 0.6, abs(sin(a * 9.0))) * smoothstep(0.2, 0.35, r);
        float rings = 0.65 + 0.35 * sin(r * 26.0);
        float flicker = 0.93 + 0.07 * sin(uTime * 61.0 + r * 9.0);
        float p = uPower * flicker;
        vec3 cold = vec3(0.012, 0.012, 0.014) * (0.4 + spokes);
        // Annular flame holder: a bright ring round a darker hub.
        float ring = exp(-pow((r - 0.62) * 3.4, 2.0)) + 0.35 * exp(-r * r * 9.0);
        vec3 ember = vec3(1.0, 0.17, 0.025) * (0.08 + ring * (0.35 + 0.65 * spokes * rings));
        vec3 white = vec3(1.0, 0.72, 0.4) * (0.5 + ring);
        gl_FragColor = vec4(cold + ember * p * p * 1.5 + white * smoothstep(0.85, 1.5, p) * 3.2, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

const LIGHT_COLORS = { red: [1, 0.05, 0.03, 0], green: [0.03, 1, 0.25, 0], white: [1, 0.95, 0.85, 0], strobe: [1, 1, 1, 1], beacon: [1, 0.08, 0.04, 2] };

/** Soft halos of the navigation lights, one draw call. w of the colour: 0 steady, 1 strobe, 2 beacon. */
export function navLights(lights, uniforms) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(lights.flatMap((l) => l.position)), 3));
  geo.setAttribute('tone', new BufferAttribute(new Float32Array(lights.flatMap((l) => LIGHT_COLORS[l.kind])), 4));
  geo.setAttribute('size', new BufferAttribute(new Float32Array(lights.map((l) => l.size)), 1));
  const mat = new ShaderMaterial({
    name: 'jet-lights',
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: uniforms.time, uView: { value: new Vector2(1, 720) } },
    vertexShader: `
      attribute vec4 tone; attribute float size; uniform float uTime; uniform vec2 uView; varying vec3 vColor;
      void main() {
        float strobe = step(0.94, fract(uTime * 0.9)) + step(0.94, fract(uTime * 0.9 + 0.12));
        float beacon = pow(0.5 + 0.5 * sin(uTime * 5.0), 6.0);
        float on = tone.w < 0.5 ? 1.0 : tone.w < 1.5 ? strobe * 1.6 : beacon;
        vColor = tone.rgb * on;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        p.xyz *= 0.985; // win the depth test against the surface it sits on
        gl_Position = projectionMatrix * p;
        gl_PointSize = on < 0.02 ? 0.0 : clamp(size * 0.2 * projectionMatrix[1][1] * uView.y / max(0.1, -p.z), 1.5, 60.0);
      }`,
    fragmentShader: `
      varying vec3 vColor;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float halo = pow(max(0.0, 1.0 - r), 2.6);
        float core = smoothstep(0.28, 0.1, r);
        gl_FragColor = vec4((vColor * halo * 0.9 + (vColor + 0.25) * core * 1.6) * step(0.001, vColor.r + vColor.g), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  points.onBeforeRender = (renderer) => renderer.getDrawingBufferSize(mat.uniforms.uView.value).multiplyScalar(0.5);
  return points;
}

