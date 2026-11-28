import { AudioTap, type TapMode } from './audio/capture';
import { createClassifier, type ClassifierEnv } from './classifiers/factory';
import type { Classifier } from './classifiers/types';
import { DecisionEngine } from './decision';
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

/** capture → classifier → decision → rate controller, plus state for the indicator. */
export class TempoPipeline {
  private video: HTMLMediaElement | null = null;
  private tap: AudioTap | null = null;
  private classifier: Classifier;
  private classifierReady = false;
  private readonly decision = new DecisionEngine();
  private readonly rate: RateController;
  private lastVersion = -1;
  private lastClassifierStatus: string | undefined;
  private zeroSamples = 0;
  private noAudio = false;
  private state: PipelineState;

  /** Called on every state change; `sample` is true when a new classifier result arrived. */
  onState: ((state: PipelineState, sample: boolean) => void) | null = null;

  constructor(
    private settings: Settings,
    private readonly workletUrl: string,
    private readonly env: ClassifierEnv,
  ) {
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
    }
    if (next.enabled && !prev.enabled) this.rate.manualOverride = false;
    if (!next.enabled && prev.enabled) this.rate.restoreBaseRate();
    else this.rate.reapply();
    this.emit(false);
  }

  private resetAnalysis(): void {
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

    this.classifier.process(pcm, { playbackRate: video.playbackRate });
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
