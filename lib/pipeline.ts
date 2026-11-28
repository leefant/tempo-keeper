import { AudioTap, type TapMode } from './audio/capture';
import { createClassifier, type ClassifierEnv } from './classifiers/factory';
import type { Classifier } from './classifiers/types';
import { HEURISTIC_PARAMS } from './classifiers/heuristic';
import type { ClassifierId } from './classifiers/registry';
import { DEFAULT_DECISION_OPTIONS, DecisionEngine } from './decision';
import { makeRow, Recorder, type RecordingFile, type RecordingStatus } from './recording';
import { RateController } from './rate-controller';
import type { Settings } from './settings-schema';
import type { Scores, SoundTypeId } from './sound-types';

export type PipelineStatus = 'waiting' | 'auto' | 'manual' | 'disabled' | 'noAudio' | 'loading' | 'error';

export interface PipelineState {
  status: PipelineStatus;
  current: SoundTypeId | null;
  smoothed: Scores;
  rate: number;
  classifierId: string;
  tapMode: TapMode | null;
  debug: Record<string, number | string>;
}

/** Seconds of digital silence while playing before we assume the audio can't be read. */
const NO_AUDIO_SEC = 5;

/** Where the current page is, for recording rows. Supplied by the content script. */
export type RecordingContext = () => { video: string; ad: boolean };

function enterMsFrom(settings: Settings): Record<string, number> {
  return Object.fromEntries(Object.entries(settings.delays).map(([id, sec]) => [id, sec * 1000]));
}

/** capture → classifier → decision → rate controller, plus state for the indicator. */
export class TempoPipeline {
  private video: HTMLMediaElement | null = null;
  private tap: AudioTap | null = null;
  private classifier: Classifier;
  private classifierReady = false;
  private readonly decision: DecisionEngine;
  private readonly rate: RateController;
  private lastVersion = -1;
  private lastClassifierStatus: string | undefined;
  private zeroSamples = 0;
  private noAudio = false;
  private state: PipelineState;

  // Recording mode: a second ("shadow") engine runs next to the main one, so that heuristic
  // features and YAMNet answers are available for the same moment.
  private readonly recorder = new Recorder();
  private recordingContext: RecordingContext = () => ({ video: '', ad: false });
  private shadow: Classifier | null = null;
  private shadowReady = false;
  private lastYamnetVersion = -1;

  /** Called on every state change; `sample` is true when a new classifier result arrived. */
  onState: ((state: PipelineState, sample: boolean) => void) | null = null;

  constructor(
    private settings: Settings,
    private readonly workletUrl: string,
    private readonly env: ClassifierEnv,
  ) {
    this.decision = new DecisionEngine({ ...DEFAULT_DECISION_OPTIONS, enterMs: enterMsFrom(settings) });
    this.rate = new RateController(() => this.settings);
    this.rate.onChange = () => this.emit(false);
    this.classifier = createClassifier(settings.classifierId, env);
    this.state = {
      status: 'waiting',
      current: null,
      smoothed: {},
      rate: 1,
      classifierId: this.classifier.id,
      tapMode: null,
      debug: {},
    };
  }

  get currentVideo(): HTMLMediaElement | null {
    return this.video;
  }

  async attach(video: HTMLMediaElement): Promise<void> {
    if (this.video === video) return;
    this.detach();
    this.video = video;
    this.rate.attach(video);
    this.resetAnalysis();
    const tap = new AudioTap(video, this.workletUrl, (pcm) => this.onPcm(pcm));
    this.tap = tap;
    this.emit(false);
    try {
      await tap.start();
    } catch (err) {
      console.error('[tempo-keeper] cannot tap audio', err);
      this.noAudio = true;
      this.emit(false);
      return;
    }
    if (this.tap !== tap) return;
    if (this.recorder.active) this.ensureShadow();
    await this.initClassifier();
    this.emit(false);
  }

  private async initClassifier(): Promise<void> {
    const c = this.classifier;
    this.classifierReady = false;
    await c.init(this.tap!.sampleRate);
    if (c === this.classifier) {
      this.classifierReady = true;
      this.emit(false);
    }
  }

  detach(): void {
    if (this.settings.enabled) this.rate.restoreBaseRate();
    this.tap?.stop();
    this.tap = null;
    this.rate.detach();
    this.video = null;
  }

  /** A new video started in the same <video> element (YouTube SPA navigation). */
  newVideo(): void {
    this.resetAnalysis();
    this.rate.newVideo();
  }

  updateSettings(next: Settings): void {
    const prev = this.settings;
    this.settings = next;
    if (next.classifierId !== prev.classifierId) {
      this.classifier.dispose();
      this.classifier = createClassifier(next.classifierId, this.env);
      this.resetAnalysis();
      if (this.tap) void this.initClassifier();
      if (this.recorder.active) this.ensureShadow();
    }
    if (JSON.stringify(next.delays) !== JSON.stringify(prev.delays)) this.decision.setEnterMs(enterMsFrom(next));
    if (next.enabled && !prev.enabled) this.rate.manualOverride = false;
    if (!next.enabled && prev.enabled) this.rate.restoreBaseRate();
    else this.rate.reapply();
    this.emit(false);
  }

  startRecording(context: RecordingContext): RecordingStatus {
    this.recordingContext = context;
    if (!this.recorder.active) this.recorder.start(performance.now());
    this.ensureShadow();
    return this.recordingStatus();
  }

  stopRecording(extensionVersion: string): RecordingFile {
    const file = this.recorder.stop({ extensionVersion, heuristicParams: HEURISTIC_PARAMS, createdAt: new Date() });
    this.shadow?.dispose();
    this.shadow = null;
    this.shadowReady = false;
    return file;
  }

  recordingStatus(): RecordingStatus {
    return this.recorder.status(performance.now());
  }

  /** Makes sure the engine that is not the main one runs as the shadow. */
  private ensureShadow(): void {
    const needed: ClassifierId = this.classifier.id === 'heuristic' ? 'yamnet' : 'heuristic';
    if (this.shadow?.id === needed) return;
    this.shadow?.dispose();
    const shadow = createClassifier(needed, this.env);
    this.shadow = shadow;
    this.shadowReady = false;
    this.lastYamnetVersion = -1;
    if (this.tap) {
      void shadow.init(this.tap.sampleRate).then(() => {
        if (this.shadow === shadow) this.shadowReady = true;
      });
    }
  }

  private engines(): { heuristic: Classifier; yamnet: Classifier } | null {
    if (!this.shadow || !this.shadowReady || !this.classifierReady) return null;
    const pair = [this.classifier, this.shadow];
    const heuristic = pair.find((c) => c.id === 'heuristic');
    const yamnet = pair.find((c) => c.id === 'yamnet');
    return heuristic && yamnet ? { heuristic, yamnet } : null;
  }

  private record(video: HTMLMediaElement): void {
    const e = this.engines();
    if (!e || e.yamnet.version === this.lastYamnetVersion) return;
    this.lastYamnetVersion = e.yamnet.version;
    const hScores = e.heuristic.getScores();
    if (!hScores || !e.yamnet.getScores()) return;
    const row = makeRow(
      { debug: e.heuristic.getDebug?.() ?? {}, scores: hScores },
      { debug: e.yamnet.getDebug?.() ?? {} },
      { t: video.currentTime, rate: video.playbackRate, ...this.recordingContext() },
    );
    if (row) this.recorder.add(row, performance.now());
  }

  private resetAnalysis(): void {
    this.shadow?.reset();
    this.lastYamnetVersion = -1;
    this.classifier.reset();
    this.decision.reset();
    this.rate.resetType();
    this.lastVersion = -1;
    this.zeroSamples = 0;
    this.noAudio = false;
  }

  private onPcm(pcm: Float32Array): void {
    const video = this.video;
    if (!video || !this.tap) return;
    this.trackDigitalSilence(pcm, video);
    if (video.paused || !this.classifierReady) return;
    const classifierStatus = this.classifier.getStatus?.();
    if (classifierStatus !== this.lastClassifierStatus) {
      this.lastClassifierStatus = classifierStatus;
      this.emit(false);
    }

    const ctx = { playbackRate: video.playbackRate };
    this.classifier.process(pcm, ctx);
    if (this.shadow && this.shadowReady) this.shadow.process(pcm, ctx);
    if (this.recorder.active) this.record(video);

    if (this.classifier.version === this.lastVersion) return;
    this.lastVersion = this.classifier.version;
    const scores = this.classifier.getScores();
    if (!scores) return;

    const result = this.decision.update(scores, performance.now());
    if (result.changed) this.rate.applyType(result.current, { rewind: true });
    this.emit(true);
  }

  private trackDigitalSilence(pcm: Float32Array, video: HTMLMediaElement): void {
    if (video.paused || video.muted) return;
    let peak = 0;
    for (let i = 0; i < pcm.length; i++) peak = Math.max(peak, Math.abs(pcm[i]));
    if (peak > 0) {
      this.zeroSamples = 0;
      if (this.noAudio) {
        this.noAudio = false;
        this.emit(false);
      }
    } else if (!this.noAudio && (this.zeroSamples += pcm.length) > NO_AUDIO_SEC * this.tap!.sampleRate) {
      this.noAudio = true;
      this.emit(false);
    }
  }

  private emit(sample: boolean): void {
    const s = this.settings;
    let status: PipelineStatus;
    if (!s.enabled) status = 'disabled';
    else if (this.noAudio) status = 'noAudio';
    else if (this.classifier.getStatus?.() === 'error') status = 'error';
    else if (this.classifier.getStatus?.() === 'loading') status = 'loading';
    else if (this.rate.manualOverride) status = 'manual';
    else if (this.decision.currentType === null) status = 'waiting';
    else status = 'auto';

    this.state = {
      status,
      current: this.decision.currentType,
      smoothed: this.decision.lastSmoothed,
      rate: this.rate.rate,
      classifierId: this.classifier.id,
      tapMode: this.tap?.mode ?? null,
      debug: this.classifier.getDebug?.() ?? {},
    };
    this.onState?.(this.state, sample);
  }
}
