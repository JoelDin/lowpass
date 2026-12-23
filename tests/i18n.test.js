import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STRINGS, formatDay, formatDistance, formatNumber, formatSpeed, formatTime, localized, translate } from '../src/ui/i18n.js';
import { glyph } from '../src/ui/typeface.js';
import { MODES } from '../src/core/modes.js';

const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('strings', () => {
  it('has the same keys in both languages', () => {
    expect(Object.keys(STRINGS.es).sort()).toEqual(Object.keys(STRINGS.en).sort());
  });

  it('has no empty text and keeps the placeholders', () => {
    for (const [key, text] of Object.entries(STRINGS.en)) {
      expect(text.trim(), key).not.toBe('');
      expect(STRINGS.es[key].trim(), key).not.toBe('');
      expect(placeholders(STRINGS.es[key]), key).toEqual(placeholders(text));
    }
  });

  it('defines every key used by the interface', () => {
    const dir = new URL('../src/ui/', import.meta.url);
    const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'i18n.js');
    const used = files.flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/\bt\('([\w.]+)'/g)].map((m) => m[1]));
    expect(used.length).toBeGreaterThan(30);
    expect(used.filter((key) => !(key in STRINGS.en))).toEqual([]);
  });

  it('only uses characters that the typeface can draw', () => {
    const drawn = (c) => glyph(c.toUpperCase(), 84) || '–—’‘“”\u00a0'.includes(c);
    const texts = [...Object.values(STRINGS.en), ...Object.values(STRINGS.es), ...MODES.flatMap((m) => Object.values(m.name))];
    // «» only appear in a sentence, which is set in the body font, and {} are placeholders.
    expect([...new Set(texts.join(''))].filter((c) => !drawn(c) && !'«»{}'.includes(c))).toEqual([]);
  });

  it('falls back to English and to the key', () => {
    expect(translate('es', 'menu.fly')).toBe('Volar');
    expect(translate('de', 'menu.fly')).toBe('Fly');
    expect(translate('en', 'no.such.key')).toBe('no.such.key');
    expect(translate('en', 'unlock.coins', { n: '50' })).toBe('Collect 50 coins in total');
    expect(localized({ en: 'Zen' }, 'es')).toBe('Zen');
  });
});

describe('numbers', () => {
  it('formats for each language', () => {
    expect(formatNumber(1234567, 'en')).toBe('1,234,567');
    expect(formatNumber(1234, 'es')).toBe('1.234');
    expect(formatDistance(999.9, 'en')).toBe('999 m');
    expect(formatDistance(12490, 'en')).toBe('12.4 km');
    expect(formatDistance(12490, 'es')).toBe('12,4 km');
    expect(formatSpeed(100, 'kmh', 'en')).toBe('360 km/h');
    expect(formatSpeed(100, 'kt', 'en')).toBe('194 kt');
    expect(formatTime(67.9)).toBe('1:07');
    expect(formatDay('2026-12-23', 'es')).toBe('23 dic 2026');
    expect(formatDay('', 'es')).toBe('');
  });
});
