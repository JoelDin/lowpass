// One structure standing in the canyon: its blueprint, its place and its state.
import { Group } from 'three';
import { closest } from './colliders.js';

/** Ids leave room for the separate parts of a structure: id + part. */
export const ID_STEP = 64;

export class Structure {
  constructor(id, type, site, blueprint, seed) {
    this.id = id;
    this.type = type;
    this.site = site;
    this.blueprint = blueprint;
    this.seed = seed;
    this.z0 = blueprint.z0;
    this.z1 = blueprint.z1;
    // Extent along the canyon, for the broad phase.
    this.dNear = site.d - blueprint.z1;
    this.dFar = site.d - blueprint.z0;
    this.colliders = blueprint.colliders;
    this.parts = blueprint.parts ?? 1;
    this.frameMin = new Float64Array(this.parts); // closest this frame, per part
    this.best = new Float64Array(this.parts).fill(Infinity); // closest ever, for clearance
    this.openings = blueprint.openings.map((o) => ({ ...o, entered: false, done: false }));
    this.lamps = blueprint.lamps;
    this.ownLamps = this.lamps.length;
    this.group = new Group();
    this.group.position.set(site.x, 0, site.z);
    this.group.rotation.y = -site.heading;
    this.group.name = `obstacle-${type}`;
    this.work = null; // generator that is still building
    this.built = false;
  }

  /** Distance from a local point to the closest surface. */
  distance(x, y, z, t = 0, limit = Infinity) {
    return closest(this.colliders, x, y, z, t, limit);
  }

  dispose() {
    this.work = null;
    this.group.removeFromParent();
    this.group.traverse((o) => {
      if (o.userData.own) o.geometry.dispose();
    });
    this.group.clear();
  }
}
