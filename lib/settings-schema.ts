import { DEFAULT_LANGUAGE, isLanguageCode, type LanguageCode } from './i18n';
import { SOUND_TYPES, type SoundTypeId } from './sound-types';
import { DEFAULT_CLASSIFIER_ID, isClassifierId, type ClassifierId } from './classifiers/registry';

export const MIN_RATE = 0.25;
export const MAX_RATE = 4;
export const MAX_DELAY_SEC = 5;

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
  /** How long a type must lead before the speed switches to it, seconds. */
  delays: Record<SoundTypeId, number>;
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
    delays: defaultDelays(),
  };
}

export function defaultDelays(): Settings['delays'] {
  return Object.fromEntries(SOUND_TYPES.map((t) => [t.id, t.defaultDelaySec])) as Settings['delays'];
}

/** Ready-made sets of delays shown as buttons in the popup. */
export const DELAY_PRESETS = {
  fast: { speech: 0.8, music: 0.3, silence: 0.8 },
  normal: defaultDelays(),
  stable: { speech: 3, music: 1, silence: 2 },
} as const satisfies Record<string, Settings['delays']>;

export function clampDelay(sec: number): number {
  return Math.min(MAX_DELAY_SEC, Math.max(0, Math.round(sec * 10) / 10));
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
  const delays = defaultDelays();
  for (const t of SOUND_TYPES) {
    const v = r.delays?.[t.id];
    if (typeof v === 'number' && Number.isFinite(v)) delays[t.id] = clampDelay(v);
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
    delays,
  };
}
