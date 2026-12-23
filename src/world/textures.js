// Seamless detail textures, drawn once by the GPU at start-up (a few milliseconds)
// instead of shipping image files.
import {
  LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping,
  Scene, ShaderMaterial, WebGLRenderTarget,
} from 'three';

// Periodic noise: every function takes a whole-number period so the result tiles.
const NOISE = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTexel;

vec2 hash22( vec2 p ) {
  vec3 a = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) );
  a += dot( a, a.yzx + 33.33 );
  return fract( ( a.xx + a.yz ) * a.zy );
}
// Gradient noise, about -1 to 1.
float gnoise( vec2 p, vec2 per, float seed ) {
  vec2 i = floor( p ), f = fract( p );
  vec2 u = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
  #define G( o ) dot( hash22( mod( i + o, per ) + seed ) * 2.0 - 1.0, f - o )
  return 1.6 * mix( mix( G( vec2( 0, 0 ) ), G( vec2( 1, 0 ) ), u.x ), mix( G( vec2( 0, 1 ) ), G( vec2( 1, 1 ) ), u.x ), u.y );
}
float fbm( vec2 uv, vec2 per, float seed, int oct ) {
  float s = 0.0, a = 0.5;
  for ( int i = 0; i < oct; i ++ ) {
    s += a * gnoise( uv * per, per, seed );
    per *= 2.0; a *= 0.5; seed += 17.0;
  }
  return s;
}
float ridge( vec2 uv, vec2 per, float seed, int oct ) {
  float s = 0.0, a = 0.5;
  for ( int i = 0; i < oct; i ++ ) {
    s += a * ( 1.0 - abs( gnoise( uv * per, per, seed ) ) );
    per *= 2.0; a *= 0.5; seed += 17.0;
  }
  return s;
}
// Worley: x is the nearest distance, y the distance to the nearest border.
vec2 worley( vec2 uv, vec2 per, float seed ) {
  vec2 p = uv * per, i = floor( p ), f = fract( p );
  float d1 = 8.0, d2 = 8.0;
  for ( int y = -1; y <= 1; y ++ ) for ( int x = -1; x <= 1; x ++ ) {
    vec2 o = vec2( x, y );
    float d = length( o + hash22( mod( i + o, per ) + seed ) - f );
    if ( d < d1 ) { d2 = d1; d1 = d; } else if ( d < d2 ) d2 = d;
  }
  return vec2( d1, d2 - d1 );
}
`;

/** Fragment that outputs a normal map in RG, shade in B and height in A from `vec2 surface(uv)` (height, shade). */
const bumpShader = (surface, strength) => /* glsl */ `
${NOISE}
${surface}
void main() {
  vec2 c = surface( vUv );
  float hx = surface( vUv + vec2( uTexel, 0.0 ) ).x - surface( vUv - vec2( uTexel, 0.0 ) ).x;
  float hy = surface( vUv + vec2( 0.0, uTexel ) ).x - surface( vUv - vec2( 0.0, uTexel ) ).x;
  vec2 n = - vec2( hx, hy ) * ${strength.toFixed(3)} / ( 2.0 * uTexel );
  n /= sqrt( 1.0 + dot( n, n ) );
  gl_FragColor = vec4( n * 0.5 + 0.5, c.y, c.x );
}`;

// Cliff face: v is height. Broken layers, vertical fractures, chips.
const ROCK = /* glsl */ `
vec2 surface( vec2 uv ) {
  vec2 w = vec2( fbm( uv, vec2( 4.0 ), 3.0, 3 ), fbm( uv, vec2( 4.0 ), 41.0, 3 ) );
  vec2 q = uv + w * 0.055;
  float layers = ridge( q, vec2( 2.0, 9.0 ), 7.0, 4 );
  float blocks = worley( q + w * 0.03, vec2( 7.0, 5.0 ), 11.0 ).y;
  float chips = worley( q, vec2( 19.0, 15.0 ), 23.0 ).y;
  float grain = fbm( uv, vec2( 24.0 ), 5.0, 4 );
  float crack = 1.0 - smoothstep( 0.0, 0.10, blocks );
  float h = layers * 0.62 + smoothstep( 0.0, 0.35, blocks ) * 0.16 + smoothstep( 0.0, 0.3, chips ) * 0.07 + grain * 0.10 - 0.12;
  float shade = 0.5 + ( layers - 0.66 ) * 1.0 + grain * 0.35 + w.x * 0.45 - crack * 0.22;
  return vec2( clamp( h, 0.0, 1.0 ), clamp( shade, 0.0, 1.0 ) );
}`;

// Turf, sand and snow: soft clumps with small grain.
const GROUND = /* glsl */ `
vec2 surface( vec2 uv ) {
  float big = fbm( uv, vec2( 5.0 ), 2.0, 4 );
  float tuft = worley( uv + big * 0.03, vec2( 22.0 ), 9.0 ).x;
  float fine = fbm( uv, vec2( 48.0 ), 13.0, 3 );
  float h = 0.45 + big * 0.35 + ( 0.5 - tuft ) * 0.22 + fine * 0.14;
  float shade = 0.5 + big * 0.5 + ( 0.45 - tuft ) * 0.45 + fine * 0.5;
  return vec2( clamp( h, 0.0, 1.0 ), clamp( shade, 0.0, 1.0 ) );
}`;

// Water: rounded troughs and pinched crests; B holds the foam's cell pattern.
const WATER = /* glsl */ `
vec2 surface( vec2 uv ) {
  vec2 w = vec2( fbm( uv, vec2( 3.0 ), 3.0, 3 ), fbm( uv, vec2( 3.0 ), 33.0, 3 ) ) * 0.09;
  float h = 0.0;
  h += 0.55 * ( 1.0 - abs( gnoise( ( uv + w ) * vec2( 5.0, 7.0 ), vec2( 5.0, 7.0 ), 1.0 ) ) );
  h += 0.27 * ( 1.0 - abs( gnoise( ( uv - w.yx ) * vec2( 11.0, 13.0 ), vec2( 11.0, 13.0 ), 19.0 ) ) );
  h += 0.12 * ( 1.0 - abs( gnoise( ( uv + w ) * vec2( 23.0, 27.0 ), vec2( 23.0, 27.0 ), 29.0 ) ) );
  h += 0.06 * gnoise( uv * 53.0, vec2( 53.0 ), 39.0 );
  float cells = worley( uv + w * 0.7, vec2( 9.0 ), 5.0 ).y;
  float small = worley( uv - w * 0.5, vec2( 21.0 ), 15.0 ).y;
  float foam = max( 1.0 - smoothstep( 0.0, 0.22, cells ), 0.7 * ( 1.0 - smoothstep( 0.0, 0.25, small ) ) );
  foam *= 0.65 + 0.7 * fbm( uv, vec2( 13.0 ), 25.0, 3 );
  return vec2( clamp( h, 0.0, 1.0 ), clamp( foam, 0.0, 1.0 ) );
}`;

// Four independent soft noises for large-scale variation, clouds and mist.
const NOISE4 = /* glsl */ `
${NOISE}
void main() {
  gl_FragColor = 0.5 + 0.62 * vec4(
    fbm( vUv, vec2( 4.0 ), 1.0, 6 ),
    fbm( vUv, vec2( 5.0 ), 71.0, 6 ),
    2.0 * ( ridge( vUv, vec2( 6.0 ), 31.0, 5 ) - 0.76 ),
    fbm( vUv, vec2( 12.0 ), 51.0, 5 ) );
}`;

/** Bake every texture. `size` is the side of the rock, ground and water maps. */
export function bakeTextures(renderer, size) {
  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new Mesh(new PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const target = renderer.getRenderTarget();
  const targets = [];
  const anisotropy = Math.min(size >= 1024 ? 8 : 2, renderer.capabilities.getMaxAnisotropy());

  const bake = (fragmentShader, side) => {
    const rt = new WebGLRenderTarget(side, side, {
      wrapS: RepeatWrapping, wrapT: RepeatWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter,
      generateMipmaps: true, depthBuffer: false, anisotropy,
    });
    quad.material = new ShaderMaterial({
      uniforms: { uTexel: { value: 1 / side } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
      fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
    });
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);
    quad.material.dispose();
    targets.push(rt);
    return rt.texture;
  };

  const textures = {
    rock: bake(bumpShader(ROCK, 0.075), size),
    ground: bake(bumpShader(GROUND, 0.045), size),
    water: bake(bumpShader(WATER, 0.06), size),
    noise: bake(NOISE4, 512),
    dispose() {
      for (const rt of targets) rt.dispose();
    },
  };
  renderer.setRenderTarget(target);
  quad.geometry.dispose();
  return textures;
}
