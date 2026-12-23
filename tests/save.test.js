import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SAVE_KEY, SAVE_VERSION, Save, dayKey, systemLanguage } from '../src/core/Save.js';

const JETS = [
  { id: 'kestrel', unlock: { type: 'free' }, liveries: [{ id: 'a' }, { id: 'b' }] },
  { id: 'heron', unlock: { type: 'score', value: 10000 }, liveries: [{ id: 'a' }] },
  { id: 'swift', unlock: { type: 'distance', value: 20000 }, liveries: [{ id: 'a' }] },
  { id: 'manta', unlock: { type: 'coins', value: 50 }, liveries: [{ id: 'a' }] },
];

function memory(initial) {
  const map = new Map(initial === undefined ? [] : [[SAVE_KEY, initial]]);
  return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
}
const make = (storage = memory(), extra = {}) => new Save({ jets: JETS, storage, language: 'en-GB', ...extra });

describe('loading', () => {
  it('starts from defaults with the system language', () => {
    const save = make(memory(), { language: 'es-ES' });
    expect(save.data.version).toBe(SAVE_VERSION);
    expect(save.data.settings).toEqual({ ...DEFAULT_SETTINGS, language: 'es' });
    expect(systemLanguage('es')).toBe('es');
    expect(systemLanguage('est-EE')).toBe('en');
    expect(systemLanguage('fr-FR')).toBe('en');
  });

  it.each(['', '{', 'null', '[]', '42', '"hi"', '{"settings":5,"totals":[],"modes":null,"unlocked":"x","daily":3}'])(
    'survives corrupted data: %s', (raw) => {
      const save = make(memory(raw));
      expect(save.data.settings).toEqual(DEFAULT_SETTINGS);
      expect(save.data.totals.runs).toBe(0);
      expect(save.selection).toEqual({ jet: 'kestrel', livery: 'a' });
    });

  it('repairs bad fields and keeps the good ones', () => {
    const save = make(memory(JSON.stringify({
      settings: { master: 7, music: 'loud', sfx: 0.25, sensitivity: 0.1, units: 'mph', quality: 'high', invertY: 'yes', mouse: true, extra: 1 },
      totals: { runs: 3, distance: -5, bestScore: null, coins: 12 },
      modes: { endless: { score: 900, distance: 'far' }, race: 4 },
    })));
    expect(save.data.settings).toEqual({ ...DEFAULT_SETTINGS, master: 1, sfx: 0.25, sensitivity: 0.5, quality: 'high', mouse: true });
    expect(save.data.totals).toMatchObject({ runs: 3, distance: 0, bestScore: 0, coins: 12 });
    expect(save.best('endless')).toEqual({ runs: 0, score: 900, distance: 0 });
    expect(save.best('race')).toEqual({ runs: 0, score: 0, distance: 0 });
  });

  it('works without storage or with one that throws', () => {
    const broken = { getItem() { throw new Error('no'); }, setItem() { throw new Error('full'); } };
    for (const storage of [null, broken]) {
      const save = make(storage);
      expect(save.set('master', 0.3)).toBe(0.3);
      expect(save.recordRun({ mode: 'endless', score: 10 }).newRecords).toEqual(['score']);
    }
  });
});

describe('set', () => {
  it('stores, validates and notifies', () => {
    const storage = memory();
    const save = make(storage);
    const seen = [];
    const off = save.onChange((k, v) => seen.push([k, v]));
    save.set('settings.music', 3);
    save.set('language', 'es');
    off();
    save.set('selectedJet', 'kestrel');
    save.set('liveries.kestrel', 'b');
    expect(seen).toEqual([['music', 1], ['language', 'es']]);
    const again = make(storage);
    expect(again.data.settings).toMatchObject({ music: 1, language: 'es' });
    expect(again.selection).toEqual({ jet: 'kestrel', livery: 'b' });
  });

  it('refuses unknown settings, wrong types and unsafe paths', () => {
    const save = make();
    save.set('settings.cheats', true);
    save.set('units', 'mph');
    save.set('nowhere.key', 1);
    save.set('__proto__.polluted', 1);
    expect(save.data.settings).toEqual(DEFAULT_SETTINGS);
    expect({}.polluted).toBeUndefined();
  });
});

describe('recordRun', () => {
  it('keeps the best of each mode and the lifetime totals', () => {
    const storage = memory();
    const save = make(storage);
    const first = save.recordRun({ mode: 'endless', score: 5000, distance: 8000, bestChain: 4, topSpeed: 180, coins: 5, nearMisses: 7 });
    expect(first).toEqual({ newRecords: ['score', 'distance'], unlocked: [] });
    const second = save.recordRun({ mode: 'endless', score: 4000, distance: 9000, bestChain: 6, topSpeed: 170, coins: 5, nearMisses: 1 });
    expect(second.newRecords).toEqual(['distance', 'bestChain']);
    expect(save.recordRun({ mode: 'race', score: 100, distance: 140 }).newRecords).toEqual(['score', 'distance']);

    const again = make(storage);
    expect(again.data.totals).toMatchObject({
      runs: 3, coins: 10, nearMisses: 8, distance: 17140, bestScore: 5000, bestDistance: 9000, bestChain: 6, topSpeed: 180,
    });
    expect(again.best('endless')).toEqual({ runs: 2, score: 5000, distance: 9000 });
    // Each mode counts what it counts: points in endless, metres in the race.
    expect([again.bestOf('endless'), again.bestOf('race'), again.bestOf('zen')]).toEqual([5000, 140, 0]);
  });

  it('ignores nonsense numbers', () => {
    const save = make();
    save.recordRun({ mode: 'endless', score: NaN, distance: Infinity, coins: -4 });
    expect(save.data.totals).toMatchObject({ runs: 1, coins: 0, distance: 0, bestScore: 0 });
  });

  it('unlocks each jet once, and for good', () => {
    const storage = memory();
    const save = make(storage);
    expect(save.isUnlocked('heron')).toBe(false);
    expect(save.recordRun({ mode: 'zen', score: 12000, distance: 100, coins: 30 }).unlocked).toEqual(['heron']);
    expect(save.recordRun({ mode: 'race', score: 12000, distance: 25000, coins: 30 }).unlocked).toEqual(['swift', 'manta']);
    expect(save.recordRun({ mode: 'race', score: 99999, distance: 99999, coins: 30 }).unlocked).toEqual([]);

    const harder = JETS.map((j) => (j.id === 'heron' ? { ...j, unlock: { type: 'score', value: 1e9 } } : j));
    expect(new Save({ jets: harder, storage }).isUnlocked('heron')).toBe(true);
  });

  it('reports the progress towards a jet and never selects a locked one', () => {
    const save = make();
    save.recordRun({ mode: 'endless', score: 2500 });
    expect(save.unlockState(JETS[1])).toEqual({ type: 'score', unlocked: false, value: 2500, target: 10000, progress: 0.25 });
    save.set('selectedJet', 'heron');
    expect(save.selection.jet).toBe('kestrel');
  });

  it('starts the daily canyon again every day but keeps its all-time best', () => {
    let today = new Date(2026, 0, 31, 23, 50);
    const save = make(memory(), { now: () => today });
    save.recordRun({ mode: 'daily', score: 800, distance: 900 });
    expect(save.bestOf('daily')).toBe(800);
    today = new Date(2026, 1, 1, 0, 10);
    expect(dayKey(today)).toBe('2026-02-01');
    expect(save.bestOf('daily')).toBe(0);
    expect(save.recordRun({ mode: 'daily', score: 300, distance: 50 }).newRecords).toEqual(['score', 'distance']);
    expect(save.data.modes.daily).toEqual({ runs: 2, score: 800, distance: 900 });
  });

  it('forgets progress but keeps the settings', () => {
    const save = make();
    save.set('music', 0.1);
    save.recordRun({ mode: 'endless', score: 90000 });
    save.resetProgress();
    expect(save.data.totals.runs).toBe(0);
    expect(save.isUnlocked('heron')).toBe(false);
    expect(save.data.settings.music).toBe(0.1);
  });
});
