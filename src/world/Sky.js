// The sky dome: gradient, sun or moon, clouds, stars, aurora and two ranges of far
// mountains. Drawn after the land so only the visible part costs anything.
import { IcosahedronGeometry, Mesh, ShaderMaterial, BackSide } from 'three';
import { ATMO_GLSL, atmoUniform } from './atmosphere.js';

const VERTEX = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position, 1.0 );
  gl_Position = p.xyww; // exactly on the far plane
}`;

const FRAGMENT = /* glsl */ `
#include <common>
${ATMO_GLSL}
varying vec3 vDir;
uniform sampler2D uNoise;

float hash31( vec3 p ) {
  p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yzx + 33.33 );
  return fract( ( p.x + p.y ) * p.z );
}

float cloudField( vec2 uv ) {
  vec4 a = textureLod( uNoise, uv, 0.0 );
  vec4 b = textureLod( uNoise, uv * 2.7 + vec2( A_TIME * 0.0009, 0.3 ), 0.0 );
  vec4 c = textureLod( uNoise, uv * 7.3 + 0.6, 0.0 );
  return a.r * 0.62 + b.g * 0.27 + c.a * 0.13;
}

vec3 stars( vec3 d ) {
  vec3 q = d * 210.0;
  vec3 cell = floor( q );
  float h = hash31( cell );
  float on = step( 0.982, h );
  vec3 at = cell + 0.5;
  float dist = length( q - at );
  float size = 0.3 + 0.3 * fract( h * 917.0 );
  float tw = 0.7 + 0.3 * sin( A_TIME * ( 1.0 + 3.0 * fract( h * 313.0 ) ) + h * 600.0 );
  vec3 tint = mix( vec3( 1.0, 0.82, 0.65 ), vec3( 0.68, 0.82, 1.0 ), fract( h * 5711.0 ) );
  return tint * on * smoothstep( size, 0.0, dist ) * tw * ( 0.7 + 3.0 * pow( fract( h * 1231.0 ), 6.0 ) );
}

vec3 aurora( vec3 d ) {
  vec3 sum = vec3( 0.0 );
  float jitter = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  for ( int i = 0; i < STEPS; i ++ ) {
    float f = ( float( i ) + 0.25 + jitter * 0.5 ) / float( STEPS );
    // March up through a sheet of curtains.
    vec2 p = mat2( 0.88, -0.47, 0.47, 0.88 ) * ( d.xz / ( d.y + 0.12 ) ) * ( 0.55 + f * 0.42 );
    vec2 bend = textureLod( uNoise, p * 0.045 + vec2( A_TIME * 0.0016, 0.0 ), 0.0 ).rg - 0.5;
    float line = textureLod( uNoise, p * vec2( 0.05, 0.23 ) + bend * 0.5 + vec2( A_TIME * 0.0022, 0.1 ), 0.0 ).r;
    float curtain = smoothstep( 0.05, 0.0, abs( line - 0.5 ) );
    float rays = 0.45 + 0.9 * textureLod( uNoise, p * vec2( 0.7, 0.04 ) + bend, 0.0 ).a;
    vec3 hue = mix( A_AURORA, vec3( 0.55, 0.22, 0.95 ), smoothstep( 0.25, 1.0, f ) );
    sum += hue * curtain * rays * ( 1.0 - f ) * ( 1.0 - f * 0.3 );
  }
  return sum / float( STEPS ) * 3.8 * smoothstep( 0.07, 0.3, d.y );
}

// Ridge line of a far range at this azimuth, as a height above the horizon.
float range( float az, float row, float lo, float hi ) {
  float a = textureLod( uNoise, vec2( az * 1.0, row ), 0.0 ).b;
  float b = textureLod( uNoise, vec2( az * 5.0, row + 0.4 ), 0.0 ).b;
  float c = textureLod( uNoise, vec2( az * 19.0, row + 0.7 ), 0.0 ).b;
  return lo + ( hi - lo ) * clamp( ( a - 0.3 ) * 1.3, 0.0, 1.0 ) + ( b - 0.5 ) * 0.07 + ( c - 0.5 ) * 0.02;
}

void main() {
  vec3 d = normalize( vDir );
  vec3 sun = A_SUNDIR;
  vec3 col = atmoSky( d );
  float up = max( d.y, 0.0 );
  float s = dot( d, sun );

  if ( A_STARS > 0.01 ) col += stars( d ) * A_STARS * smoothstep( 0.02, 0.35, up );
  if ( A_AURORAPOW > 0.01 && d.y > 0.07 ) col += aurora( d ) * A_AURORAPOW;

  // Sun disc with a soft bloom, or a moon with a face.
  float size = 0.00042 * A_SUNSIZE * mix( 1.0, 2.2, A_MOON );
  float disc = smoothstep( 1.0 - size, 1.0 - size * 0.8, s );
  vec3 sunC = A_SUNCOL * 14.0;
  if ( A_MOON > 0.01 ) {
    float seas = textureLod( uNoise, d.xy * 5.5 + d.z, 0.0 ).r;
    sunC = mix( sunC, vec3( 0.9, 0.95, 1.05 ) * ( 0.8 + 1.1 * smoothstep( 0.35, 0.6, seas ) ) * 1.7, A_MOON );
  }
  float halo = pow( max( s, 0.0 ), 900.0 ) * 1.4 + pow( max( s, 0.0 ), 90.0 ) * 0.28;

  // Clouds on a flat layer overhead, squeezed towards the horizon.
  float cover = A_CLOUDCOVER;
  float mask = 0.0;
  if ( d.y > 0.015 ) {
    vec2 uv = d.xz / ( d.y + 0.16 ) * 0.085 + vec2( A_TIME * 0.0006, A_TIME * 0.0002 );
    float f = cloudField( uv );
    float th = 0.76 - cover * 0.44;
    mask = smoothstep( th, th + 0.17, f );
    // Sample towards the sun: thin on that side means lit.
    vec2 toSun = sun.xz / ( abs( sun.y ) + 0.4 );
    float g = cloudField( uv + toSun * 0.016 );
    float lit = clamp( 0.62 + ( f - g ) * 5.0 - ( f - th ) * 1.0, 0.0, 1.0 );
    vec3 cc = mix( A_CLOUDDARK, A_CLOUDLIT, lit );
    cc += A_GLOW * pow( max( s, 0.0 ), 6.0 ) * ( 1.0 - mask * 0.55 ) * 0.8; // silver lining
    float show = mask * smoothstep( 0.03, 0.24, d.y ) * 0.92;
    col = mix( col, cc, show );
  }
  col += ( sunC * disc + A_GLOW * halo ) * ( 1.0 - mask * 0.85 );

  // Far mountains, each range fainter than the one before it.
  if ( d.y < 0.42 ) {
    float az = atan( d.x, - d.z ) / 6.2831853;
    float aa = fwidth( d.y ) * 1.2 + 0.0005;
    for ( int i = 0; i < 2; i ++ ) {
      float fi = float( i );
      float h = range( az + fi * 0.37, 0.11 + fi * 0.43, 0.10 - fi * 0.035, 0.31 - fi * 0.09 );
      float inside = smoothstep( aa, - aa, d.y - h );
      if ( inside > 0.0 ) {
        // Relief: compare with the ridge a little to the side, lit from the sun's side.
        float h2 = range( az + fi * 0.37 + ( sun.x > 0.0 ? 0.006 : -0.006 ), 0.11 + fi * 0.43, 0.10 - fi * 0.035, 0.31 - fi * 0.09 );
        float texture_ = textureLod( uNoise, vec2( az * 9.0 + d.y * 1.5, d.y * 3.0 + fi * 0.4 ), 0.0 ).b;
        float lit = clamp( 0.45 + ( h - h2 ) * 9.0 + ( texture_ - 0.5 ) * 1.5, 0.0, 1.0 );
        vec3 rockC = A_PEAKS * ( 0.62 + 0.5 * lit );
        float snow = A_SNOWPEAKS * smoothstep( 0.06, 0.13, d.y + ( texture_ - 0.5 ) * 0.10 - fi * 0.02 );
        rockC = mix( rockC, A_CLOUDLIT * ( 0.55 + 0.5 * lit ), snow * 0.75 );
        vec3 air = atmoSky( vec3( d.x, max( d.y, 0.0 ), d.z ) );
        float haze = mix( 0.42, 0.24, fi ) + 0.55 * exp( - up * 16.0 );
        col = mix( col, mix( rockC, air, clamp( haze + 0.12, 0.0, 1.0 ) ), inside );
      }
    }
  }

  // A touch of noise hides banding in the smooth gradients.
  col += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) * 0.006 * ( 0.2 + col );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Sky {
  constructor(noise, quality) {
    this.mesh = new Mesh(
      new IcosahedronGeometry(1, 3),
      new ShaderMaterial({
        name: 'Sky', side: BackSide, depthWrite: false,
        defines: { STEPS: quality === 'low' ? 8 : 18 }, // aurora samples
        uniforms: { uAtmo: atmoUniform, uNoise: { value: noise } },
        vertexShader: VERTEX, fragmentShader: FRAGMENT,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1000; // last of the opaque objects
    this.mesh.matrixAutoUpdate = false;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
