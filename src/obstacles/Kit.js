// The workbench where blueprints become meshes: one Mesher per material, and a store
// of shared models (cabins, wagons, rotors) that are built once.
import { Group, Mesh } from 'three';
import { Mesher } from './Mesher.js';

/** Metres covered by one repeat of each material's texture. */
const TILE = { stone: 8, concrete: 8, steel: 4, paint: 6, rock: 1, leaf: 1, glow: 1, foam: 1, falls: 1 };
const FLAT = new Set(['glow', 'foam', 'falls']); // no shadows

export class Kit {
  constructor(materials, quality) {
    this.materials = materials;
    this.quality = quality;
    this.mesh = {};
    for (const k of Object.keys(TILE)) this.mesh[k] = new Mesher(TILE[k]);
    this.models = new Map();
    this.partPaint = new Mesher(6);
    this.partGlow = new Mesher(1);
    this.group = null;
    this.rng = null;
  }

  /** Runs a blueprint. Every `yield` is a good place to stop until the next frame. */
  *construct(blueprint, group, rng, palette) {
    this.group = group;
    this.rng = rng;
    for (const k of Object.keys(this.mesh)) this.mesh[k].reset();
    yield* blueprint.build(this, palette);
    for (const k of Object.keys(this.mesh)) {
      if (this.mesh[k].empty) continue;
      const mesh = new Mesh(this.mesh[k].finish(), k === 'rock' ? this.materials.rockFor(palette) : this.materials[k]);
      mesh.castShadow = !FLAT.has(k);
      mesh.receiveShadow = !FLAT.has(k);
      mesh.userData.own = true; // its geometry dies with the structure
      if (k === 'foam' || k === 'falls') mesh.renderOrder = 2;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      yield;
    }
  }

  /** A movable copy of a shared model. `make(paint, glow)` is called the first time. */
  part(key, make) {
    let model = this.models.get(key);
    if (!model) {
      make(this.partPaint, this.partGlow);
      model = {
        paint: this.partPaint.empty ? null : this.partPaint.finish(),
        glow: this.partGlow.empty ? null : this.partGlow.finish(),
      };
      this.models.set(key, model);
    }
    const g = new Group();
    if (model.paint) {
      const m = new Mesh(model.paint, this.materials.moving);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    if (model.glow) g.add(new Mesh(model.glow, this.materials.glow));
    return g;
  }

  dispose() {
    for (const m of this.models.values()) {
      m.paint?.dispose();
      m.glow?.dispose();
    }
    this.models.clear();
  }
}
