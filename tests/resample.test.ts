import { describe, expect, it } from 'vitest';
import { Resampler } from '@/lib/dsp/resample';
import { FFT } from '@/lib/dsp/fft';

function sine(freq: number, sec: number, sr: number): Float32Array {
  const out = new Float32Array(Math.round(sec * sr));
  for (let i = 0; i < out.length; i++) out[i] = Math.sin((2 * Math.PI * freq * i) / sr);
  return out;
}

function peakHz(x: Float32Array, sr: number): { hz: number; mag: number } {
  const n = 4096;
  const fft = new FFT(n);
  const re = Float32Array.from(x.subarray(x.length - n));
  const im = new Float32Array(n);
  fft.transform(re, im);
  let best = 1;
  for (let k = 1; k < n / 2; k++) if (Math.hypot(re[k], im[k]) > Math.hypot(re[best], im[best])) best = k;
  return { hz: (best * sr) / n, mag: Math.hypot(re[best], im[best]) / (n / 2) };
}

describe('Resampler', () => {
  for (const inRate of [44100, 48000]) {
    it(`converts ${inRate} Hz to 16 kHz with the right length and pitch`, () => {
      const r = new Resampler(inRate, 16000);
      const input = sine(1000, 1, inRate);
      // Feed in uneven chunks like the audio worklet does.
      const parts: Float32Array[] = [];
      for (let i = 0; i < input.length; i += 1500) parts.push(r.process(input.subarray(i, i + 1500)));
      const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
      let o = 0;
      for (const p of parts) (out.set(p, o), (o += p.length));
      expect(Math.abs(out.length - 16000)).toBeLessThan(3);
      const { hz, mag } = peakHz(out, 16000);
      expect(Math.abs(hz - 1000)).toBeLessThan(8);
      expect(mag).toBeGreaterThan(0.8);
    });
  }

  it('suppresses content above the output Nyquist frequency (anti-aliasing)', () => {
    const r = new Resampler(48000, 16000);
    const out = r.process(sine(12000, 1, 48000)); // would alias to 4 kHz
    let sq = 0;
    for (let i = 200; i < out.length; i++) sq += out[i] * out[i];
    expect(Math.sqrt(sq / (out.length - 200))).toBeLessThan(0.01);
  });
});
