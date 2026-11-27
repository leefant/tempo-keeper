import { describe, expect, it } from 'vitest';
import { HeuristicClassifier } from '@/lib/classifiers/heuristic';
import type { Scores } from '@/lib/sound-types';
import { SR, concat, musicLike, silence, speechLike } from './signals';

async function classify(signal: Float32Array, playbackRate = 1): Promise<{ last: Scores; debug: Record<string, number> }> {
  const c = new HeuristicClassifier();
  await c.init(SR);
  for (let i = 0; i < signal.length; i += 2048) c.process(signal.subarray(i, i + 2048), { playbackRate });
  return { last: c.getScores()!, debug: c.getDebug() };
}

const top = (s: Scores) => Object.entries(s).sort((a, b) => b[1]! - a[1]!)[0][0];

describe('HeuristicClassifier', () => {
  it('returns null before a full window was seen', async () => {
    const c = new HeuristicClassifier();
    await c.init(SR);
    c.process(speechLike(0.5), { playbackRate: 1 });
    expect(c.getScores()).toBeNull();
  });

  it('classifies a sustained harmonic chord as music', async () => {
    const { last, debug } = await classify(musicLike(4));
    expect(top(last), JSON.stringify(debug)).toBe('music');
  });

  it('classifies syllabic modulated voice-like signal as speech', async () => {
    const { last, debug } = await classify(speechLike(4));
    expect(top(last), JSON.stringify(debug)).toBe('speech');
  });

  it('compensates playback rate: speech at 2x is still speech', async () => {
    const { last, debug } = await classify(speechLike(4, 2), 2);
    expect(top(last), JSON.stringify(debug)).toBe('speech');
  });

  it('detects silence after sound', async () => {
    const { last, debug } = await classify(concat(musicLike(3), silence(2.5)));
    expect(top(last), JSON.stringify(debug)).toBe('silence');
  });

  it('scores sum to ~1', async () => {
    const { last } = await classify(speechLike(3));
    const sum = Object.values(last).reduce((a, b) => a + b!, 0);
    expect(sum).toBeCloseTo(1, 5);
  });
});
