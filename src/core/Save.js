// Everything the player keeps between sessions: settings, records, lifetime totals and unlocks.
//
// One JSON document in localStorage, versioned. Reading is forgiving: missing, corrupted or edited
// data is repaired field by field, and if storage is not available the game simply does not persist.
import { modeById } from './modes.js';

export const SAVE_KEY = 'lowpass.save';
export const SAVE_VERSION = 1;

export const DEFAULT_SETTINGS = Object.freeze({
  language: 'en', // the constructor replaces it with the system language
  quality: 'auto',
  master: 0.8,
  music: 0.6,
  sfx: 0.8,
  invertY: false,
  sensitivity: 1,
  mouse: false,
  shake: 1,
  units: 'kmh',
  fullscreen: false,
  showFps: false,
});

// Allowed values: a list of options or [min, max]. Settings without a rule are booleans.
const SETTING_RULES = {
  language: ['en', 'es'],
  quality: ['auto', 'low', 'medium', 'high'],
  units: ['kmh', 'kt'],
  master: [0, 1],
  music: [0, 1],
  sfx: [0, 1],
  shake: [0, 1],
  sensitivity: [0.5, 1.5],
};

const EMPTY_TOTALS = {
  runs: 0, distance: 0, time: 0, coins: 0, nearMisses: 0, bridges: 0, gates: 0,
  bestScore: 0, bestDistance: 0, bestChain: 0, topSpeed: 0,
};
const NO_BEST = Object.freeze({ runs: 0, score: 0, distance: 0 });

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asObject = (v) => (isObject(v) ? v : {});
const positive = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const asBest = (v) => ({ runs: positive(v.runs), score: positive(v.score), distance: positive(v.distance) });

/** Returns a valid value for a setting: the given one, limited to its range, or the fallback. */
export function cleanSetting(key, value, fallback = DEFAULT_SETTINGS[key]) {
  const rule = SETTING_RULES[key];
  if (!rule) return typeof value === 'boolean' ? value : fallback;
  if (typeof rule[0] === 'string') return rule.includes(value) ? value : fallback;
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(rule[1], Math.max(rule[0], value));
}

/** 'es' for any Spanish locale, English for the rest. */
export function systemLanguage(tag = globalThis.navigator?.language) {
  return /^es\b/i.test(tag || '') ? 'es' : 'en';
}

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null; // reading the property can throw when cookies are blocked
  } catch {
    return null;
  }
}

/** Bring older documents to the current shape. Version 1 is the first one: nothing to change yet. */
const migrate = (raw) => raw;

export class Save {
  /**
   * @param {object} [options]
   * @param {Array} [options.jets] JETS, needed to know what each unlock asks for (the UI fills it in)
   * @param {Storage|null} [options.storage] anything with getItem/setItem
   * @param {string} [options.language] BCP 47 tag used for the default language
   * @param {() => Date} [options.now]
   */
  constructor({ jets = [], storage = defaultStorage(), language, now = () => new Date() } = {}) {
    this.jets = jets;
    this.storage = storage;
    this.now = now;
    this.listeners = new Set();
    this.data = this.#repair(this.#read(), systemLanguage(language));
  }

  /* ------------------------------------------------------------- storage */

  #read() {
    try {
      const raw = JSON.parse(this.storage?.getItem(SAVE_KEY) ?? 'null');
      return isObject(raw) ? migrate(raw) : {};
    } catch {
      return {};
    }
  }

  #write() {
    try {
      this.storage?.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Full or blocked: keep playing with the copy in memory.
    }
  }

  #repair(raw, language) {
    const rawSettings = asObject(raw.settings);
    const settings = {};
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      settings[key] = cleanSetting(key, rawSettings[key], key === 'language' ? language : undefined);
    }
    const totals = {};
    for (const key of Object.keys(EMPTY_TOTALS)) totals[key] = positive(raw.totals?.[key]);
    const modes = {};
    for (const [id, m] of Object.entries(asObject(raw.modes))) if (isObject(m)) modes[id] = asBest(m);
    const liveries = {};
    for (const [id, l] of Object.entries(asObject(raw.liveries))) if (typeof l === 'string') liveries[id] = l;
    const daily = asObject(raw.daily);
    return {
      version: SAVE_VERSION,
      settings,
      selectedJet: typeof raw.selectedJet === 'string' ? raw.selectedJet : '',
      liveries, // jet id -> livery id
      lastMode: typeof raw.lastMode === 'string' ? raw.lastMode : 'endless',
      unlocked: Array.isArray(raw.unlocked) ? [...new Set(raw.unlocked.filter((id) => typeof id === 'string'))] : [],
      totals,
      modes, // mode id -> all-time best
      daily: { day: typeof daily.day === 'string' ? daily.day : '', ...asBest(daily) },
    };
  }

  /* ----------------------------------------------------------- key/value */

  /**
   * Change a value and store it. `key` is a setting name ('master') or a dotted path in `data`
   * ('settings.master', 'liveries.falcon', 'selectedJet'). Settings are validated.
   */
  set(key, value) {
    const path = Object.hasOwn(DEFAULT_SETTINGS, key) ? ['settings', key] : key.split('.');
    const name = path.pop();
    let node = this.data;
    for (const part of path) {
      if (!Object.hasOwn(node, part) || !isObject(node[part])) return undefined;
      node = node[part];
    }
    if (name === '__proto__') return undefined;
    if (node === this.data.settings) {
      if (!Object.hasOwn(DEFAULT_SETTINGS, name)) return undefined;
      value = cleanSetting(name, value, node[name]);
    }
    node[name] = value;
    this.#write();
    for (const fn of this.listeners) fn(name, value);
    return value;
  }

  /** Called with (name, value) after every set(). Returns a function that unsubscribes. */
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Forget records and unlocks but keep the settings. */
  resetProgress() {
    const { settings } = this.data;
    this.data = this.#repair({ settings }, settings.language);
    this.#write();
  }

  /* ---------------------------------------------------------------- jets */

  /** { type, unlocked, value, target, progress } of one of the JETS, from the lifetime totals. */
  unlockState(jet) {
    const { type = 'free', value: target = 0 } = jet.unlock ?? {};
    const t = this.data.totals;
    const value = { score: t.bestScore, distance: t.bestDistance, coins: t.coins }[type] ?? target;
    const unlocked = type === 'free' || value >= target || this.data.unlocked.includes(jet.id);
    return { type, unlocked, value, target, progress: unlocked || !target ? 1 : Math.min(1, value / target) };
  }

  isUnlocked(id) {
    const jet = this.jets.find((j) => j.id === id);
    return Boolean(jet) && this.unlockState(jet).unlocked;
  }

  /** The jet to fly, always an unlocked one, and its livery: { jet, livery } ids. */
  get selection() {
    const free = this.jets.filter((j) => this.unlockState(j).unlocked);
    const jet = free.find((j) => j.id === this.data.selectedJet) ?? free[0] ?? this.jets[0];
    return { jet: jet?.id ?? '', livery: this.liveryOf(jet) };
  }

  /** Id of the livery chosen for a jet, or its first one. */
  liveryOf(jet) {
    const chosen = this.data.liveries[jet?.id];
    return jet?.liveries?.find((l) => l.id === chosen)?.id ?? jet?.liveries?.[0]?.id ?? '';
  }

  /* ------------------------------------------------------------- records */

  /** Best { runs, score, distance } of a mode. The daily canyon starts again every day. */
  best(modeId) {
    if (modeId === 'daily') {
      const { day, ...best } = this.data.daily;
      return day === dayKey(this.now()) ? best : { ...NO_BEST };
    }
    return { ...NO_BEST, ...this.data.modes[modeId] };
  }

  /** The number to beat in a mode: points or metres, whatever the mode counts. 0 if never flown. */
  bestOf(modeId) {
    return this.best(modeId)[modeById(modeId).best];
  }

  /**
   * Store a finished flight.
   * @param {{mode, score, distance, bestChain, nearMisses, bridges, gates, topSpeed, coins, time}} result
   * @returns {{ newRecords: string[], unlocked: string[] }} newRecords can hold 'score' and
   *   'distance' (of that mode), 'bestChain' and 'topSpeed' (lifetime, never on the first flight).
   */
  recordRun(result) {
    const r = {};
    for (const key of ['score', 'distance', 'bestChain', 'nearMisses', 'bridges', 'gates', 'topSpeed', 'coins', 'time']) {
      r[key] = positive(result[key]);
    }
    const { totals, modes } = this.data;
    const isFree = (j) => this.unlockState(j).unlocked;
    const hadBefore = new Set(this.jets.filter(isFree));

    const before = this.best(result.mode);
    const newRecords = ['score', 'distance'].filter((key) => r[key] > before[key]);
    if (totals.runs) newRecords.push(...['bestChain', 'topSpeed'].filter((key) => r[key] > totals[key]));

    const merged = (old) => ({
      runs: old.runs + 1, score: Math.max(old.score, r.score), distance: Math.max(old.distance, r.distance),
    });
    if (result.mode === 'daily') this.data.daily = { day: dayKey(this.now()), ...merged(before) };
    if (result.mode) modes[result.mode] = merged({ ...NO_BEST, ...modes[result.mode] });

    totals.runs += 1;
    for (const key of ['distance', 'time', 'coins', 'nearMisses', 'bridges', 'gates']) totals[key] += r[key];
    totals.bestScore = Math.max(totals.bestScore, r.score);
    totals.bestDistance = Math.max(totals.bestDistance, r.distance);
    totals.bestChain = Math.max(totals.bestChain, r.bestChain);
    totals.topSpeed = Math.max(totals.topSpeed, r.topSpeed);

    // Unlocks are stored too, so changing a target later never takes a jet away.
    const free = this.jets.filter(isFree);
    this.data.unlocked = [...new Set([...this.data.unlocked, ...free.map((j) => j.id)])];
    this.#write();
    return { newRecords, unlocked: free.filter((j) => !hadBefore.has(j)).map((j) => j.id) };
  }
}
