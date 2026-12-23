import { describe, expect, it } from 'vitest';
import { JETS, createJet } from '../src/jets/jets.js';

const meshes = (group) => {
  const list = [];
  group.traverse((o) => o.isMesh && list.push(o));
  return list;
};
const triangles = (group) => meshes(group).reduce((n, m) => n + (m.geometry.index ?? m.geometry.attributes.position).count / 3, 0);

describe('catalogue', () => {
  it('has unique ids, texts in both languages and sane stats', () => {
    expect(new Set(JETS.map((j) => j.id)).size).toBe(JETS.length);
    expect(JETS.length).toBe(8);
    for (const j of JETS) {
      expect(j.tagline.en && j.tagline.es).toBeTruthy();
      for (const k of ['speed', 'agility', 'boost', 'hull']) {
        expect(j.stats[k]).toBeGreaterThanOrEqual(1);
        expect(j.stats[k]).toBeLessThanOrEqual(5);
      }
      expect(j.liveries.length).toBeGreaterThanOrEqual(3);
      expect(new Set(j.liveries.map((l) => l.id)).size).toBe(j.liveries.length);
      for (const l of j.liveries) for (const k of ['primary', 'secondary', 'accent']) expect(l[k]).toMatch(/^#[0-9a-f]{6}$/);
      expect(['free', 'score', 'distance', 'coins']).toContain(j.unlock.type);
    }
  });

  it('gives two jets for free and the rest for something', () => {
    expect(JETS.slice(0, 2).every((j) => j.unlock.type === 'free')).toBe(true);
    expect(JETS.slice(2).every((j) => j.unlock.type !== 'free' && j.unlock.value > 0)).toBe(true);
  });
});

describe.each(JETS)('$id', (jet) => {
  const group = createJet(jet.id, jet.liveries[0].id, { quality: 'high' });
  const data = group.userData;

  it('fills the userData contract', () => {
    expect(data.nozzles.length).toBeGreaterThan(0);
    expect(data.nozzleSizes.length).toBe(data.nozzles.length);
    expect(data.wingtips.length).toBe(2);
    expect(data.wingtips[0].x).toBeLessThan(0);
    expect(data.wingtips[1].x).toBeGreaterThan(0);
    expect(data.hitPoints.length).toBeGreaterThanOrEqual(7);
    expect(data.span).toBeGreaterThanOrEqual(8);
    expect(data.span).toBeLessThanOrEqual(12);
    expect(data.length).toBeGreaterThan(8);
    for (const f of ['setThrottle', 'setControls', 'update', 'dispose']) expect(data[f]).toBeTypeOf('function');
  });

  it('points its nose to -Z', () => {
    // Exhausts at the back, and the first hit point (the nose) at the front.
    for (const n of data.nozzles) expect(n.z).toBeGreaterThan(2);
    expect(data.hitPoints[0].z).toBeLessThan(-4);
  });

  it('stays inside the triangle budget', () => {
    expect(triangles(group)).toBeGreaterThan(5000);
    expect(triangles(group)).toBeLessThan(25000);
    expect(triangles(createJet(jet.id, null, { quality: 'low' }))).toBeLessThan(triangles(group));
    expect(meshes(group).length).toBeLessThan(20);
  });

  it('has clean geometry', () => {
    for (const m of meshes(group)) {
      for (const [name, attribute] of Object.entries(m.geometry.attributes)) {
        expect(attribute.array.every(Number.isFinite), `${name} of ${m.material.name}`).toBe(true);
      }
      const n = m.geometry.attributes.normal;
      for (let i = 0; i < n.count; i += 7) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 2);
    }
  });

  it('is symmetrical', () => {
    const { array } = meshes(group)[0].geometry.attributes.position;
    let min = 0;
    let max = 0;
    for (let i = 0; i < array.length; i += 3) {
      min = Math.min(min, array[i]);
      max = Math.max(max, array[i]);
    }
    expect(-min).toBeCloseTo(max, 3);
  });

  it('animates without breaking', () => {
    data.setThrottle(1.5);
    data.setControls(1, -1, 0.5);
    for (let i = 0; i < 90; i++) data.update(1 / 60);
    group.updateMatrixWorld(true);
    group.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true));
    for (const p of data.hitPoints) expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
  });

  it.each(jet.liveries)('builds the livery $id', (livery) => {
    const model = createJet(jet.id, livery.id, { quality: 'medium' });
    expect(model.userData.livery).toBe(livery.id);
    model.userData.dispose();
  });
});

it('rolls the right way', () => {
  const jet = createJet('brisa');
  jet.userData.setControls(1, 0, 0);
  for (let i = 0; i < 60; i++) jet.userData.update(1 / 60);
  // Banking right: trailing edge up on the right wing, down on the left one.
  const ailerons = meshes(jet).filter((m) => Math.abs(m.position.x) > 2);
  const right = ailerons.find((m) => m.position.x > 0);
  const left = ailerons.find((m) => m.position.x < 0);
  const edge = (m) => m.localToWorld(m.position.clone().set(0, 0, 0.3)).y - m.position.y;
  jet.updateMatrixWorld(true);
  expect(edge(right)).toBeGreaterThan(0.02);
  expect(edge(left)).toBeLessThan(-0.02);
});

it('falls back to a known jet', () => {
  expect(createJet('nope', 'nope').userData.id).toBe(JETS[0].id);
});
