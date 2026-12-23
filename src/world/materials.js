// Shaders for the land, the water and everything that grows on it. They share one
// light model and the atmosphere, and read two palettes at once: the biome before and
// after the nearest border. The change therefore sits at a place in the world that you
// can see coming, not at a moment in time.
import { Color, DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector4 } from 'three';
import { ATMO_GLSL, atmoUniform } from './atmosphere.js';
import { BIOME_BLEND } from './biomeOrder.js';
import { PATTERN_WRAP } from './terrain.js';

const LAND = [ // colour, number packed in w
  ['rock', 'strata'], ['rockDark', 'strataScale'], ['rockLight', 'lava'], ['ground', 'coverLo'],
  ['ground2', 'coverHi'], ['shore', 'moss'], ['snow', 'snowLine'], ['emissive', 'gloss'],
];
const WATER = [['waterDeep', 'wave'], ['waterShallow', 'clarity'], ['foam', 'waterGlow'], ['rock', 'moss'], ['ground', 'snowLine'], ['shore', 'lava'], ['emissive', 'ambient']];

/** Uniforms shared by reference between all the world's materials. */
export function createShared(textures) {
  const pack = (n) => Array.from({ length: n }, () => new Vector4());
  return {
    uAtmo: atmoUniform,
    uRock: { value: textures.rock },
    uGround: { value: textures.ground },
    uWaterTex: { value: textures.water },
    uNoise: { value: textures.noise },
    uBorder: { value: 1e6 }, // distance from the camera to the biome border, along the canyon
    uLandA: { value: pack(LAND.length) },
    uLandB: { value: pack(LAND.length) },
    uWatA: { value: pack(WATER.length) },
    uWatB: { value: pack(WATER.length) },
    uFlow: { value: Array.from({ length: 4 }, () => new Vector4()) }, // scroll offsets, wrapped on the CPU
    uShadowRange: { value: 200 },
    uPropFar: { value: 1200 },
    uFallFlow: { value: new Vector2() }, // scroll of the waterfalls
  };
}

/** Copy the palettes on both sides of a border into the shared uniforms. */
export function writePalettes(shared, a, b) {
  const put = (list, uniform, p) => {
    for (let i = 0; i < list.length; i++) {
      const c = p[list[i][0]];
      uniform.value[i].set(c.r, c.g, c.b, p[list[i][1]]);
    }
  };
  put(LAND, shared.uLandA, a);
  put(LAND, shared.uLandB, b);
  put(WATER, shared.uWatA, a);
  put(WATER, shared.uWatB, b);
}

const VERTEX_COMMON = /* glsl */ `
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vFogRel;
varying float vBiome;
uniform float uBorder;
const float WRAP = ${PATTERN_WRAP.toFixed(1)};
// Pattern position: true x and y, z wrapped so it never loses precision.
vec3 patternPos( vec4 local ) {
  return vec3( local.xy, local.z + mod( modelMatrix[3].z, WRAP ) );
}
void finishVertex( vec4 local, vec3 normal ) {
  vec4 worldPosition = modelMatrix * local;
  vec4 mvPosition = modelViewMatrix * local;
  vec3 transformedNormal = normalMatrix * normal;
  gl_Position = projectionMatrix * mvPosition;
  vFogRel = mvPosition.xyz * mat3( viewMatrix );
  vBiome = ( - vFogRel.z - uBorder ) / ${BIOME_BLEND.toFixed(1)} + 0.5;
  #include <shadowmap_vertex>
}
`;

const FRAGMENT_COMMON = /* glsl */ `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${ATMO_GLSL}
varying vec3 vFogRel;
varying float vBiome;
uniform float uShadowRange;
uniform sampler2D uNoise;
const float WRAP = ${PATTERN_WRAP.toFixed(1)};

// Share of sky that a canyon point sees, from the wall slopes on both sides.
float skyOpen( vec2 hor ) {
  vec2 s = hor / sqrt( 1.0 + hor * hor );
  return 1.0 - 0.5 * ( s.x + s.y );
}
// Sunlight left after the canyon walls (any distance) and the shadow map (nearby).
float sunLight( vec2 hor, float dist ) {
  vec3 sun = A_SUNDIR;
  float slope = sun.y / max( abs( sun.x ), 0.04 );
  float wall = sun.x > 0.0 ? hor.y : hor.x;
  float lit = 1.0 - smoothstep( slope * 0.8, slope * 1.25 + 0.05, wall );
  float map = 1.0;
  #ifdef USE_SHADOWMAP
    map = mix( getShadowMask(), 1.0, smoothstep( uShadowRange * 0.8, uShadowRange, dist ) );
  #endif
  return min( lit, map );
}
vec3 ambient( vec3 n, float open ) {
  return mix( A_AMBGROUND, A_AMBSKY, n.y * 0.5 + 0.5 ) * mix( 0.42, 1.0, open )
    + A_SUNCOL * A_AMBGROUND * 0.10 * ( 1.0 - n.y * 0.5 );
}
// Chunks arriving at the edge of the view fade in over the sky (peaks, clouds, stars).
float arrival( float dist ) {
  #ifdef FADE
    return 1.0 - smoothstep( A_VIEW * 0.84, A_VIEW * 0.985, dist );
  #else
    return 1.0;
  #endif
}
void output_( vec3 color ) {
  vec4 air = atmoFog( vFogRel );
  gl_FragColor = vec4( mix( color, air.rgb, air.a ), arrival( length( vFogRel ) ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

// ---------------------------------------------------------------- terrain

const TERRAIN_VERTEX = /* glsl */ `
${VERTEX_COMMON}
attribute vec4 aInfo;
varying vec3 vPos;
varying vec3 vNor;
varying vec4 vInfo;
void main() {
  vPos = patternPos( vec4( position, 1.0 ) );
  vNor = normal;
  vInfo = aInfo;
  finishVertex( vec4( position, 1.0 ), normal );
}`;

const TERRAIN_FRAGMENT = /* glsl */ `
${FRAGMENT_COMMON}
uniform sampler2D uRock;
uniform sampler2D uGround;
uniform vec4 uLandA[ 8 ];
uniform vec4 uLandB[ 8 ];
varying vec3 vPos;
varying vec3 vNor;
varying vec4 vInfo;

vec2 bump( vec4 t ) { return t.xy * 2.0 - 1.0; }

void main() {
  float dist = length( vFogRel );

  // Repeats in metres are WRAP / whole number.
  vec4 broad = texture2D( uNoise, vPos.xz * ( 3.0 / WRAP ) );
  vec4 patchy = texture2D( uNoise, vPos.xz * ( 17.0 / WRAP ) + 0.37 );

  float k = smoothstep( 0.0, 1.0, vBiome + ( patchy.g - 0.5 ) * 0.9 );
  #define LAND( i ) mix( uLandA[ i ], uLandB[ i ], k )
  vec4 rock = LAND( 0 ), rockDark = LAND( 1 ), rockLight = LAND( 2 ), ground = LAND( 3 );
  vec4 ground2 = LAND( 4 ), shore = LAND( 5 ), snow = LAND( 6 ), extra = LAND( 7 );

  vec3 n0 = normalize( vNor );
  vec3 w = abs( n0 );
  w = pow( w, vec3( 5.0 ) );
  w /= w.x + w.y + w.z;

  // Triplanar rock at two scales. v is always the vertical on the sides.
  float warp = ( patchy.r - 0.5 ) * 5.0;
  vec2 sx = vec2( vPos.z, vPos.y + warp ), sz = vec2( vPos.x, vPos.y + warp ), sy = vPos.xz;
  const float S1 = 24.0 / WRAP;
  vec4 rx = texture2D( uRock, sx * S1 ), rz = texture2D( uRock, sz * S1 + 0.31 ), ry = vec4( 0.5 );
  #ifdef DETAIL
    ry = texture2D( uRock, sy * S1 );
  #endif
  vec4 r1 = rx * w.x + rz * w.z + ry * w.y;
  vec3 b1 = vec3( bump( rz ).x * w.z + bump( ry ).x * w.y, bump( rx ).y * w.x + bump( rz ).y * w.z, bump( rx ).x * w.x + bump( ry ).y * w.y );
  float nearF = 1.0 - smoothstep( 60.0, 420.0, dist );
  vec4 r2 = vec4( 0.5 );
  vec3 b2 = vec3( 0.0 );
  #ifdef DETAIL
    const float S2 = 109.0 / WRAP;
    vec4 qx = texture2D( uRock, sx * S2 + 0.5 ), qz = texture2D( uRock, sz * S2 + 0.17 );
    r2 = mix( qx, qz, w.z / ( w.x + w.z + 1e-4 ) );
    b2 = vec3( bump( qz ).x * w.z, bump( qx ).y * w.x + bump( qz ).y * w.z, bump( qx ).x * w.x );
  #endif
  vec4 g1 = texture2D( uGround, sy * ( 61.0 / WRAP ) );
  #ifdef DETAIL
    vec4 g2 = texture2D( uGround, sy * ( 13.0 / WRAP ) + 0.21 );
  #else
    vec4 g2 = g1;
  #endif

  // --- what covers this spot
  float relief = r1.a + ( r2.a - 0.5 ) * 0.4 * nearF;
  float up = n0.y + ( relief - 0.5 ) * 0.34 + ( patchy.b - 0.5 ) * 0.22;
  float cover = smoothstep( ground.w, ground2.w, up );
  float t = vInfo.w;
  float height = vPos.y;
  float beach = 1.0 - smoothstep( 2.5, 9.0, t + ( patchy.r - 0.5 ) * 9.0 );
  beach = max( beach, 1.0 - smoothstep( 0.9, 1.7, height + ( g1.b - 0.5 ) * 0.8 ) );
  // Greenery hanging on the walls: where the rock steps back and in big patches.
  float moss = shore.w * smoothstep( 0.46, 0.62, patchy.g * 0.55 + broad.r * 0.45 + ( relief - 0.5 ) * 0.55 + n0.y * 0.26 - 0.06 );
  float snowy = smoothstep( snow.w - 22.0, snow.w + 26.0, height + ( broad.g - 0.5 ) * 130.0 + ( patchy.r - 0.5 ) * 40.0 )
    * smoothstep( 0.34, 0.6, up + 0.02 );

  // --- colour
  float layerY = ( vPos.y + warp * 0.9 + ( broad.b - 0.5 ) * 26.0 ) * rockDark.w;
  vec4 band = texture2D( uNoise, vec2( layerY / 88.0, 0.13 + vPos.z * ( 1.0 / WRAP ) ) );
  float fine = texture2D( uNoise, vec2( layerY / 19.0, 0.71 + vPos.z * ( 2.0 / WRAP ) ) ).r;
  float layers = ( smoothstep( 0.4, 0.6, band.r ) - 0.5 ) * 1.0 + ( band.g - 0.5 ) * 1.2 + ( smoothstep( 0.42, 0.58, fine ) - 0.5 ) * 0.55;
  float shade = ( r1.b - 0.5 ) * 1.9 + ( r2.b - 0.5 ) * 1.1 * nearF;
  float tone = layers * rock.w * ( 1.0 - w.y * 0.7 ) + shade * 0.75 + ( broad.a - 0.5 ) * 0.6 - vInfo.z * 0.7;
  vec3 albedo = tone < 0.0 ? mix( rock.rgb, rockDark.rgb, min( 1.0, - tone * 1.15 ) ) : mix( rock.rgb, rockLight.rgb, min( 1.0, tone * 1.15 ) );

  vec3 turf = mix( ground.rgb, ground2.rgb, smoothstep( 0.32, 0.68, broad.r * 0.5 + patchy.g * 0.5 + ( g2.b - 0.5 ) * 0.5 ) );
  turf *= 0.62 + 0.76 * mix( g2.b, g1.b, 0.35 + 0.3 * nearF );
  vec3 hang = mix( ground.rgb * 0.62, turf, 0.45 ) * ( 0.55 + 0.9 * r1.b );
  albedo = mix( albedo, hang, moss * ( 1.0 - cover ) );
  albedo = mix( albedo, turf, cover );
  albedo = mix( albedo, shore.rgb * ( 0.62 + 0.76 * g1.b ), beach * smoothstep( 0.5, 0.75, up ) );
  albedo = mix( albedo, snow.rgb * ( 0.86 + 0.22 * g2.b ), snowy );

  // Wet band along the water.
  float wet = 1.0 - smoothstep( 0.25, 2.4, height + ( patchy.g - 0.5 ) * 2.4 );
  albedo *= mix( 1.0, 0.48, wet );

  // --- light
  float soft = max( max( cover, snowy ), beach );
  vec3 bumps = ( b1 * 1.0 + b2 * 0.8 * nearF ) * ( 1.0 - 0.85 * soft );
  vec2 gb = bump( g1 ) * 0.5 * nearF + bump( g2 ) * 0.6;
  bumps += vec3( gb.x, 0.0, gb.y ) * soft * w.y;
  vec3 n = normalize( n0 + bumps );

  vec2 hor = vInfo.xy;
  float open = skyOpen( hor );
  float ao = clamp( 1.0 - vInfo.z * 0.75, 0.35, 1.12 ) * mix( 1.0, 0.55 + 0.9 * relief, 0.65 * ( 1.0 - soft * 0.6 ) );
  float sun = sunLight( hor, dist );
  float wrapL = 0.22 * soft;
  float ndl = max( 0.0, ( dot( n, A_SUNDIR ) + wrapL ) / ( 1.0 + wrapL ) );
  // The big shapes must read even if the bumps are strong.
  ndl *= smoothstep( -0.12, 0.2, dot( n0, A_SUNDIR ) + wrapL );
  vec3 light = A_SUNCOL * ndl * sun + ambient( n, open ) * ao;
  vec3 color = albedo * light;

  float gloss = max( extra.w * ( 1.0 - soft * 0.7 ), wet * 0.5 );
  vec3 v = - vFogRel / dist;
  vec3 hv = normalize( v + A_SUNDIR );
  vec3 ng = normalize( n0 + bumps * 0.35 );
  float fres = pow( 1.0 - max( dot( ng, v ), 0.0 ), 5.0 );
  color += A_SUNCOL * sun * gloss * pow( max( dot( ng, hv ), 0.0 ), 28.0 ) * 0.5 * step( 0.0, dot( n0, A_SUNDIR ) + 0.1 );
  color += atmoSky( reflect( - v, ng ) ) * gloss * ( 0.06 + 0.6 * fres ) * open;

  #ifdef LAVA
    // Molten seams: thin lines of the noise fields, pulsing slowly.
    float lava = rockLight.w;
    if ( lava > 0.001 ) {
      // One horizontal coordinate that is smooth everywhere: no seam between projections.
      float along = vPos.z * ( 9.0 / WRAP ) + vPos.x * 0.0061;
      vec4 c1 = texture2D( uNoise, vec2( along, height * 0.006 ) + ( patchy.rg - 0.5 ) * 0.06 );
      vec4 c2 = texture2D( uNoise, vec2( vPos.z * ( 21.0 / WRAP ) - vPos.x * 0.013, height * 0.014 ) );
      // Divide by the noise's slope so seams keep their width instead of pooling.
      float metre = dist * 0.0014;
      float vein = 1.0 - smoothstep( 0.0, 1.0, abs( c1.r - 0.5 ) / clamp( fwidth( c1.r ) / metre * 0.55, 0.003, 0.018 ) );
      float vein2 = 1.0 - smoothstep( 0.0, 1.0, abs( c2.g - 0.52 ) / clamp( fwidth( c2.g ) / metre * 0.3, 0.002, 0.012 ) );
      float halo = exp( - abs( c1.r - 0.5 ) * 26.0 );
      float zone = smoothstep( 0.46, 0.66, broad.b * 0.6 + patchy.a * 0.4 ) * ( 1.0 - smoothstep( 60.0, 210.0, height ) * 0.7 );
      float pulse = 0.75 + 0.25 * sin( A_TIME * 1.3 + broad.r * 40.0 );
      float hot = ( vein + vein2 * 0.8 * halo ) * smoothstep( 0.28, 0.62, 1.0 - relief + 0.18 );
      color += extra.rgb * lava * zone * pulse * ( hot * 6.0 + halo * 0.28 );
      color += vec3( 1.0, 0.75, 0.25 ) * lava * zone * hot * hot * 1.6;
    }
  #endif
  output_( color );
}`;

/** With `fade` the material blends into the sky at the edge of the view. */
export function createTerrainMaterial(shared, { quality, fade }) {
  const defines = { LAVA: 1 };
  if (quality !== 'low') defines.DETAIL = 1;
  if (fade) defines.FADE = 1;
  return litMaterial(shared, { name: 'Terrain', vertexShader: TERRAIN_VERTEX, fragmentShader: TERRAIN_FRAGMENT, defines });
}

function litMaterial(shared, params) {
  // Only the few chunks at the edge of the view are blended; the sky is already behind them.
  const m = new ShaderMaterial({ lights: true, transparent: Boolean(params.defines?.FADE), ...params });
  // Light uniforms are cloned per material (Three fills them); ours stay shared.
  m.uniforms = Object.assign(UniformsUtils.clone(UniformsLib.lights), shared, params.uniforms);
  return m;
}

// ---------------------------------------------------------------- water

const WATER_VERTEX = /* glsl */ `
${VERTEX_COMMON}
attribute vec4 aInfo;
varying vec3 vPos;
varying vec4 vInfo;
void main() {
  vPos = patternPos( vec4( position, 1.0 ) );
  vInfo = aInfo;
  finishVertex( vec4( position, 1.0 ), vec3( 0.0, 1.0, 0.0 ) );
}`;

const WATER_FRAGMENT = /* glsl */ `
${FRAGMENT_COMMON}
uniform sampler2D uWaterTex;
uniform sampler2D uGround;
uniform sampler2D uRock;
uniform vec4 uWatA[ 7 ];
uniform vec4 uWatB[ 7 ];
uniform vec4 uFlow[ 4 ];
varying vec3 vPos;
varying vec4 vInfo;

// A rotated, scaled lookup that still repeats exactly every WRAP metres:
// a and b are whole numbers. Scroll offsets come wrapped from the CPU.
vec2 turn( vec2 p, float a, float b ) { return vec2( a * p.x + b * p.y, a * p.y - b * p.x ) / WRAP; }

void main() {
  float dist = length( vFogRel );
  vec3 v = - vFogRel / dist;
  vec2 p = vPos.xz;

  vec4 broad = texture2D( uNoise, p * ( 5.0 / WRAP ) + uFlow[ 3 ].xy );
  float k = smoothstep( 0.0, 1.0, vBiome + ( broad.g - 0.5 ) * 0.4 );
  #define WAT( i ) mix( uWatA[ i ], uWatB[ i ], k )
  vec4 deep = WAT( 0 ), shallow = WAT( 1 ), foamC = WAT( 2 ), rock = WAT( 3 ), green = WAT( 4 ), sand = WAT( 5 ), hot = WAT( 6 );

  // --- ripples, four scales, each drifting its own way
  vec4 w1 = texture2D( uWaterTex, turn( p, 13.0, 5.0 ) + uFlow[ 0 ].xy );
  vec4 w2 = texture2D( uWaterTex, turn( p, 37.0, -21.0 ) + uFlow[ 0 ].zw );
  vec4 w3 = texture2D( uWaterTex, turn( p, 97.0, 58.0 ) + uFlow[ 1 ].xy );
  float gust = 0.55 + 0.9 * smoothstep( 0.3, 0.7, broad.r ); // calm and ruffled patches
  float nearF = exp( - dist / 90.0 );
  vec2 slope = ( w1.xy - 0.5 ) * 0.42 + ( w2.xy - 0.5 ) * 0.5 * gust + ( w3.xy - 0.5 ) * 0.62 * gust * ( 0.25 + 0.75 * nearF );
  #ifdef DETAIL
    vec4 w4 = texture2D( uWaterTex, turn( p, 263.0, -149.0 ) + uFlow[ 1 ].zw );
    slope += ( w4.xy - 0.5 ) * 0.55 * gust * nearF;
  #endif
  slope *= deep.w * 0.62;
  // Far away the pixel covers many waves; the mean slope shrinks but the surface stays rough.
  vec2 calm = slope / ( 1.0 + dist * 0.0035 );
  vec3 n = normalize( vec3( calm.x, 1.0, calm.y ) );

  float ndv = max( dot( n, v ), 0.02 );
  float fres = 0.02 + 0.98 * pow( 1.0 - ndv, 5.0 );
  fres = min( fres, 0.86 );

  // --- under the surface
  float shoreT = vInfo.w;                     // metres from the bank, negative over the river
  float depth = max( 0.0, - shoreT * 0.42 );
  float path = depth * ( 1.0 + 0.7 * ( 1.0 - v.y ) );
  float murk = 1.0 - exp( - path * 0.24 / shallow.w );
  vec3 body = mix( shallow.rgb, deep.rgb, smoothstep( 0.0, 0.92, murk + ( broad.b - 0.5 ) * 0.16 ) );
  float bedSee = exp( - path * 0.85 );
  #ifdef DETAIL
    vec4 bed = texture2D( uGround, p * ( 41.0 / WRAP ) + slope * 0.05 );
    float caustic = pow( texture2D( uWaterTex, p * ( 71.0 / WRAP ) + slope * 0.08 + uFlow[ 2 ].xy ).a, 5.0 );
  #else
    vec4 bed = vec4( 0.5 );
    float caustic = 0.15;
  #endif
  vec3 bedC = sand.rgb * ( 0.45 + 0.6 * bed.b ) * 0.75;

  vec2 hor = vInfo.xy;
  float open = skyOpen( hor );
  float sun = sunLight( hor, dist );
  vec3 lightDown = A_SUNCOL * max( A_SUNDIR.y, 0.1 ) * sun + A_AMBSKY * mix( 0.4, 1.0, open );
  vec3 inside = body * lightDown * 0.85;
  inside = mix( inside, ( bedC * mix( vec3( 1.0 ), shallow.rgb * 1.6, 0.55 ) + caustic * sun * 0.9 * shallow.rgb ) * lightDown, bedSee * 0.8 );
  // Light shining through the crests when looking towards the sun.
  inside += shallow.rgb * A_SUNCOL * sun * pow( max( dot( - v, A_SUNDIR ), 0.0 ), 3.0 ) * max( 0.0, w1.a - 0.55 ) * 0.9;

  // --- reflection: sky, or the canyon wall if the ray stays below its rim
  vec3 r = reflect( - v, n );
  r.y = abs( r.y ) + 0.012;
  r = normalize( r );
  vec3 sky = atmoSky( r );
  sky += A_AURORA * A_AURORAPOW * 0.55 * smoothstep( 0.42, 0.75, texture2D( uNoise, vec2( r.x * 0.35 + A_TIME * 0.004, 0.3 ) ).g ) * smoothstep( 0.05, 0.4, r.y );
  float wallSlope = r.x > 0.0 ? hor.y : hor.x;
  float rimLine = wallSlope * abs( r.x );
  float hitWall = 1.0 - smoothstep( rimLine * 0.55, rimLine * 1.2 + 0.03, r.y );
  // Lit and shaded wall, streaked by a stretched lookup so the reflection has structure.
  float hang = r.y / max( abs( r.x ), 0.05 );
  vec4 streak = texture2D( uNoise, vec2( p.y * ( 7.0 / WRAP ) + r.z * 0.4, hang * 0.35 + 0.2 ) );
  float facing = max( 0.0, dot( normalize( vec3( - sign( r.x ) * 0.85, 0.5, 0.0 ) ), A_SUNDIR ) );
  vec3 wallC = mix( rock.rgb, green.rgb, clamp( rock.w * 0.8 + 0.12, 0.0, 0.75 ) * smoothstep( 0.35, 0.65, streak.g ) ) * ( 0.55 + 0.9 * streak.r );
  wallC *= A_SUNCOL * facing * 0.9 + mix( A_AMBGROUND, A_AMBSKY, 0.5 ) * 0.62;
  wallC += hot.rgb * sand.w * smoothstep( 0.5, 0.75, streak.b ) * 0.9; // lava seams mirrored
  float haze = 1.0 - exp( - A_DENSITY * 260.0 );
  wallC = mix( wallC, sky, haze );
  vec3 refl = mix( sky, wallC, hitWall );

  vec3 color = mix( inside, refl, fres );

  // --- sun glitter: broad sheen plus sharp sparks from the small waves
  vec3 hv = normalize( v + A_SUNDIR );
  vec2 sp = slope * ( 1.0 + 0.6 * smoothstep( 40.0, 400.0, dist ) );
  vec3 ns = normalize( vec3( sp.x, 1.0, sp.y ) );
  float ndh = max( dot( ns, hv ), 0.0 );
  float sheen = pow( ndh, 90.0 ) * 0.55;
  float spark = pow( ndh, 900.0 ) * 9.0;
  color += A_SUNCOL * sun * ( sheen + spark ) * ( 0.25 + fres );

  // --- foam on the banks: a broken line that breathes, and drifting flecks
  vec4 f1 = texture2D( uWaterTex, turn( p, 71.0, 23.0 ) + uFlow[ 2 ].zw + slope * 0.03 );
  vec4 f2 = texture2D( uWaterTex, turn( p, 157.0, -61.0 ) + uFlow[ 1 ].xy );
  float lap = 0.8 * sin( A_TIME * 0.9 + broad.r * 18.0 + p.y * ( 6.2831853 * 40.0 / WRAP ) );
  float edge = shoreT + lap + ( broad.a - 0.5 ) * 5.0;
  float bank = smoothstep( -7.5, 0.6, edge );
  float lace = f1.b * 0.7 + f2.b * 0.5;
  float foam = smoothstep( 1.0 - bank * 0.95, 1.25 - bank * 0.6, lace + bank * 0.35 );
  foam = max( foam, smoothstep( -1.3, 0.0, shoreT + lap * 0.4 + ( f2.a - 0.5 ) * 2.0 ) * 0.9 );
  float fleck = smoothstep( 0.62, 0.8, broad.b ) * smoothstep( 0.55, 1.0, lace ) * 0.4;
  foam = clamp( max( foam, fleck ), 0.0, 1.0 ) * ( 1.0 - smoothstep( 500.0, 1300.0, dist ) * 0.6 );
  color = mix( color, foamC.rgb * lightDown * ( 0.75 + 0.25 * f2.b ), foam * 0.88 );
  // Night water lights up where it moves.
  color += foamC.rgb * foamC.w * ( foam * 0.55 + pow( max( w2.a - 0.5, 0.0 ) * 2.0, 6.0 ) * 0.25 * nearF ) * vec3( 0.35, 0.9, 1.0 );

  output_( color );
}`;

export function createWaterMaterial(shared, { quality, fade }) {
  const defines = {};
  if (quality !== 'low') defines.DETAIL = 1;
  if (fade) defines.FADE = 1;
  return litMaterial(shared, { name: 'Water', vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT, defines });
}

/** Drift speeds: texture repeats per second for each slot of uFlow. */
const FLOW = [
  [0.012, 0.019, -0.021, 0.034],
  [0.045, 0.062, -0.07, 0.11],
  [0.03, 0.041, 0.004, 0.03],
  [0.0011, 0.0023, 0, 0],
];
/** Advance the water by dt. Offsets stay in 0..1 so they never lose precision. */
export function advanceFlow(shared, dt) {
  const v = shared.uFlow.value;
  for (let i = 0; i < 4; i++) {
    const f = FLOW[i];
    v[i].set((v[i].x + f[0] * dt) % 1, (v[i].y + f[1] * dt) % 1, (v[i].z + f[2] * dt) % 1, (v[i].w + f[3] * dt) % 1);
  }
}

// ---------------------------------------------------------------- plants and stones

const PROP_VERTEX = /* glsl */ `
${VERTEX_COMMON}
${ATMO_GLSL}
uniform float uPropFar;
uniform vec3 uTint;
attribute vec4 aColor; // rgb, w = how much it sways and lets light through
varying vec3 vCol;
varying vec3 vNor;
varying vec2 vHor;
varying float vLeaf;
varying vec3 vLocal;
void main() {
  // instanceColor holds brightness and the two horizon slopes.
  vHor = instanceColor.yz;
  vCol = aColor.rgb * uTint * instanceColor.x;
  vLeaf = aColor.w;
  mat3 m = mat3( instanceMatrix );
  vec3 at = instanceMatrix[ 3 ].xyz;
  vec3 local = m * position;
  vec3 normalW = normalize( m * normal );
  float d = length( ( modelViewMatrix * vec4( at, 1.0 ) ).xyz );
  // Grow in over the last stretch, so nothing pops.
  local *= 1.0 - smoothstep( uPropFar * 0.82, uPropFar, d );
  float phase = at.x * 0.13 + at.z * 0.17;
  local.xz += aColor.w * position.y * 0.012 * vec2( sin( A_TIME * 1.7 + phase ), cos( A_TIME * 1.3 + phase ) );
  vNor = normalW;
  vLocal = m * position + at * 0.37;
  finishVertex( vec4( at + local, 1.0 ), normalW );
}`;

const PROP_FRAGMENT = /* glsl */ `
${FRAGMENT_COMMON}
varying vec3 vCol;
varying vec3 vNor;
varying vec2 vHor;
varying float vLeaf;
varying vec3 vLocal;
uniform sampler2D uGround;
uniform sampler2D uRock;
void main() {
  float dist = length( vFogRel );
  vec3 n = normalize( vNor + vec3( 0.0, 1e-4, 0.0 ) ); // opposite normals may meet at zero
  vec3 v = - vFogRel / dist;
  vec3 col = vCol;
  // Leaves: break up the smooth blob with clumps, and nibble its outline.
  vec4 tuft = texture2D( uGround, ( vLocal.xy + vLocal.zz * vec2( 0.73, 0.41 ) ) * 0.21 );
  float closeF = 1.0 - smoothstep( 150.0, 420.0, dist );
  #ifdef LEAFY
    float rimF = abs( dot( n, v ) );
    if ( vLeaf > 0.8 && tuft.a + rimF * 1.5 < 0.5 + 0.32 * closeF ) discard;
    n = normalize( n + vec3( tuft.x - 0.5, tuft.w - 0.5, tuft.y - 0.5 ) * 1.3 * vLeaf );
    col *= mix( 1.0, 0.45 + 1.1 * tuft.b, vLeaf );
  #else
    if ( vLeaf < 0.1 ) {
      vec4 grain = texture2D( uRock, ( vLocal.xy + vLocal.zz * vec2( 0.73, 0.41 ) ) * 0.33 );
      col *= 0.35 + 1.25 * grain.b;
      n = normalize( n + vec3( grain.x - 0.5, grain.y - 0.5, grain.x - 0.5 ) * 1.1 * closeF );
    }
  #endif
  float sun = sunLight( vHor, dist );
  float raw = dot( n, A_SUNDIR );
  float wrapL = 0.35 * vLeaf;
  float ndl = max( 0.0, ( raw + wrapL ) / ( 1.0 + wrapL ) );
  vec3 color = col * ( A_SUNCOL * ndl * sun + ambient( n, skyOpen( vHor ) ) );
  // Leaves glow when the sun is behind them.
  float through = pow( max( dot( - v, A_SUNDIR ), 0.0 ), 4.0 ) * vLeaf;
  color += col * A_SUNCOL * sun * through * 0.9;
  output_( color );
}`;

/** One material per kind and biome tint. Works with InstancedMesh. */
export function createPropMaterial(shared, tint, { fade, leafy }) {
  const defines = {};
  if (leafy) defines.LEAFY = 1;
  if (fade) defines.FADE = 1;
  return litMaterial(shared, {
    name: 'Prop', vertexShader: PROP_VERTEX, fragmentShader: PROP_FRAGMENT, defines, side: DoubleSide,
    uniforms: { uTint: { value: new Color().copy(tint) } },
  });
}

// ---------------------------------------------------------------- waterfalls

const FALL_VERTEX = /* glsl */ `
${VERTEX_COMMON}
attribute vec4 aFall; // across -1..1, metres fallen, kind (0 sheet, 1 mist), size
varying vec4 vFall;
varying vec2 vHor;
attribute vec2 aHor;
void main() {
  vFall = aFall;
  vHor = aHor;
  vec4 local = vec4( position, 1.0 );
  if ( aFall.z > 0.5 ) {
    // Mist puffs face the camera.
    vec3 right = vec3( viewMatrix[ 0 ][ 0 ], viewMatrix[ 1 ][ 0 ], viewMatrix[ 2 ][ 0 ] );
    local.xyz += ( right * aFall.x + vec3( 0.0, aFall.y, 0.0 ) ) * aFall.w;
  }
  finishVertex( local, vec3( 0.0, 1.0, 0.0 ) );
}`;

const FALL_FRAGMENT = /* glsl */ `
${FRAGMENT_COMMON}
uniform sampler2D uWaterTex;
uniform float uLava;
uniform vec2 uFallFlow;
varying vec4 vFall;
varying vec2 vHor;
void main() {
  float dist = length( vFogRel );
  float sun = sunLight( vHor, dist );
  vec3 light = A_SUNCOL * 0.55 * sun + A_AMBSKY * mix( 0.6, 1.0, skyOpen( vHor ) );
  vec3 color; float a;
  if ( vFall.z > 0.5 ) {
    float d = length( vFall.xy );
    float puff = texture2D( uNoise, vFall.xy * 0.13 + vec2( vFall.w * 0.37, - uFallFlow.x ) ).r;
    a = smoothstep( 1.0, 0.0, d ) * smoothstep( 0.25, 0.75, puff ) * 0.55;
    color = mix( light * vec3( 0.95 ), vec3( 1.0, 0.28, 0.05 ) * 0.7, uLava );
  } else {
    vec2 uv = vec2( vFall.x * 0.16 + vFall.w, vFall.y * 0.011 );
    float s1 = texture2D( uNoise, vec2( uv.x * 1.6, uv.y * 0.9 - uFallFlow.x ) ).r;
    float s2 = texture2D( uNoise, vec2( uv.x * 4.0 + 0.4, uv.y * 1.6 - uFallFlow.y ) ).g;
    float streak = s1 * 0.6 + s2 * 0.6;
    float edge = 1.0 - smoothstep( 0.45, 1.0, abs( vFall.x ) + ( s1 - 0.5 ) * 0.9 );
    a = edge * smoothstep( 0.32, 0.62, streak + 0.12 ) * smoothstep( 0.0, 5.0, vFall.y );
    vec3 wet = light * mix( vec3( 0.55, 0.75, 0.85 ), vec3( 1.05 ), smoothstep( 0.42, 0.75, streak ) );
    vec3 melt = mix( vec3( 0.55, 0.03, 0.0 ), vec3( 3.2, 0.95, 0.16 ), smoothstep( 0.42, 0.72, streak ) );
    color = mix( wet, melt, uLava );
  }
  a *= 1.0 - smoothstep( A_VIEW * 0.36, A_VIEW * 0.56, dist );
  if ( a < 0.01 ) discard;
  output_( color );
  gl_FragColor.a = a;
}`;

export function createFallMaterial(shared, lava) {
  return litMaterial(shared, {
    name: 'Waterfall', vertexShader: FALL_VERTEX, fragmentShader: FALL_FRAGMENT,
    uniforms: { uLava: { value: lava ? 1 : 0 }, uFallFlow: shared.uFallFlow },
    transparent: true, depthWrite: false, side: DoubleSide,
  });
}
