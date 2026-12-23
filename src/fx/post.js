// Final image: HDR multisampled scene -> progressive bloom -> one composite pass with radial
// and chromatic blur, heat haze, water on the lens, vignette, grade and flash.
// "low" draws straight to the canvas and only lays a vignette/flash overlay on top.
import {
  ACESFilmicToneMapping, AdditiveBlending, BufferAttribute, BufferGeometry, Color, HalfFloatType, LinearFilter, Mesh,
  NoBlending, NoToneMapping, NormalBlending, OrthographicCamera, Scene, ShaderMaterial, Vector2, WebGLRenderTarget,
} from 'three';

const FULLSCREEN = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LEVELS = { medium: 4, high: 6 };

export class Post {
  constructor(renderer, noise, quality) {
    this.renderer = renderer;
    if (renderer.toneMapping === NoToneMapping) renderer.toneMapping = ACESFilmicToneMapping;
    this.size = new Vector2(1, 1);
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad = new Mesh(tri);
    this.quad.frustumCulled = false;
    this.scene = new Scene();
    this.scene.add(this.quad);

    // Values the effects drive every frame.
    this.state = {
      uBlur: { value: 0 }, uAberration: { value: 0 }, uFocus: { value: new Vector2(0.5, 0.5) }, uVignette: { value: 0.32 },
      uFlash: { value: new Color(0, 0, 0) }, uFlashAmount: { value: 0 }, uBloom: { value: 0.055 }, uTime: { value: 0 },
      uHeat: { value: 0 }, uHeatPos: { value: new Vector2(0.5, 0.4) }, uWet: { value: 0 }, uAspect: { value: 1.78 }, uSaturation: { value: 1.08 },
      uDamage: { value: 0 },
    };
    const pass = (name, uniforms, fragmentShader, extra) => new ShaderMaterial({ name, uniforms, vertexShader: FULLSCREEN, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false, ...extra });

    this.down = pass('post-down', { tMap: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } }, `
      uniform sampler2D tMap; uniform vec2 uTexel; uniform float uFirst; varying vec2 vUv;
      vec3 tap(vec2 o) { return clamp(texture2D(tMap, vUv + o * uTexel).rgb, vec3(0.0), vec3(40.0)); }
      // Karis weight: single hot pixels do not flicker into big blobs.
      vec4 w(vec3 c) { float k = mix(1.0, 1.0 / (1.0 + max(c.r, max(c.g, c.b))), uFirst); return vec4(c * k, k); }
      void main() {
        vec4 s = w(tap(vec2(0.0))) * 4.0;
        s += w(tap(vec2(-1.0, -1.0))) + w(tap(vec2(1.0, -1.0))) + w(tap(vec2(-1.0, 1.0))) + w(tap(vec2(1.0, 1.0)));
        vec3 c = s.rgb / s.a;
        // Only what is brighter than sunlit paint blooms.
        if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.75, 2.2, l); }
        gl_FragColor = vec4(c, 1.0);
      }`);
    this.up = pass('post-up', { tMap: { value: null }, uTexel: { value: new Vector2() }, uGain: { value: 1 } }, `
      uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tMap, vUv).rgb * 4.0;
        for (int i = 0; i < 4; i++) {
          vec2 d = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
          c += texture2D(tMap, vUv + d * uTexel).rgb * 2.0;
          c += texture2D(tMap, vUv + (d + d.yx * vec2(1.0, -1.0)) * uTexel).rgb;
        }
        gl_FragColor = vec4(c / 16.0 * uGain, 1.0);
      }`, { blending: AdditiveBlending, transparent: true });

    const look = `
      uniform float uVignette, uFlashAmount, uAspect, uSaturation, uDamage; uniform vec3 uFlash;
      vec3 finish(vec3 c, vec2 uv) {
        // Gentle grade in display space: contrast, cool shadows, warm lights.
        c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, uSaturation);
        c += mix(vec3(-0.008, 0.002, 0.018), vec3(0.016, 0.006, -0.014), smoothstep(0.1, 0.8, l));
        vec2 q = (uv - 0.5) * vec2(min(uAspect, 1.9) / 1.78, 1.0);
        float edge = smoothstep(0.32, 0.92, length(q) * 1.18);
        c *= 1.0 - edge * uVignette;
        c = mix(c, vec3(0.75, 0.05, 0.03), edge * uDamage * 0.75);
        return mix(c, uFlash, uFlashAmount);
      }`;
    this.composite = pass('post-composite', { ...this.state, tScene: { value: null }, tBloom: { value: null }, uNoise: { value: noise } }, `
      uniform sampler2D tScene, tBloom, uNoise; uniform float uBlur, uAberration, uBloom, uTime, uHeat, uWet; uniform vec2 uFocus, uHeatPos;
      varying vec2 vUv;
      ${look}
      void main() {
        vec2 uv = vUv;
        #ifdef LENS
        if (uHeat > 0.01) {
          // Hot air shimmering behind the engines.
          vec2 d = (uv - uHeatPos) * vec2(uAspect, 1.0);
          float m = exp(-dot(d, d) * 130.0) * uHeat;
          vec4 n = textureLod(uNoise, uv * vec2(3.2, 2.0) + vec2(0.0, uTime * 0.9), 0.0);
          uv += (n.rg - 0.5) * m * 0.007;
        }
        if (uWet > 0.01) {
          // A few drops on the edge of the lens after skimming the river, sliding outwards.
          vec2 g = (vUv - 0.5) * vec2(uAspect, 1.0) * 5.0 + vec2(17.0, 31.0);
          vec2 cell = floor(g);
          vec3 h = fract(sin(vec3(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)), dot(cell, vec2(419.2, 371.9)))) * 43758.5453);
          float size = 0.07 + 0.16 * h.z * h.z;
          vec2 o = g - cell - mix(vec2(0.28), vec2(0.72), h.xy);
          float r = length(o) / size;
          // Each drop bends the picture like a small soft lens; only a few cells have one.
          float on = step(0.72, fract(h.z * 7.3 + h.x)) * smoothstep(0.3, 0.55, length(vUv - 0.5)) * smoothstep(h.y * 0.6, h.y * 0.6 + 0.4, uWet);
          uv -= o / vec2(uAspect, 1.0) * smoothstep(1.0, 0.35, r) * on * 0.3;
        }
        #endif
        vec2 d = uv - uFocus;
        float r2 = dot(d, d);
        vec3 c;
        float amount = uBlur * smoothstep(0.015, 0.45, r2);
        float shift = (uAberration + 0.0012) * r2;
        if (amount + shift > 0.0008) {
          c = vec3(0.0);
          float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          for (int i = 0; i < TAPS; i++) {
            float k = 1.0 - amount * (float(i) + jitter) / float(TAPS);
            vec3 s = vec3(texture2D(tScene, uFocus + d * (k - shift)).r, texture2D(tScene, uFocus + d * k).g, texture2D(tScene, uFocus + d * (k + shift)).b);
            // Averaged in a compressed range, so one hot pixel does not leave a dotted trail.
            c += s / (1.0 + s);
          }
          c /= float(TAPS);
          c /= max(vec3(0.02), 1.0 - c);
        } else c = texture2D(tScene, uv).rgb;
        c += texture2D(tBloom, uv).rgb * uBloom;
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = finish(gl_FragColor.rgb, vUv);
        // A hint of dither hides banding in the sky.
        gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
      }`, { toneMapped: true, defines: { TAPS: 6 } });
    this.overlay = pass('post-overlay', this.state, `
      varying vec2 vUv; ${look}
      void main() {
        vec2 q = (vUv - 0.5) * vec2(min(uAspect, 1.9) / 1.78, 1.0);
        float edge = smoothstep(0.32, 0.92, length(q) * 1.18);
        float dark = edge * uVignette;
        vec3 c = vec3(0.75, 0.05, 0.03) * edge * uDamage;
        float a = max(dark, edge * uDamage * 0.75);
        gl_FragColor = vec4(mix(c, uFlash, uFlashAmount), mix(a, 1.0, uFlashAmount));
      }`, { blending: NormalBlending, transparent: true });
    this.targets = [];
    this.setQuality(quality);
  }

  setQuality(quality) {
    this.quality = quality;
    const high = quality === 'high';
    this.composite.defines.TAPS = high ? 12 : 6;
    if (high) this.composite.defines.LENS = 1;
    else delete this.composite.defines.LENS;
    this.composite.needsUpdate = true;
    this.#allocate();
  }

  resize(w, h, dpr = 1) {
    this.size.set(Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr)));
    this.state.uAspect.value = w / h;
    this.#allocate();
  }

  #allocate() {
    this.#free();
    if (this.quality === 'low' || this.size.x < 2) return;
    const { x, y } = this.size;
    this.hdr = new WebGLRenderTarget(x, y, { type: HalfFloatType, samples: 4, minFilter: LinearFilter, magFilter: LinearFilter });
    this.hdr.texture.name = 'post-hdr';
    let [w, h] = [x, y];
    for (let i = 0; i < LEVELS[this.quality]; i++) {
      w = Math.max(1, w >> 1);
      h = Math.max(1, h >> 1);
      this.targets.push(new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));
    }
  }

  #free() {
    this.hdr?.dispose();
    this.hdr = null;
    for (const t of this.targets) t.dispose();
    this.targets.length = 0;
  }

  #draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
  }

  render(scene, camera) {
    const { renderer, targets } = this;
    const autoClear = renderer.autoClear;
    const shadows = renderer.shadowMap.autoUpdate;
    if (!this.hdr) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      renderer.autoClear = false;
      renderer.shadowMap.autoUpdate = false;
      this.#draw(this.overlay, null);
    } else {
      renderer.setRenderTarget(this.hdr);
      renderer.render(scene, camera);
      renderer.autoClear = false;
      renderer.shadowMap.autoUpdate = false;
      // Down the chain and back up, adding each level to the one above.
      let source = this.hdr;
      targets.forEach((target, i) => {
        this.down.uniforms.tMap.value = source.texture;
        this.down.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
        this.down.uniforms.uFirst.value = i === 0 ? 1 : 0;
        this.#draw(this.down, target);
        source = target;
      });
      for (let i = targets.length - 1; i > 0; i--) {
        this.up.uniforms.tMap.value = targets[i].texture;
        this.up.uniforms.uTexel.value.set(1 / targets[i].width, 1 / targets[i].height);
        this.up.uniforms.uGain.value = 1;
        this.#draw(this.up, targets[i - 1]);
      }
      this.composite.uniforms.tScene.value = this.hdr.texture;
      this.composite.uniforms.tBloom.value = targets[0].texture;
      this.#draw(this.composite, null);
    }
    renderer.autoClear = autoClear;
    renderer.shadowMap.autoUpdate = shadows;
  }

  dispose() {
    this.#free();
    for (const m of [this.down, this.up, this.composite, this.overlay]) m.dispose();
    this.quad.geometry.dispose();
  }
}
