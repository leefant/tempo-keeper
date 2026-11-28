import { describe, expect, it } from 'vitest';
import { LANGUAGES, t } from '@/lib/i18n';
import { en } from '@/lib/i18n/locales/en';
import { normalizeSettings, defaultSettings } from '@/lib/settings-schema';

describe('i18n', () => {
  it('every language has exactly the keys of English', () => {
    const keys = Object.keys(en).sort();
    for (const lang of LANGUAGES) expect(Object.keys(lang.messages).sort(), lang.code).toEqual(keys);
  });

  it('falls back to English for unknown languages', () => {
    expect(t('type.music', 'xx')).toBe('Music');
    expect(t('type.music', 'ru')).toBe('Музыка');
  });
});

describe('settings', () => {
  it('defaults to English', () => {
    expect(defaultSettings().language).toBe('en');
  });

  it('normalizes invalid / partial stored settings', () => {
    const s = normalizeSettings({
      language: 'de',
      rates: { speech: 10, music: null },
      classifierId: 'no-such-engine',
      delays: { speech: 0.25, music: -1, silence: 'x' },
    });
    expect(s.delays).toEqual({ speech: 0.3, music: 0, silence: defaultSettings().delays.silence });
    expect(s.language).toBe('en');
    expect(s.rates.speech).toBe(4);
    expect(s.rates.music).toBeNull();
    expect(s.rates.silence).toBeNull();
    expect(s.classifierId).toBe('heuristic');
  });
});
