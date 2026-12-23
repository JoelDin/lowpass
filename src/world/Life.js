// Small moving things: flocks of birds over the river and whatever floats in the air
// (snow, petals, embers, pollen, fireflies). One draw call each.
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, NormalBlending, Points, ShaderMaterial, Vector3, Vector4, Color,
} from 'three';
import { ATMO_GLSL, atmoUniform } from './atmosphere.js';

const BOX = new Vector3(70, 34, 90); // the air volume that wraps around the camera

const MOTES_VERTEX = /* glsl */ `
#include <common>
attribute float aSeed;
uniform vec3 uOrigin; // camera position modulo the box
uniform vec4 uMove;   // fall offset, size, pixel scale, amount
varying float vAlpha;
varying float vSpin;
const vec3 BOX = vec3( ${BOX.x.toFixed(1)}, ${BOX.y.toFixed(1)}, ${BOX.z.toFixed(1)} );
${ATMO_GLSL}
void main() {
  vec3 p = position * BOX;
  p.y -= uMove.x * ( 0.7 + 0.6 * aSeed );
  p.xz += vec2( sin( A_TIME * ( 0.5 + aSeed ) + aSeed * 40.0 ), cos( A_TIME * ( 0.4 + aSeed * 0.7 ) + aSeed * 70.0 ) ) * 1.6;
  vec3 rel = mod( p - uOrigin, BOX ) - BOX * 0.5;
  vSpin = aSeed * 90.0 + A_TIME * ( 1.0 + 3.0 * fract( aSeed * 13.0 ) );
  float d = length( rel );
  vAlpha = smoothstep( 44.0, 18.0, d ) * smoothstep( 1.5, 6.0, d ) * step( aSeed, uMove.w );
  if ( cameraPosition.y + rel.y < 0.1 ) vAlpha = 0.0;
  vec4 mv = vec4( mat3( viewMatrix ) * rel, 1.0 );
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp( uMove.y * ( 0.6 + 0.8 * fract( aSeed * 37.0 ) ) * uMove.z / max( 0.5, - mv.z ), 1.0, 26.0 );
}`;
const MOTES_FRAGMENT = /* glsl */ `
#include <common>
uniform vec3 uColor;
uniform float uGlow;
uniform float uPetal;
varying float vAlpha;
varying float vSpin;
${ATMO_GLSL}
void main() {
  vec2 q = ( gl_PointCoord - 0.5 ) * 2.0;
  q = mat2( cos( vSpin ), sin( vSpin ), - sin( vSpin ), cos( vSpin ) ) * q;
  q.y *= mix( 1.0, 1.9 + 0.9 * sin( vSpin * 2.3 ), uPetal ); // petals tumble
  float r = length( q );
  float a = smoothstep( 1.0, mix( 0.2, 0.75, uPetal ), r ) * vAlpha;
  if ( a < 0.01 ) discard;
  vec3 lit = uColor * mix( A_AMBSKY * 0.7 + A_SUNCOL * 0.45, vec3( 1.7 ), uGlow );
  gl_FragColor = vec4( lit, a * 0.85 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BIRD_VERTEX = /* glsl */ `
attribute vec4 aBird; // offset xyz, phase
varying vec3 vFogRel;
${ATMO_GLSL}
void main() {
  vec3 p = position;
  float beat = A_TIME * ( 7.0 + aBird.w ) + aBird.w * 6.28;
  float glide = smoothstep( -0.3, 0.5, sin( A_TIME * 0.6 + aBird.w * 9.0 ) );
  p.y += abs( position.x ) * sin( beat ) * 0.7 * glide;
  vec3 at = aBird.xyz + vec3( sin( A_TIME * 0.5 + aBird.w * 5.0 ), 0.6 * sin( A_TIME * 0.8 + aBird.w * 8.0 ), 0.0 ) * 1.5;
  vec4 mv = modelViewMatrix * vec4( at + p * 1.25, 1.0 );
  vFogRel = mv.xyz * mat3( viewMatrix );
  gl_Position = projectionMatrix * mv;
}`;
const BIRD_FRAGMENT = /* glsl */ `
#include <common>
${ATMO_GLSL}
varying vec3 vFogRel;
void main() {
  vec4 air = atmoFog( vFogRel );
  vec3 c = mix( A_AMBSKY * 0.9 + A_SUNCOL * 0.25, air.rgb, air.a );
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const mod = (a, n) => ((a % n) + n) % n;

export class Life {
  constructor(quality) {
    this.fall = 0;
    this.motes = this._createMotes({ low: 220, medium: 600, high: 1100 }[quality]);
    this.birds = this._createBirds(quality === 'low' ? 9 : 22);
    this.birdD = -1;
  }

  _createMotes(count) {
    const g = new BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = Math.random();
      pos[i * 3 + 1] = Math.random();
      pos[i * 3 + 2] = Math.random();
      seed[i] = (i + 0.5) / count;
    }
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new BufferAttribute(seed, 1));
    const m = new Points(g, new ShaderMaterial({
      name: 'Motes', transparent: true, depthWrite: false, blending: NormalBlending,
      uniforms: {
        uAtmo: atmoUniform, uOrigin: { value: new Vector3() }, uMove: { value: new Vector4() },
        uColor: { value: new Color() }, uGlow: { value: 0 }, uPetal: { value: 0 },
      },
      vertexShader: MOTES_VERTEX, fragmentShader: MOTES_FRAGMENT,
    }));
    m.frustumCulled = false;
    m.renderOrder = 5;
    m.matrixAutoUpdate = false;
    return m;
  }

  _createBirds(count) {
    const g = new InstancedBufferGeometry();
    // Two wings and a sliver of body; the beak points to -Z.
    g.setAttribute('position', new BufferAttribute(new Float32Array([
      0, 0, -0.35, -1, 0, 0.12, 0, 0, 0.22, 0, 0, -0.35, 0, 0, 0.22, 1, 0, 0.12, 0, 0.05, -0.6, -0.09, 0, 0.5, 0.09, 0, 0.5,
    ]), 3));
    this.birdData = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aBird', this.birdData);
    g.instanceCount = count;
    const m = new Mesh(g, new ShaderMaterial({
      name: 'Birds', side: DoubleSide, uniforms: { uAtmo: atmoUniform }, vertexShader: BIRD_VERTEX, fragmentShader: BIRD_FRAGMENT,
    }));
    m.frustumCulled = false;
    m.visible = false;
    return m;
  }

  _placeFlock(d, canyon) {
    const a = this.birdData.array;
    const count = a.length / 4;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.birds.position.set(canyon.centerX(d) + side * canyon.halfWidth(d) * 0.45, 26 + Math.random() * 45, -d);
    this.birdDrift = -side * (3 + Math.random() * 4);
    for (let i = 0; i < count; i++) {
      // A loose V.
      const row = Math.ceil(i / 2);
      const s = i % 2 ? 1 : -1;
      a[i * 4] = s * row * 2.4 + Math.random() * 1.6;
      a[i * 4 + 1] = Math.random() * 2.5;
      a[i * 4 + 2] = row * 2.1 + Math.random() * 1.8;
      a[i * 4 + 3] = Math.random();
    }
    this.birdData.needsUpdate = true;
    this.birdD = d;
  }

  update(dt, { d, camera, palette, canyon, pixelHeight }) {
    // Motes: the box follows the camera, the pattern stays put in the world.
    const { uOrigin, uMove, uColor, uGlow, uPetal } = this.motes.material.uniforms;
    this.fall = mod(this.fall + palette.moteFall * dt, BOX.y * 200);
    const c = camera.position;
    uOrigin.value.set(mod(c.x, BOX.x), mod(c.y, BOX.y), mod(c.z, BOX.z));
    const focal = pixelHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
    uMove.value.set(this.fall, 0.13 * palette.moteSize, focal, palette.motes);
    uColor.value.copy(palette.mote);
    uGlow.value = palette.moteGlow;
    uPetal.value = palette.motePetal;
    this.motes.material.blending = palette.moteGlow > 0.6 ? AdditiveBlending : NormalBlending;
    this.motes.visible = palette.motes > 0.02;

    // Birds: a flock every kilometre or so, crossing slowly. None in lava or deep snow.
    const welcome = palette.id !== 'volcanic' && palette.id !== 'night';
    if (this.birdD < 0 || d > this.birdD + 40 || d < this.birdD - 3000) this._placeFlock(d + 900 + Math.random() * 1100, canyon);
    this.birds.visible = welcome;
    this.birds.position.z -= 11 * dt;
    this.birdD += 11 * dt;
    this.birds.position.x += this.birdDrift * dt;
  }

  dispose() {
    for (const m of [this.motes, this.birds]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
