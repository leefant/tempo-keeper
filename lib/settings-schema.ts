import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from './i18n';
import { SOUND_TYPES, type SoundTypeId } from './sound-types';
import { DEFAULT_CLASSIFIER_ID, isClassifierId, type ClassifierId } from './classifiers/registry';

export const MIN_RATE = 0.25;
export const MAX_RATE = 4;

export interface Settings {
  language: LanguageCode;
  enabled: boolean;
  classifierId: ClassifierId;
  /** null = keep current speed for this type */
  rates: Record<SoundTypeId, number | null>;
  showIndicator: boolean;
  showGraph: boolean;
  /** Seconds to rewind when music starts (to replay what played too fast). 0 = off (default). */
  rewindOnMusicSec: number;
  pauseOnManualChange: boolean;
}

export function defaultSettings(): Settings {
  return {
    language: DEFAULT_LANGUAGE,
    enabled: true,
    classifierId: DEFAULT_CLASSIFIER_ID,
    rates: Object.fromEntries(SOUND_TYPES.map((t) => [t.id, t.defaultRate])) as Settings['rates'],
    showIndicator: true,
    showGraph: true,
    rewindOnMusicSec: 0,
    pauseOnManualChange: true,
  };
}

export function clampRate(rate: number): number {
  return Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(rate * 100) / 100));
}

/** Merges stored (possibly old or partial) settings with defaults and validates values. */
export function normalizeSettings(raw: unknown): Settings {
  const d = defaultSettings();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<Settings>;
  const rates = { ...d.rates };
  for (const t of SOUND_TYPES) {
    const v = r.rates?.[t.id];
    if (v === null) rates[t.id] = null;
    else if (typeof v === 'number' && Number.isFinite(v)) rates[t.id] = clampRate(v);
  }
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    language: isLanguageCode(r.language) ? r.language : d.language,
    enabled: bool(r.enabled, d.enabled),
    classifierId: isClassifierId(r.classifierId) ? r.classifierId : d.classifierId,
    rates,
    showIndicator: bool(r.showIndicator, d.showIndicator),
    showGraph: bool(r.showGraph, d.showGraph),
    rewindOnMusicSec:
      typeof r.rewindOnMusicSec === 'number' && Number.isFinite(r.rewindOnMusicSec)
        ? Math.min(5, Math.max(0, r.rewindOnMusicSec))
        : d.rewindOnMusicSec,
    pauseOnManualChange: bool(r.pauseOnManualChange, d.pauseOnManualChange),
  };
}
