import type { MessageKey } from './i18n';

/**
 * Registry of sound-stream types the extension can distinguish.
 * To add a new type: add an entry here, add its label to every locale,
 * and teach at least one classifier to emit a score for it.
 */
export const SOUND_TYPES = [
  // defaultDelaySec: how long a type must lead before the speed switches to it. Asymmetric:
  // music is caught fast (playing it at 2x is the worse mistake), speech is accepted slowly.
  { id: 'speech', labelKey: 'type.speech', color: '#4fc3f7', defaultRate: 2, defaultDelaySec: 2 },
  { id: 'music', labelKey: 'type.music', color: '#ffb74d', defaultRate: 1, defaultDelaySec: 0.6 },
  // null rate = keep the current speed (pauses inside speech should not cause flapping)
  { id: 'silence', labelKey: 'type.silence', color: '#9e9e9e', defaultRate: null, defaultDelaySec: 1.5 },
] as const satisfies readonly SoundTypeDef[];

export interface SoundTypeDef {
  id: string;
  labelKey: MessageKey;
  color: string;
  defaultRate: number | null;
  defaultDelaySec: number;
}

export type SoundTypeId = (typeof SOUND_TYPES)[number]['id'];

export const SOUND_TYPE_IDS: readonly SoundTypeId[] = SOUND_TYPES.map((t) => t.id);

export function getSoundType(id: SoundTypeId): SoundTypeDef {
  return SOUND_TYPES.find((t) => t.id === id)!;
}

/** Probability (0..1) per sound type. Classifiers may omit types they don't know. */
export type Scores = Partial<Record<SoundTypeId, number>>;
