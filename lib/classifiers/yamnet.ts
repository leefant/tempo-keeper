import { Resampler } from '../dsp/resample';
import { loadYamnet, predictScores, YAMNET_SAMPLE_RATE, type YamnetModel } from '../ml/yamnet-model';
import { SOUND_TYPES, type Scores, type SoundTypeId } from '../sound-types';
import type { Classifier, ClassifierContext, ClassifierStatus } from './types';
import { expandRanges, YAMNET_TYPE_CLASSES } from './yamnet-classes';

export const YAMNET_PARAMS = {
  /** One YAMNet patch: 0.96 s of frames + 25 ms window = 15600 samples at 16 kHz. */
  windowSamples: 15600,
  /** Run inference every 0.48 s of new audio (YAMNet's own hop). */
  hopSamples: 7680,
};

/** AI classifier: Google's YAMNet (AudioSet, 521 classes) running in TensorFlow.js. */
export class YamnetClassifier implements Classifier {
  readonly id = 'yamnet';
  version = 0;

  private status: ClassifierStatus = 'loading';
  private yamnet: YamnetModel | null = null;
  private resampler: Resampler | null = null;
  private readonly window = new Float32Array(YAMNET_PARAMS.windowSamples);
  private filled = 0;
  private sinceLast = 0;
  private busy = false;
  private generation = 0;
  private scores: Scores | null = null;
  private debug: Record<string, number | string> = {};
  private readonly classIndex = Object.fromEntries(
    SOUND_TYPES.map((t) => [t.id, expandRanges(YAMNET_TYPE_CLASSES[t.id])]),
  ) as Record<SoundTypeId, number[]>;

  constructor(private readonly opts: { modelUrl: string }) {}

  async init(sampleRate: number): Promise<void> {
    this.resampler = new Resampler(sampleRate, YAMNET_SAMPLE_RATE);
    this.reset();
    try {
      this.yamnet = await loadYamnet(this.opts.modelUrl);
      this.status = 'ready';
      this.debug = { backend: this.yamnet.backend };
    } catch (err) {
      console.error('[tempo-keeper] failed to load YAMNet', err);
      this.status = 'error';
      this.debug = { error: String((err as Error)?.message ?? err) };
    }
  }

  getStatus(): ClassifierStatus {
    return this.status;
  }

  process(pcm: Float32Array, _ctx: ClassifierContext): void {
    if (!this.yamnet || !this.resampler) return;
    const samples = this.resampler.process(pcm);
    const w = this.window;
    const n = w.length;
    if (samples.length >= n) {
      w.set(samples.subarray(samples.length - n));
      this.filled = n;
    } else {
      const overflow = Math.max(0, this.filled + samples.length - n);
      if (overflow > 0) {
        w.copyWithin(0, overflow, this.filled);
        this.filled -= overflow;
      }
      w.set(samples, this.filled);
      this.filled += samples.length;
    }
    this.sinceLast += samples.length;
    if (this.filled === n && this.sinceLast >= YAMNET_PARAMS.hopSamples && !this.busy) {
      this.sinceLast = 0;
      void this.infer(w.slice());
    }
  }

  getScores(): Scores | null {
    return this.scores;
  }

  getDebug(): Record<string, number | string> {
    return this.debug;
  }

  reset(): void {
    this.generation++;
    this.filled = 0;
    this.sinceLast = 0;
    this.scores = null;
    this.resampler?.reset();
  }

  dispose(): void {
    this.generation++;
    this.yamnet = null; // the model itself is cached per page and reused
  }

  private async infer(waveform: Float32Array): Promise<void> {
    const yamnet = this.yamnet;
    if (!yamnet) return;
    const gen = this.generation;
    this.busy = true;
    const t0 = performance.now();
    try {
      const classScores = await predictScores(yamnet.model, waveform);
      if (gen !== this.generation) return; // reset happened meanwhile (new video)
      this.applyScores(classScores, yamnet, performance.now() - t0);
    } catch (err) {
      console.error('[tempo-keeper] YAMNet inference failed', err);
      this.status = 'error';
      this.debug = { error: String((err as Error)?.message ?? err) };
    } finally {
      this.busy = false;
    }
  }

  private applyScores(classScores: Float32Array, yamnet: YamnetModel, ms: number): void {
    const raw = {} as Record<SoundTypeId, number>;
    let sum = 0;
    for (const t of SOUND_TYPES) {
      let best = 0;
      for (const i of this.classIndex[t.id]) best = Math.max(best, classScores[i]);
      raw[t.id] = best;
      sum += best;
    }
    const scores: Scores = {};
    for (const t of SOUND_TYPES) scores[t.id] = sum > 1e-6 ? raw[t.id] / sum : 1 / SOUND_TYPES.length;

    let top = 0;
    for (let i = 1; i < classScores.length; i++) if (classScores[i] > classScores[top]) top = i;

    this.scores = scores;
    this.debug = {
      top: yamnet.classNames[top] ?? String(top),
      topP: classScores[top],
      speech: raw.speech,
      music: raw.music,
      silence: raw.silence,
      ms,
      backend: yamnet.backend,
    };
    this.version++;
  }
}
