// The hangar: catalogue data plus the factory that turns a model and a livery into a scene object.
import { CircleGeometry, Group, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { JETS } from './catalog.js';
import { Airframe } from './airframe.js';
import { createCanvas } from './skin.js';
import { paintLivery } from './paint.js';
import { burnerMaterial, darkMaterial, glassMaterial, metalMaterial, navLights, skinMaterial, studioEnvironment } from './materials.js';
import { clamp, damp, smoothstep } from '../core/rng.js';
import { brisa } from './models/brisa.js';
import { levante } from './models/levante.js';
import { galerna } from './models/galerna.js';
import { tramontana } from './models/tramontana.js';
import { siroco } from './models/siroco.js';
import { ostro } from './models/ostro.js';
import { calima } from './models/calima.js';
import { solano } from './models/solano.js';

export { JETS };

const BUILDERS = { brisa, levante, galerna, tramontana, siroco, ostro, calima, solano };
const QUALITY = {
  low: { detail: 0.62, skin: 0.5, anisotropy: 2 },
  medium: { detail: 1, skin: 0.75, anisotropy: 4 },
  high: { detail: 1, skin: 1, anisotropy: 12 },
};

// Baked geometry is the same for every livery, so it is built once per model and detail level.
const baked = new Map();

function bake(id, detail) {
  const key = `${id}@${detail}`;
  if (!baked.has(key)) {
    const frame = new Airframe(detail);
    const spec = BUILDERS[id](frame) ?? {};
    baked.set(key, { ...frame.bake(), spec });
  }
  return baked.get(key);
}

// How each kind of moving surface answers the stick: deflection in radians for full input.
// s = +1 right wing, -1 left wing, 0 centre line. Positive angles lower the trailing edge
// (or push it to the right on fins).
const SURFACES = {
  aileron: (s, r) => -r * s * 0.42,
  flaperon: (s, r, p) => -r * s * 0.36 - p * 0.1,
  elevon: (s, r, p) => -r * s * 0.3 - p * 0.32,
  elevator: (s, r, p) => -p * 0.42,
  taileron: (s, r, p) => -p * 0.3 - r * s * 0.16,
  canard: (s, r, p) => p * 0.3 - r * s * 0.08,
  rudder: (s, r, p, y) => (s < 0 ? -1 : 1) * y * 0.4,
  ruddervator: (s, r, p, y) => -p * 0.26 - y * s * 0.26,
};

/**
 * Builds a jet. Returns a THREE.Group whose userData follows docs/ARCHITECTURE.md, plus:
 *   nozzleSizes [Vector2] half width/height of each exhaust, for the flames
 *   setSweep(0..1 | null)  forces the variable-geometry wings; null = automatic with throttle
 *   flame { core, sheath }  colours of the afterburner, when the jet has its own
 *   livery, id
 */
export function createJet(id, liveryId, { quality = 'high' } = {}) {
  const model = JETS.find((j) => j.id === id) ?? JETS[0];
  const livery = model.liveries.find((l) => l.id === liveryId) ?? model.liveries[0];
  const q = QUALITY[quality] ?? QUALITY.high;
  const { geo, moving, plan, nozzles, lights, bounds, glassTint, spec, layout } = bake(model.id, q.detail);

  const group = new Group();
  group.name = `jet-${model.id}`;

  const canPaint = createCanvas(4, 4) !== null;
  const textures = canPaint ? paintLivery(model, livery, { plan, bounds, layout }, q.skin).textures(q.anisotropy) : null;
  const uniforms = { petals: { value: 1 }, heat: { value: 0 }, power: { value: 0.4 }, time: { value: 0 } };

  const skin = skinMaterial(textures, livery, quality);
  const metal = metalMaterial(uniforms);
  const dark = darkMaterial();
  const glass = glassMaterial(livery.glass ?? glassTint ?? 0x2b3a44);
  const reflective = [skin, metal, dark, glass];
  for (const m of reflective) m.envMap = studioEnvironment();
  dark.envMapIntensity = 0.5;

  const add = (geometry, material, parent = group, shadow = true) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  };
  const hull = add(geo.skin, skin);
  add(geo.metal, metal);
  add(geo.dark, dark, group, false);
  if (geo.glass) add(geo.glass, glass, group, false).renderOrder = 2;

  // Use the scene's own environment as soon as there is one.
  hull.onBeforeRender = (renderer, scene) => {
    const wanted = scene.environment ? null : studioEnvironment();
    if (skin.envMap !== wanted) for (const m of reflective) m.envMap = wanted;
  };

  // Turbine faces, all in one mesh.
  const matrix = new Matrix4();
  const discs = nozzles.map((n) => {
    const disc = new CircleGeometry(1, 28);
    const w = n.flat ? n.size.x * 0.84 : n.throat;
    const h = n.flat ? n.size.y * 0.84 : n.throat;
    return disc.applyMatrix4(matrix.makeScale(w, h, 1).setPosition(n.position.x, n.position.y, n.position.z - n.depth));
  });
  const burnerGeo = mergeGeometries(discs);
  discs.forEach((d) => d.dispose());
  const burner = burnerMaterial(uniforms);
  add(burnerGeo, burner, group, false);

  // Control surfaces, each on its hinge.
  const joints = [];
  const byName = {};
  for (const m of moving) {
    const mesh = add(m.geometry, skin, m.parent ? byName[m.parent].mesh : group);
    mesh.position.fromArray(m.pivot);
    if (m.parent) mesh.position.sub(byName[m.parent].rest);
    const joint = { mesh, axis: new Vector3().fromArray(m.axis), sign: m.sign, drive: SURFACES[m.name], swing: m.swing ?? 0, angle: 0, rest: mesh.position.clone() };
    joints.push(joint);
    byName[m.name] = joint;
  }

  let nav = null;
  if (lights.length) {
    nav = navLights(lights, uniforms);
    group.add(nav);
  }

  const span = bounds.x * 2;
  const wingtips = spec.wingtips ?? [new Vector3(-bounds.x, 0, 1), new Vector3(bounds.x, 0, 1)];
  const stick = { roll: 0, pitch: 0, yaw: 0 };
  let throttle = 0.6;
  let spool = 0.6;
  let sweep = 0;
  let forcedSweep = null;
  const turn = new Quaternion();
  const tips = wingtips.map((w) => w.clone());
  const points = hitPoints(bounds, tips, spec);
  // Points that travel with a moving part: swing-wing tips and the lights on them.
  const riders = [
    ...(spec.tipJoints ?? []).map((name, i) => ({ joint: byName[name], rest: wingtips[i], out: tips[i], light: -1 })),
    ...lights.map((l, i) => ({ joint: byName[l.joint], rest: new Vector3().fromArray(l.position), out: new Vector3(), light: i })).filter((r) => r.joint),
  ];

  const update = (dt) => {
    uniforms.time.value = (uniforms.time.value + dt) % 1000;
    spool += (throttle - spool) * damp(5, dt);
    // Petals close with dry thrust and open wide with the afterburner.
    uniforms.petals.value = 1.02 - 0.2 * smoothstep(0.15, 0.85, spool) + 0.24 * smoothstep(0.95, 1.4, spool);
    uniforms.power.value = 0.12 + spool * 0.95;
    uniforms.heat.value = 0.05 + 0.3 * smoothstep(0.3, 1, spool) + 0.9 * smoothstep(0.95, 1.5, spool);
    const wantedSweep = forcedSweep ?? smoothstep(0.7, 1.35, spool);
    sweep += (wantedSweep - sweep) * damp(2.4, dt);
    const k = damp(14, dt);
    for (const j of joints) {
      const target = j.swing ? 0 : j.drive(j.sign, stick.roll, stick.pitch, stick.yaw);
      j.angle = j.swing ? -j.sign * j.swing * sweep : j.angle + (target - j.angle) * k;
      j.mesh.quaternion.copy(turn.setFromAxisAngle(j.axis, j.angle));
    }
    if (riders.length) {
      for (const r of riders) r.out.copy(r.rest).sub(r.joint.rest).applyQuaternion(r.joint.mesh.quaternion).add(r.joint.rest);
      if (nav) {
        for (const r of riders) if (r.light >= 0) nav.geometry.attributes.position.setXYZ(r.light, r.out.x, r.out.y, r.out.z);
        nav.geometry.attributes.position.needsUpdate = true;
      }
      for (let i = 0; i < 2; i++) points[3 + i].set(tips[i].x / 2, tips[i].y / 2, (tips[i].z + 0.5) / 2);
    }
  };

  group.userData = {
    id: model.id,
    livery: livery.id,
    nozzles: nozzles.map((n) => n.position.clone()),
    nozzleSizes: nozzles.map((n) => n.size.clone()),
    flame: livery.flame ?? model.flame ?? null,
    wingtips: tips,
    length: bounds.z1 - bounds.z0,
    span,
    hitPoints: points,
    setThrottle(v) {
      throttle = clamp(v, 0, 1.5);
    },
    setControls(roll = 0, pitch = 0, yaw = 0) {
      stick.roll = clamp(roll, -1, 1);
      stick.pitch = clamp(pitch, -1, 1);
      stick.yaw = clamp(yaw, -1, 1);
    },
    setSweep(v) {
      forcedSweep = v;
    },
    update,
    dispose() {
      if (textures) {
        textures.map.dispose();
        textures.detail.dispose();
      }
      for (const m of [skin, metal, dark, glass, burner]) m.dispose();
      burnerGeo.dispose();
      if (nav) {
        nav.geometry.dispose();
        nav.material.dispose();
      }
      group.removeFromParent();
    },
  };
  update(0);
  return group;
}

/** Points tested against the canyon: nose, tail, wing tips, mid wings, belly and fin top. */
function hitPoints(b, wingtips, spec) {
  const [l, r] = wingtips;
  return [
    new Vector3(0, spec.noseY ?? 0, b.z0 + 0.3),
    l, // shared with userData.wingtips, so they follow the swing wings
    r,
    new Vector3(l.x / 2, l.y / 2, (l.z + 0.5) / 2),
    new Vector3(r.x / 2, r.y / 2, (r.z + 0.5) / 2),
    new Vector3(0, spec.belly ?? -0.7, 0),
    new Vector3(0, spec.finTop ?? b.y1 * 0.92, b.z1 - 1.2),
    new Vector3(0, 0, b.z1 - 0.4),
  ];
}
