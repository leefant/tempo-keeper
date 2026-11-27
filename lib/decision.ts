import { SOUND_TYPE_IDS, type Scores, type SoundTypeId } from './sound-types';

export interface DecisionOptions {
  /** EMA weight of a new score update, 0..1 (1 = no smoothing). */
  emaAlpha: number;
  /** How long a type must lead before it is accepted, per type, ms. */
  enterMs: Partial<Record<SoundTypeId, number>>;
  defaultEnterMs: number;
}

export const DEFAULT_DECISION_OPTIONS: DecisionOptions = {
  emaAlpha: 0.5,
  // Asymmetric: switch to music fast (missing music is worse), back to speech slowly.
  enterMs: { music: 600, speech: 2000, silence: 1500 },
  defaultEnterMs: 1000,
};

export interface DecisionResult {
  current: SoundTypeId | null;
  previous: SoundTypeId | null;
  changed: boolean;
  leader: SoundTypeId | null;
  smoothed: Scores;
}

/** Smooths classifier scores and applies hysteresis to produce a stable sound type. */
export class DecisionEngine {
  private smoothed: Scores = {};
  private current: SoundTypeId | null = null;
  private candidate: SoundTypeId | null = null;
  private candidateSince = 0;

  constructor(private readonly options: DecisionOptions = DEFAULT_DECISION_OPTIONS) {}

  get currentType(): SoundTypeId | null {
    return this.current;
  }

  get lastSmoothed(): Scores {
    return { ...this.smoothed };
  }

  reset(): void {
    this.smoothed = {};
    this.current = null;
    this.candidate = null;
  }

  update(scores: Scores, nowMs: number): DecisionResult {
    const a = this.options.emaAlpha;
    for (const id of SOUND_TYPE_IDS) {
      const v = scores[id];
      if (v === undefined) continue;
      const prev = this.smoothed[id];
      this.smoothed[id] = prev === undefined ? v : prev + a * (v - prev);
    }

    let leader: SoundTypeId | null = null;
    let best = -Infinity;
    for (const id of SOUND_TYPE_IDS) {
      const v = this.smoothed[id];
      if (v !== undefined && v > best) {
        best = v;
        leader = id;
      }
    }

    const previous = this.current;
    let changed = false;
    if (leader === null || leader === this.current) {
      this.candidate = null;
    } else {
      if (this.candidate !== leader) {
        this.candidate = leader;
        this.candidateSince = nowMs;
      }
      const need = this.options.enterMs[leader] ?? this.options.defaultEnterMs;
      if (nowMs - this.candidateSince >= need) {
        this.current = leader;
        this.candidate = null;
        changed = true;
      }
    }

    return { current: this.current, previous, changed, leader, smoothed: { ...this.smoothed } };
  }
}
