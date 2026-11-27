/** Synthetic test signals. Deterministic PRNG so tests are stable. */
export const SR = 44100;

export function rng(seed = 1): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** Sustained harmonic chord with slow swell: "music". */
export function musicLike(sec: number, sr = SR): Float32Array {
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  const notes = [220, 277.18, 329.63, 440];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const noteIdx = Math.floor(t / 2) % 4; // chord changes every 2 s
    let s = 0;
    for (let k = 0; k < notes.length; k++) {
      const f = notes[(k + noteIdx) % 4] * (1 + 0.003 * Math.sin(2 * Math.PI * 5 * t));
      for (let hrm = 1; hrm <= 4; hrm++) s += Math.sin(2 * Math.PI * f * hrm * t) / (hrm * 4);
    }
    out[i] = 0.25 * s * (0.8 + 0.2 * Math.sin(2 * Math.PI * 0.3 * t));
  }
  return out;
}

/**
 * "Speech": ~4 syllables/s (scaled by `rate`), alternating voiced (harmonic, gliding pitch)
 * and unvoiced (noise) segments, with short pauses between words.
 */
export function speechLike(sec: number, rate = 1, sr = SR, seed = 7): Float32Array {
  const rand = rng(seed);
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  const sylLen = 0.25 / rate;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const syl = Math.floor(t / sylLen);
    const pos = (t % sylLen) / sylLen;
    const wordPause = syl % 5 === 4; // every 5th syllable slot is a pause
    const env = wordPause ? 0 : Math.sin(Math.PI * pos) ** 2;
    const unvoiced = pos < 0.25 && syl % 2 === 0;
    const f0 = 120 + 30 * Math.sin(2 * Math.PI * 0.7 * t * rate) + 20 * pos;
    phase += (2 * Math.PI * f0) / sr;
    let s: number;
    if (unvoiced) s = (rand() * 2 - 1) * 0.6;
    else {
      s = 0;
      for (let hrm = 1; hrm <= 8; hrm++) s += Math.sin(phase * hrm) / hrm;
      s *= 0.35;
    }
    out[i] = env * s + (rand() * 2 - 1) * 1e-4;
  }
  return out;
}

export function silence(sec: number, sr = SR): Float32Array {
  const rand = rng(3);
  const out = new Float32Array(Math.round(sec * sr));
  for (let i = 0; i < out.length; i++) out[i] = (rand() * 2 - 1) * 1e-5;
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}
