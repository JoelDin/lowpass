// Every kind of structure the spawner can choose from.
//
// A design function measures the place and answers with a blueprint, or null when the
// structure does not fit there:
//   kind, z0, z1        what it is and its extent along the river (z0 < z1)
//   colliders, parts    shapes of colliders.js, and how many separate things they form
//   openings            planes that count as flying through: { z, z0, kind, part?, inside(x, y, z) }
//   route, risky        points on the good line and on a daring one, for gates and pickups
//   lamps               lights for the glow sprites
//   *build(kit, pal)    creates the meshes, yielding so the work spreads over frames
//   animate(time)       moves parts and their colliders
import { brokenBridge, dam, roadBridge, viaduct } from './masonry.js';
import { cableway, cranes, railway, suspension } from './steelwork.js';
import { needles, rockArch, tunnel } from './nature.js';
import { balloons, ship, turbines } from './machines.js';

/** from: difficulty at which it starts to appear. tight: counts as a narrow set piece. */
export const TYPES = {
  road: { design: roadBridge, from: 0, weight: 0.8, bridge: true },
  viaduct: { design: viaduct, from: 0, weight: 1, bridge: true },
  suspension: { design: suspension, from: 0, weight: 1.2, bridge: true },
  arch: { design: rockArch, from: 0, weight: 1.3, bridge: true },
  balloons: { design: balloons, from: 0.03, weight: 1.1 },
  railway: { design: railway, from: 0.05, weight: 1.1, bridge: true },
  turbines: { design: turbines, from: 0.07, weight: 1.3 },
  needles: { design: needles, from: 0.1, weight: 1.6 },
  ship: { design: ship, from: 0.1, weight: 1.2 },
  broken: { design: brokenBridge, from: 0.14, weight: 1, bridge: true },
  cranes: { design: cranes, from: 0.14, weight: 1.2 },
  cableway: { design: cableway, from: 0.16, weight: 1.1 },
  dam: { design: dam, from: 0.18, weight: 1, bridge: true },
  tunnel: { design: tunnel, from: 0.18, weight: 1.2 },
};
