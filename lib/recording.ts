/**
 * Recording mode: while a video plays, stores the heuristic's features next to YAMNet's answer
 * for the same moment. The file is used by scripts/fit-heuristic.mjs to tune the heuristic,
 * with YAMNet acting as the "teacher". Only numbers are stored, never audio.
 */

export const RECORDING_FORMAT = 'tempo-keeper-recording';
export const RECORDING_VERSION = 1;

export interface HeuristicSnapshot {
  ler: number;
  hzcrr: number;
  mod4: number;
  fluxCv: number;
  dBFS: number;
  rel: number;
  /** Logistic input of the heuristic; > 0 means "speech" with the current weights. */
  z: number;
  speech: number;
  music: number;
  silence: number;
}

export interface YamnetSnapshot {
  /** Best raw score among the classes mapped to each type (not normalised). */
  speech: number;
  music: number;
  silence: number;
  top: string;
  topP: number;
}

export interface RecordingRow {
  /** Video time, s */
  t: number;
  /** Time since the recording started, ms */
  ms: number;
  rate: number;
  video: string;
  /** An ad was playing (excluded when fitting). */
  ad: boolean;
  h: HeuristicSnapshot;
  y: YamnetSnapshot;
}

export interface RecordingFile {
  format: typeof RECORDING_FORMAT;
  version: typeof RECORDING_VERSION;
  createdAt: string;
  extensionVersion: string;
  /** HEURISTIC_PARAMS at recording time, so the fit can compare against them. */
  heuristicParams: unknown;
  rows: RecordingRow[];
}

export interface RecordingStatus {
  active: boolean;
  samples: number;
  videos: number;
  seconds: number;
}

export class Recorder {
  private rows: RecordingRow[] = [];
  private startedAt = 0;
  private readonly videos = new Set<string>();
  active = false;

  start(nowMs: number): void {
    this.rows = [];
    this.videos.clear();
    this.startedAt = nowMs;
    this.active = true;
  }

  add(row: Omit<RecordingRow, 'ms'>, nowMs: number): void {
    if (!this.active) return;
    this.rows.push({ ...row, ms: Math.round(nowMs - this.startedAt) });
    if (row.video) this.videos.add(row.video);
  }

  status(nowMs: number): RecordingStatus {
    return {
      active: this.active,
      samples: this.rows.length,
      videos: this.videos.size,
      seconds: this.active ? Math.round((nowMs - this.startedAt) / 1000) : 0,
    };
  }

  stop(meta: { extensionVersion: string; heuristicParams: unknown; createdAt: Date }): RecordingFile {
    this.active = false;
    const file: RecordingFile = {
      format: RECORDING_FORMAT,
      version: RECORDING_VERSION,
      createdAt: meta.createdAt.toISOString(),
      extensionVersion: meta.extensionVersion,
      heuristicParams: meta.heuristicParams,
      rows: this.rows,
    };
    this.rows = [];
    this.videos.clear();
    return file;
  }
}

export function recordingFileName(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `tempo-keeper-recording-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}.json`;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);

/** Builds a row from the two classifiers' debug output and scores. */
export function makeRow(
  heuristic: { debug: Record<string, number | string>; scores: Partial<Record<'speech' | 'music' | 'silence', number>> },
  yamnet: { debug: Record<string, number | string> },
  ctx: { t: number; rate: number; video: string; ad: boolean },
): Omit<RecordingRow, 'ms'> | null {
  const hd = heuristic.debug;
  const yd = yamnet.debug;
  const h: HeuristicSnapshot = {
    ler: num(hd.ler),
    hzcrr: num(hd.hzcrr),
    mod4: num(hd.mod4),
    fluxCv: num(hd.fluxCv),
    dBFS: num(hd.dBFS),
    rel: num(hd.rel),
    z: num(hd.z),
    speech: num(heuristic.scores.speech),
    music: num(heuristic.scores.music),
    silence: num(heuristic.scores.silence),
  };
  const y: YamnetSnapshot = {
    speech: num(yd.speech),
    music: num(yd.music),
    silence: num(yd.silence),
    top: typeof yd.top === 'string' ? yd.top : '',
    topP: num(yd.topP),
  };
  if ([...Object.values(h), y.speech, y.music, y.silence].some(Number.isNaN)) return null;
  const round = (v: number) => Math.round(v * 10000) / 10000;
  for (const k of Object.keys(h) as (keyof HeuristicSnapshot)[]) h[k] = round(h[k]);
  y.speech = round(y.speech);
  y.music = round(y.music);
  y.silence = round(y.silence);
  y.topP = round(y.topP);
  return { t: Math.round(ctx.t * 100) / 100, rate: ctx.rate, video: ctx.video, ad: ctx.ad, h, y };
}
