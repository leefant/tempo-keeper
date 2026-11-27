import { describe, expect, it } from 'vitest';
import { FFT } from '@/lib/dsp/fft';

describe('FFT', () => {
  it('finds the peak of a sine at the right bin', () => {
    const n = 1024;
    const fft = new FFT(n);
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    const bin = 37;
    for (let i = 0; i < n; i++) re[i] = Math.sin((2 * Math.PI * bin * i) / n);
    fft.transform(re, im);
    let best = 0;
    for (let k = 1; k < n / 2; k++) if (Math.hypot(re[k], im[k]) > Math.hypot(re[best], im[best])) best = k;
    expect(best).toBe(bin);
    expect(Math.hypot(re[bin], im[bin])).toBeCloseTo(n / 2, 0);
  });

  it('rejects non power-of-two sizes', () => {
    expect(() => new FFT(1000)).toThrow();
  });
});
