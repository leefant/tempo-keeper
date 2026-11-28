import type { Scores } from '../sound-types';
import { FrameAnalyzer, Framer, type FrameFeatures } from '../dsp/features';
import type { Classifier, ClassifierContext } from './types';

/**
 * Tunable constants. Normalisation centres/scales are rough boundaries between typical
 * speech and music values; weights say how much each feature votes for "speech".
 */
export const HEURISTIC_PARAMS = {
  frameSize: 1024,
  hop: 512,
  windowSec: 1.5,
  evalEverySec: 0.25,
  /** Syllable-rate modulation band at 1x speed, Hz (scaled by playbackRate). */
  modBandHz: [2.5, 7] as [number, number],
  features: {
    lowEnergyRatio: { center: 0.2344, scale: 0.0631, weight: 0.862 },
    hzcrr: { center: 0.1617, scale: 0.0227, weight: 0.162 },
    modulation4Hz: { center: 0.369, scale: 0.0488, weight: 0.237 },
    fluxCv: { center: 0.3321, scale: 0.0551, weight: 0.502 },
  },
  bias: -0.382,
  /** Window is silence when its RMS is below this fraction of the long-term loudness... */
  silenceRelative: 0.08,
  /** ...or below this absolute level (≈ -66 dBFS). */
  silenceAbsolute: 5e-4,
  /** Time constant of the long-term loudness tracker, s. */
  loudnessTauSec: 20,
};

type FeatureName = keyof typeof HEURISTIC_PARAMS.features;

const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

/** Classic speech/music discrimination features (Scheirer & Slaney style), no ML. */
export class HeuristicClassifier implements Classifier {
  readonly id = 'heuristic';
  version = 0;

  private analyzer!: FrameAnalyzer;
  private framer!: Framer;
  private sampleRate = 48000;
  private history: FrameFeatures[] = [];
  private windowFrames = 0;
  private evalEveryFrames = 0;
  private framesSinceEval = 0;
  private playbackRate = 1;
  private longTermRms = 0;
  private scores: Scores | null = null;
  private debug: Record<string, number> = {};

  constructor(private readonly params = HEURISTIC_PARAMS) {}

  async init(sampleRate: number): Promise<void> {
    const p = this.params;
    this.sampleRate = sampleRate;
    this.analyzer = new FrameAnalyzer(p.frameSize, sampleRate);
    this.framer = new Framer(p.frameSize, p.hop, (f) => this.onFrame(f));
    const frameRate = sampleRate / p.hop;
    this.windowFrames = Math.round(p.windowSec * frameRate);
    this.evalEveryFrames = Math.max(1, Math.round(p.evalEverySec * frameRate));
    this.reset();
  }

  process(pcm: Float32Array, ctx: ClassifierContext): void {
    this.playbackRate = ctx.playbackRate > 0 ? ctx.playbackRate : 1;
    this.framer.push(pcm);
  }

  getScores(): Scores | null {
    return this.scores;
  }

  getDebug(): Record<string, number> {
    return this.debug;
  }

  reset(): void {
    this.history = [];
    this.framesSinceEval = 0;
    this.scores = null;
    this.longTermRms = 0;
    this.debug = {};
    this.framer?.reset();
    this.analyzer?.reset();
  }

  dispose(): void {
    this.history = [];
  }

  private onFrame(frame: Float32Array): void {
    this.history.push(this.analyzer.analyze(frame));
    if (this.history.length > this.windowFrames) this.history.shift();
    if (++this.framesSinceEval >= this.evalEveryFrames && this.history.length >= this.windowFrames) {
      this.framesSinceEval = 0;
      this.evaluate();
    }
  }

  private evaluate(): void {
    const p = this.params;
    const h = this.history;
    const n = h.length;

    let rmsSum = 0;
    let rmsSqSum = 0;
    let zcrSum = 0;
    for (const f of h) {
      rmsSum += f.rms;
      rmsSqSum += f.rms * f.rms;
      zcrSum += f.zcr;
    }
    const meanRms = rmsSum / n;
    const windowRms = Math.sqrt(rmsSqSum / n);
    const meanZcr = zcrSum / n;

    // --- silence, relative to long-term loudness (the YouTube volume slider affects the level) ---
    const evalDt = p.evalEverySec;
    const relative = this.longTermRms > 0 ? windowRms / this.longTermRms : 1;
    const isQuiet = windowRms < p.silenceAbsolute || relative < p.silenceRelative;
    if (!isQuiet) {
      if (this.longTermRms === 0) this.longTermRms = windowRms;
      const a = 1 - Math.exp(-evalDt / p.loudnessTauSec);
      this.longTermRms += a * (windowRms - this.longTermRms);
    }
    const silence = Math.max(
      sigmoid((Math.log10(p.silenceAbsolute) - Math.log10(windowRms + 1e-9)) * 6),
      sigmoid((Math.log10(p.silenceRelative) - Math.log10(relative + 1e-9)) * 6),
    );

    // --- low-energy ratio: share of frames quieter than half the mean (pauses between words) ---
    let low = 0;
    let highZcr = 0;
    for (const f of h) {
      if (f.rms < 0.5 * meanRms) low++;
      if (f.zcr > 1.5 * meanZcr) highZcr++;
    }
    const lowEnergyRatio = low / n;
    // --- high zero-crossing-rate ratio: alternation of voiced / unvoiced sounds ---
    const hzcrr = highZcr / n;

    // --- syllabic modulation: energy envelope spectrum around 4 Hz (scaled by playback rate) ---
    const modulation4Hz = this.modulationRatio(h, p.modBandHz[0] * this.playbackRate, p.modBandHz[1] * this.playbackRate);

    // --- spectral flux variability: speech changes spectrum in bursts ---
    let fluxSum = 0;
    let fluxSq = 0;
    for (const f of h) {
      fluxSum += f.flux;
      fluxSq += f.flux * f.flux;
    }
    const fluxMean = fluxSum / n;
    const fluxStd = Math.sqrt(Math.max(0, fluxSq / n - fluxMean * fluxMean));
    const fluxCv = fluxMean > 1e-9 ? fluxStd / fluxMean : 0;

    const values: Record<FeatureName, number> = { lowEnergyRatio, hzcrr, modulation4Hz, fluxCv };
    let z = p.bias;
    for (const name of Object.keys(p.features) as FeatureName[]) {
      const cfg = p.features[name];
      z += cfg.weight * Math.max(-3, Math.min(3, (values[name] - cfg.center) / cfg.scale));
    }
    const speechGivenSound = sigmoid(z);

    this.scores = {
      silence,
      speech: (1 - silence) * speechGivenSound,
      music: (1 - silence) * (1 - speechGivenSound),
    };
    this.debug = {
      dBFS: 20 * Math.log10(windowRms + 1e-9),
      rel: relative,
      ler: lowEnergyRatio,
      hzcrr,
      mod4: modulation4Hz,
      fluxCv,
      z,
    };
    this.version++;
  }

  /** Share of envelope modulation power (excluding DC) that falls into [lo, hi] Hz. */
  private modulationRatio(h: FrameFeatures[], lo: number, hi: number): number {
    const n = h.length;
    const frameRate = this.sampleRate / this.params.hop;
    let mean = 0;
    for (const f of h) mean += f.rms;
    mean /= n;
    let inBand = 0;
    let total = 0;
    for (let k = 1; k <= n / 2; k++) {
      const freq = (k * frameRate) / n;
      let re = 0;
      let im = 0;
      for (let i = 0; i < n; i++) {
        const x = h[i].rms - mean;
        const ang = (-2 * Math.PI * k * i) / n;
        re += x * Math.cos(ang);
        im += x * Math.sin(ang);
      }
      const pw = re * re + im * im;
      total += pw;
      if (freq >= lo && freq <= hi) inBand += pw;
    }
    return total > 0 ? inBand / total : 0;
  }
}
