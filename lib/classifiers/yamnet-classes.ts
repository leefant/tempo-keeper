import type { SoundTypeId } from '../sound-types';

/** Inclusive index ranges into YAMNet's 521 AudioSet classes (see yamnet_class_map.csv). */
type Ranges = [number, number][];

/**
 * Which YAMNet classes count as which of our sound types.
 * Singing counts as music: in instrument reviews it is part of the performance.
 */
export const YAMNET_TYPE_CLASSES: Record<SoundTypeId, Ranges> = {
  speech: [
    [0, 3], // Speech, Child speech, Conversation, Narration/monologue
    [5, 5], // Speech synthesizer
    [12, 12], // Whispering
  ],
  music: [
    [24, 32], // Singing, Choir, ..., Rapping, Humming
    [132, 276], // Music, all musical instruments and genres
    [496, 496], // Harmonic
    [511, 511], // Distortion (overdriven guitar in pedal reviews)
  ],
  silence: [[494, 494]], // Silence
};

export const YAMNET_NUM_CLASSES = 521;

export function expandRanges(ranges: Ranges): number[] {
  const out: number[] = [];
  for (const [a, b] of ranges) for (let i = a; i <= b; i++) out.push(i);
  return out;
}
