import { describe, expect, it } from 'vitest';
import { DecisionEngine } from '@/lib/decision';

const speech = { speech: 0.9, music: 0.1, silence: 0 };
const music = { speech: 0.1, music: 0.9, silence: 0 };

function run(engine: DecisionEngine, scores: typeof speech, fromMs: number, toMs: number, stepMs = 250) {
  let last = engine.update(scores, fromMs);
  for (let t = fromMs + stepMs; t <= toMs; t += stepMs) last = engine.update(scores, t);
  return last;
}

describe('DecisionEngine', () => {
  it('needs the type to lead for enterMs before accepting it', () => {
    const e = new DecisionEngine({ emaTauMs: 0, enterMs: { speech: 1000 }, defaultEnterMs: 500 });
    expect(e.update(speech, 0).current).toBeNull();
    expect(e.update(speech, 750).current).toBeNull();
    const r = e.update(speech, 1000);
    expect(r.current).toBe('speech');
    expect(r.changed).toBe(true);
  });

  it('switches to music faster than back to speech (asymmetric)', () => {
    const e = new DecisionEngine({ emaTauMs: 0, enterMs: { music: 500, speech: 2000 }, defaultEnterMs: 1000 });
    run(e, speech, 0, 2500);
    expect(e.currentType).toBe('speech');
    run(e, music, 3000, 3500);
    expect(e.currentType).toBe('music');
    run(e, speech, 4000, 5500);
    expect(e.currentType).toBe('music');
    run(e, speech, 5750, 6000);
    expect(e.currentType).toBe('speech');
  });

  it('ignores short blips', () => {
    const e = new DecisionEngine({ emaTauMs: 0, enterMs: { music: 600, speech: 600 }, defaultEnterMs: 600 });
    run(e, speech, 0, 1000);
    e.update(music, 1250);
    e.update(speech, 1500);
    run(e, speech, 1750, 3000);
    expect(e.currentType).toBe('speech');
  });

  it('smooths scores by time, not by number of updates', () => {
    const tau = 250;
    const e = new DecisionEngine({ emaTauMs: tau, enterMs: {}, defaultEnterMs: 0 });
    e.update({ speech: 1, music: 0 }, 0);
    // One update after tau·ln2 ms moves the score halfway...
    const r = e.update({ speech: 0, music: 1 }, tau * Math.LN2);
    expect(r.smoothed.speech).toBeCloseTo(0.5);
    // ...and so do two updates over the same time.
    const e2 = new DecisionEngine({ emaTauMs: tau, enterMs: {}, defaultEnterMs: 0 });
    e2.update({ speech: 1, music: 0 }, 0);
    e2.update({ speech: 0, music: 1 }, (tau * Math.LN2) / 2);
    expect(e2.update({ speech: 0, music: 1 }, tau * Math.LN2).smoothed.speech).toBeCloseTo(0.5);
  });

  it('applies new switching delays on the fly', () => {
    const e = new DecisionEngine({ emaTauMs: 0, enterMs: { speech: 2000 }, defaultEnterMs: 2000 });
    e.update(speech, 0);
    expect(e.update(speech, 500).current).toBeNull();
    e.setEnterMs({ speech: 500 });
    expect(e.update(speech, 750).current).toBe('speech');
  });
});
