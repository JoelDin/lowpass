// Image-based light for shiny objects (jets, metal bridges): a tiny picture of the
// current sky, filtered by Three into scene.environment. Refreshed when the mood has
// drifted enough, a handful of times per biome change.
import { BackSide, IcosahedronGeometry, Mesh, PMREMGenerator, Scene, ShaderMaterial } from 'three';
import { ATMO_GLSL, atmoUniform } from './atmosphere.js';

const SIZE = 64;

export class Environment {
  constructor(renderer, scene) {
    this.target = null;
    this.scene = scene;
    this.generator = new PMREMGenerator(renderer);
    this.source = new Scene();
    this.source.add(new Mesh(
      new IcosahedronGeometry(10, 2),
      new ShaderMaterial({
        side: BackSide, depthWrite: false, toneMapped: false, uniforms: { uAtmo: atmoUniform },
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
        fragmentShader: /* glsl */ `
          #include <common>
          ${ATMO_GLSL}
          varying vec3 vDir;
          void main() {
            vec3 d = normalize( vDir );
            vec3 sky = atmoSky( d );
            sky += A_SUNCOL * 5.0 * pow( max( dot( d, A_SUNDIR ), 0.0 ), 220.0 );
            // Canyon walls to the sides, water below.
            float wall = smoothstep( 0.62, 0.3, d.y ) * smoothstep( 0.3, 0.75, abs( d.x ) );
            sky = mix( sky, A_AMBGROUND * 0.55 + A_SUNCOL * 0.05, wall * 0.75 );
            vec3 below = A_AMBSKY * 0.28 + A_AMBGROUND * 0.12;
            gl_FragColor = vec4( mix( sky, below, smoothstep( 0.02, -0.25, d.y ) ), 1.0 );
          }`,
      }),
    ));
    this.key = '';
  }

  /** Cheap to call every frame: it only redraws when the blend has moved on a step. */
  update(mix) {
    const key = `${mix.a}${mix.b}${Math.round(mix.t * 4)}`;
    if (key === this.key) return;
    this.key = key;
    const next = this.generator.fromScene(this.source, 0, 0.1, 100, { size: SIZE });
    this.scene.environment = next.texture;
    this.target?.dispose();
    this.target = next;
  }

  dispose() {
    if (this.scene.environment === this.target?.texture) this.scene.environment = null;
    this.target?.dispose();
    this.generator.dispose();
    const [mesh] = this.source.children;
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
}
