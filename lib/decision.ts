import { SOUND_TYPES, SOUND_TYPE_IDS, type Scores, type SoundTypeId } from './sound-types';

export interface DecisionOptions {
  /**
   * Time constant of the score smoothing, ms (0 = no smoothing). Time-based, so a classifier
   * that updates rarely (YAMNet, every ~0.5 s) is not smoothed more than a frequent one.
   */
  emaTauMs: number;
  /** How long a type must lead before it is accepted, per type, ms. */
  enterMs: Partial<Record<SoundTypeId, number>>;
  defaultEnterMs: number;
}

export const DEFAULT_DECISION_OPTIONS: DecisionOptions = {
  emaTauMs: 250,
  enterMs: Object.fromEntries(SOUND_TYPES.map((t) => [t.id, t.defaultDelaySec * 1000])),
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
  private lastUpdateMs: number | null = null;

  constructor(private options: DecisionOptions = DEFAULT_DECISION_OPTIONS) {}

  /** Changes the switching delays on the fly; a pending candidate is measured against the new ones. */
  setEnterMs(enterMs: DecisionOptions['enterMs']): void {
    this.options = { ...this.options, enterMs };
  }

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
    this.lastUpdateMs = null;
  }

  update(scores: Scores, nowMs: number): DecisionResult {
    const dt = this.lastUpdateMs === null ? Infinity : Math.max(0, nowMs - this.lastUpdateMs);
    this.lastUpdateMs = nowMs;
    const tau = this.options.emaTauMs;
    const a = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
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
