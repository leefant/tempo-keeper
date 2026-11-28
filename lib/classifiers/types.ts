import type { Scores } from '../sound-types';

export type ClassifierStatus = 'loading' | 'ready' | 'error';

export interface ClassifierContext {
  /** Current playback rate of the media: temporal features scale with it. */
  playbackRate: number;
}

/**
 * Common interface for every detection method (DSP heuristics, ML models, ...).
 * A classifier receives raw mono PCM and does its own framing, so engines with
 * different window sizes plug into the same pipeline.
 */
export interface Classifier {
  readonly id: string;
  init(sampleRate: number): Promise<void>;
  process(pcm: Float32Array, ctx: ClassifierContext): void;
  /** Latest probabilities, or null until enough audio has been seen. */
  getScores(): Scores | null;
  /** Incremented every time getScores() changes; lets the pipeline skip stale results. */
  readonly version: number;
  /** Raw internal features for the debug overlay. */
  getDebug?(): Record<string, number | string>;
  /** For engines that load something (e.g. an ML model). Absent = always ready. */
  getStatus?(): ClassifierStatus;
  /** Forget accumulated audio (e.g. a new video started). */
  reset(): void;
  dispose(): void;
}
