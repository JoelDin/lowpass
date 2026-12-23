// The air: one sky function shared by the dome, the water's reflection and the fog,
// so anything fully fogged melts into the sky behind it with no seam.
//
// Importing this module replaces Three's fog shader chunks. Every material with
// `fog: true` (jets, bridges, rocks, not only the world's) then gets the same
// aerial perspective, low mist and sun glow. The numbers travel in one shared
// Float32Array, which Three passes by reference to every material it creates.
import { FogExp2, ShaderChunk, ShaderLib, UniformsLib } from 'three';

const SLOTS = 13;
/** The live values. See the GLSL defines below for the layout. */
const data = new Float32Array(SLOTS * 4);
export const atmoUniform = { value: data };

export const ATMO_GLSL = /* glsl */ `
#ifndef ATMO
#define ATMO
uniform vec4 uAtmo[${SLOTS}];
#define A_HORIZON uAtmo[0].rgb
#define A_DENSITY uAtmo[0].w
#define A_MID uAtmo[1].rgb
#define A_MIDH uAtmo[1].w
#define A_ZENITH uAtmo[2].rgb
#define A_GLOWPOW uAtmo[2].w
#define A_GLOW uAtmo[3].rgb
#define A_GLOWWIDE uAtmo[3].w
#define A_SUNDIR uAtmo[4].xyz
#define A_VIEW uAtmo[4].w
#define A_SUNCOL uAtmo[5].rgb
#define A_MIST uAtmo[5].w
#define A_AMBSKY uAtmo[6].rgb
#define A_MISTFALL uAtmo[6].w
#define A_AMBGROUND uAtmo[7].rgb
#define A_AURORAPOW uAtmo[7].w
#define A_AURORA uAtmo[8].rgb
#define A_STARS uAtmo[8].w
#define A_CLOUDLIT uAtmo[9].rgb
#define A_CLOUDCOVER uAtmo[9].w
#define A_CLOUDDARK uAtmo[10].rgb
#define A_SUNSIZE uAtmo[10].w
#define A_PEAKS uAtmo[11].rgb
#define A_SNOWPEAKS uAtmo[11].w
#define A_TIME uAtmo[12].x
#define A_MOON uAtmo[12].y

// Clear sky colour for a direction. Below the horizon it stays at the horizon colour.
vec3 atmoSky( vec3 dir ) {
  float y = max( dir.y, 0.0 );
  vec3 c = mix( A_HORIZON, A_MID, smoothstep( 0.0, A_MIDH, y ) );
  c = mix( c, A_ZENITH, smoothstep( A_MIDH * 0.5, 0.95, y ) );
  float s = max( dot( dir, A_SUNDIR ), 0.0 );
  c += A_GLOW * ( pow( s, A_GLOWPOW ) * 0.6 + s * s * A_GLOWWIDE ) * exp( - y * 2.2 );
  return c;
}

// Fog amount and colour for a point at \`rel\` (world axes, relative to the camera).
vec4 atmoFog( vec3 rel ) {
  float dist = length( rel );
  vec3 dir = rel / max( dist, 0.001 );
  float a = dist * A_DENSITY;
  float optical = a * a;
  // Low mist: exponential in height, integrated along the ray.
  float k = A_MISTFALL;
  float dy = rel.y * k;
  float slab = abs( dy ) > 0.001 ? ( 1.0 - exp( - dy ) ) / dy : 1.0;
  optical += A_MIST * dist * smoothstep( 20.0, 260.0, dist ) * exp( - max( cameraPosition.y, 0.0 ) * k ) * clamp( slab, 0.0, 30.0 );
  float f = 1.0 - exp( - optical );
  f = max( f, smoothstep( A_VIEW * 0.5, A_VIEW * 0.86, dist ) );
  return vec4( atmoSky( dir ), f );
}
#endif
`;

const FOG_PARS_VERTEX = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRel;
#endif
`;
const FOG_VERTEX = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRel = mvPosition.xyz * mat3( viewMatrix ); // transpose(view) * p: back to world axes
#endif
`;
const FOG_PARS_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRel;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  ${ATMO_GLSL}
#endif
`;
// Three applies fog after tone mapping, so when drawing straight to the screen
// the fog colour goes through the same transform first.
const FOG_FRAGMENT = /* glsl */ `
#ifdef USE_FOG
  if ( A_VIEW > 0.0 ) {
    vec4 air = atmoFog( vFogRel );
    #if defined( TONE_MAPPING )
      air.rgb = toneMapping( air.rgb );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, linearToOutputTexel( vec4( air.rgb, 1.0 ) ).rgb, air.a );
  } else {
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1.0 - exp( - vFogDepth * vFogDepth * 4e-7 ) );
  }
#endif
`;

let installed = false;
/** Patch Three's fog. Runs on import; must happen before materials compile. */
function install() {
  if (installed) return;
  installed = true;
  ShaderChunk.fog_pars_vertex = FOG_PARS_VERTEX;
  ShaderChunk.fog_vertex = FOG_VERTEX;
  ShaderChunk.fog_pars_fragment = FOG_PARS_FRAGMENT;
  ShaderChunk.fog_fragment = FOG_FRAGMENT;
  UniformsLib.fog.uAtmo = atmoUniform;
  for (const lib of Object.values(ShaderLib)) if (lib.uniforms?.fogColor) lib.uniforms.uAtmo = { value: data };
}
install();

/** The Fog object the scene needs so that materials compile with fog on. */
export function createFog() {
  return new FogExp2(0xffffff, 0.0006);
}

/** How the three sun and sky lights relate to the shaders' numbers (Lambert divides by pi). */
export const SUN_SCALE = 1 / Math.PI;

/** Write a palette into the shared uniform. */
export function writeAtmosphere(p, sunDir, view, time) {
  const put = (i, c, w) => {
    data[i * 4] = c.r ?? c.x;
    data[i * 4 + 1] = c.g ?? c.y;
    data[i * 4 + 2] = c.b ?? c.z;
    data[i * 4 + 3] = w;
  };
  const scale = (i, c, s, w) => {
    data[i * 4] = c.r * s;
    data[i * 4 + 1] = c.g * s;
    data[i * 4 + 2] = c.b * s;
    data[i * 4 + 3] = w;
  };
  put(0, p.horizon, p.density);
  put(1, p.mid, p.midH);
  put(2, p.zenith, p.glowPow);
  put(3, p.glow, p.glowWide);
  put(4, sunDir, view);
  scale(5, p.sun, p.sunPower * SUN_SCALE, p.mist);
  scale(6, p.ambSky, p.ambient, p.mistFall);
  scale(7, p.ambGround, p.ambient * 0.6, p.auroraPower);
  put(8, p.aurora, p.stars);
  put(9, p.cloudLit, p.cloudCover);
  put(10, p.cloudDark, p.sunSize);
  put(11, p.peaks, p.snowPeaks);
  data[48] = time;
  data[49] = p.moon;
}

/** Atmosphere off: used when the World is disposed. */
export function clearAtmosphere() {
  data.fill(0);
}
