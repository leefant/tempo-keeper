/**
 * Streaming downsampler: windowed-sinc low-pass (anti-aliasing) followed by linear interpolation.
 * Good enough for feeding 16 kHz models from 44.1/48 kHz audio.
 */
export class Resampler {
  private readonly ratio: number;
  private readonly taps: Float32Array;
  /** Double-length ring buffer: each sample is written twice so the window is always contiguous. */
  private readonly history: Float32Array;
  private head = 0;
  private pos = 0; // fractional read position in the filtered stream, relative to `prev`
  private prev = 0;
  private hasPrev = false;

  constructor(readonly inRate: number, readonly outRate: number, numTaps = 63) {
    if (outRate > inRate) throw new Error('Resampler only downsamples');
    this.ratio = inRate / outRate;
    const cutoff = (0.45 * outRate) / inRate; // normalised to the input rate, below output Nyquist
    const m = numTaps - 1;
    this.taps = new Float32Array(numTaps);
    let sum = 0;
    for (let i = 0; i < numTaps; i++) {
      const x = i - m / 2;
      const sinc = x === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * x) / (Math.PI * x);
      const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / m) + 0.08 * Math.cos((4 * Math.PI * i) / m); // Blackman
      this.taps[i] = sinc * w;
      sum += this.taps[i];
    }
    for (let i = 0; i < numTaps; i++) this.taps[i] /= sum;
    this.history = new Float32Array(numTaps * 2);
  }

  reset(): void {
    this.history.fill(0);
    this.head = 0;
    this.pos = 0;
    this.hasPrev = false;
  }

  process(input: Float32Array): Float32Array {
    const out: number[] = [];
    const h = this.history;
    const taps = this.taps;
    const n = taps.length;
    for (let i = 0; i < input.length; i++) {
      h[this.head] = h[this.head + n] = input[i];
      this.head = (this.head + 1) % n;
      // Oldest sample is at `head`, newest at `head + n - 1`.
      let y = 0;
      for (let k = 0; k < n; k++) y += h[this.head + k] * taps[k];
      if (!this.hasPrev) {
        this.prev = y;
        this.hasPrev = true;
        continue;
      }
      // Emit every output sample whose position falls between prev (0) and y (1).
      while (this.pos <= 1) {
        out.push(this.prev + (y - this.prev) * this.pos);
        this.pos += this.ratio;
      }
      this.pos -= 1;
      this.prev = y;
    }
    return Float32Array.from(out);
  }
}
