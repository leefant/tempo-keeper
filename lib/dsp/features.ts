import { FFT } from './fft';

/** Short-time features of one analysis frame. */
export interface FrameFeatures {
  /** Root mean square amplitude, 0..1 */
  rms: number;
  /** Zero-crossing rate: crossings per sample, 0..1 */
  zcr: number;
  /** Spectral centroid, Hz */
  centroid: number;
  /** Spectral flux vs the previous frame (on L1-normalised magnitude spectra), 0..2 */
  flux: number;
  /** Spectral flatness (geometric / arithmetic mean of power), 0..1; 1 = noise, ~0 = tonal */
  flatness: number;
}

/** Computes FrameFeatures for consecutive frames of a fixed size. Keeps state for flux. */
export class FrameAnalyzer {
  private readonly fft: FFT;
  private readonly window: Float32Array;
  private readonly re: Float32Array;
  private readonly im: Float32Array;
  private readonly mag: Float32Array;
  private readonly prevMag: Float32Array;
  private hasPrev = false;
  private readonly binHz: number;
  private readonly minBin: number;
  private readonly maxBin: number;

  constructor(readonly frameSize: number, readonly sampleRate: number) {
    this.fft = new FFT(frameSize);
    this.window = new Float32Array(frameSize);
    for (let i = 0; i < frameSize; i++) this.window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frameSize - 1));
    this.re = new Float32Array(frameSize);
    this.im = new Float32Array(frameSize);
    this.mag = new Float32Array(frameSize / 2);
    this.prevMag = new Float32Array(frameSize / 2);
    this.binHz = sampleRate / frameSize;
    // Ignore DC/rumble and the very top of the spectrum for spectral shape features.
    this.minBin = Math.max(1, Math.round(60 / this.binHz));
    this.maxBin = Math.min(frameSize / 2 - 1, Math.round(10000 / this.binHz));
  }

  reset(): void {
    this.hasPrev = false;
  }

  analyze(frame: Float32Array): FrameFeatures {
    const n = this.frameSize;
    let sumSq = 0;
    let crossings = 0;
    for (let i = 0; i < n; i++) {
      const x = frame[i];
      sumSq += x * x;
      if (i > 0 && (x >= 0) !== (frame[i - 1] >= 0)) crossings++;
      this.re[i] = x * this.window[i];
      this.im[i] = 0;
    }
    const rms = Math.sqrt(sumSq / n);
    const zcr = crossings / (n - 1);

    this.fft.transform(this.re, this.im);

    let magSum = 0;
    let weighted = 0;
    let logPowerSum = 0;
    let powerSum = 0;
    const eps = 1e-12;
    for (let k = this.minBin; k <= this.maxBin; k++) {
      const m = Math.hypot(this.re[k], this.im[k]);
      this.mag[k] = m;
      magSum += m;
      weighted += m * k * this.binHz;
      const p = m * m + eps;
      logPowerSum += Math.log(p);
      powerSum += p;
    }
    const bins = this.maxBin - this.minBin + 1;
    const centroid = magSum > 0 ? weighted / magSum : 0;
    const flatness = Math.exp(logPowerSum / bins) / (powerSum / bins);

    let flux = 0;
    if (magSum > 0) {
      for (let k = this.minBin; k <= this.maxBin; k++) this.mag[k] /= magSum;
      if (this.hasPrev) {
        for (let k = this.minBin; k <= this.maxBin; k++) flux += Math.abs(this.mag[k] - this.prevMag[k]);
      }
      this.prevMag.set(this.mag);
      this.hasPrev = true;
    } else {
      this.hasPrev = false;
    }

    return { rms, zcr, centroid, flux, flatness };
  }
}

/** Slices a continuous sample stream into overlapping frames. */
export class Framer {
  private readonly buf: Float32Array;
  private filled = 0;

  constructor(readonly frameSize: number, readonly hop: number, private readonly onFrame: (frame: Float32Array) => void) {
    this.buf = new Float32Array(frameSize);
  }

  push(samples: Float32Array): void {
    let i = 0;
    while (i < samples.length) {
      const take = Math.min(this.frameSize - this.filled, samples.length - i);
      this.buf.set(samples.subarray(i, i + take), this.filled);
      this.filled += take;
      i += take;
      if (this.filled === this.frameSize) {
        this.onFrame(this.buf);
        this.buf.copyWithin(0, this.hop);
        this.filled = this.frameSize - this.hop;
      }
    }
  }

  reset(): void {
    this.filled = 0;
  }
}
