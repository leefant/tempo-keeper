import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module without type declarations
import * as fit from '../scripts/lib/fit-core.mjs';
import { rng } from './signals';

type Row = { ad: boolean; video: string; h: Record<string, number>; y: Record<string, number | string> };

/** Synthetic recording: speech rows have more pauses / syllable modulation than music rows. */
function syntheticRows(n: number, seed = 1, video = 'v1'): Row[] {
  const rand = rng(seed);
  const noise = () => (rand() - 0.5) * 0.1;
  return Array.from({ length: n }, (_, i) => {
    const speech = i % 2 === 0;
    const h = speech
      ? { ler: 0.42 + noise(), hzcrr: 0.2 + noise(), mod4: 0.5 + noise(), fluxCv: 1.0 + noise(), z: -1 }
      : { ler: 0.12 + noise(), hzcrr: 0.05 + noise(), mod4: 0.15 + noise(), fluxCv: 0.5 + noise(), z: -1 };
    return {
      ad: false,
      video,
      h: { ...h, silence: 0, speech: 0, music: 0, dBFS: -20, rel: 1 },
      y: speech ? { speech: 0.9, music: 0.1, silence: 0, top: 'Speech', topP: 0.9 } : { speech: 0.05, music: 0.9, silence: 0, top: 'Music', topP: 0.9 },
    };
  });
}

describe('fit-core', () => {
  it('labels rows from YAMNet scores and skips unsure ones and ads', () => {
    const base = { ad: false, video: 'v', h: {} };
    expect(fit.labelRow({ ...base, y: { speech: 0.9, music: 0.2, silence: 0 } })).toBe('speech');
    expect(fit.labelRow({ ...base, y: { speech: 0.5, music: 0.5, silence: 0 } })).toBeNull();
    expect(fit.labelRow({ ...base, y: { speech: 0.05, music: 0.04, silence: 0.01 } })).toBeNull();
    expect(fit.labelRow({ ...base, ad: true, y: { speech: 0.9, music: 0, silence: 0 } })).toBeNull();
    expect(fit.labelRow({ ...base, y: { speech: 0, music: 0.1, silence: 0.9 } })).toBe('silence');
  });

  it('learns weights that separate speech from music', () => {
    const ds = fit.buildDataset(syntheticRows(600), 0.6);
    expect(ds.X.length).toBe(600);
    const { norm: st, model } = fit.fitModel(ds.X, ds.y, { iters: 500 });
    const ev = fit.evaluate(fit.predictZ(fit.transform(ds.X, st), model), ds.y);
    expect(ev.accuracy).toBeGreaterThan(0.98);
    // The current (bad) z = -1 for every row: it says "music" for everything.
    expect(fit.evaluate(ds.z, ds.y).balancedAccuracy).toBeCloseTo(0.5);
    const params = fit.toHeuristicParams(st, model);
    for (const name of fit.FEATURE_NAMES) expect(params.features[name].weight).toBeGreaterThan(0);
  });

  it('uses one fold per video when there are enough videos', () => {
    const { folds, count, byVideo } = fit.foldIds(['a', 'a', 'b', 'c', 'c', 'd']);
    expect(byVideo).toBe(true);
    expect(count).toBe(4);
    expect(folds).toEqual([0, 0, 1, 2, 2, 3]);
    expect(fit.foldIds(['a', 'b']).byVideo).toBe(false);
  });

  it('cross-validates the fitted weights against the current ones on unseen videos', () => {
    const rows = [1, 2, 3, 4].flatMap((seed) => syntheticRows(200, seed, `v${seed}`));
    const cv = fit.crossValidate(fit.buildDataset(rows, 0.6), { iters: 300 });
    expect(cv.byVideo).toBe(true);
    expect(cv.folds).toBe(4);
    expect(cv.after.accuracy).toBeGreaterThan(0.98);
    expect(cv.before.balancedAccuracy).toBeCloseTo(0.5);
  });

  it('patches HEURISTIC_PARAMS in the real heuristic.ts source', () => {
    const src = readFileSync(join(__dirname, '..', 'lib', 'classifiers', 'heuristic.ts'), 'utf8');
    const params = {
      features: {
        lowEnergyRatio: { center: 0.31, scale: 0.09, weight: 1.5 },
        hzcrr: { center: 0.11, scale: 0.04, weight: 0.7 },
        modulation4Hz: { center: 0.33, scale: 0.12, weight: 1.1 },
        fluxCv: { center: 0.85, scale: 0.25, weight: 0.4 },
      },
      bias: -0.25,
    };
    const out = fit.applyParamsToSource(src, params);
    expect(out).toContain('lowEnergyRatio: { center: 0.31, scale: 0.09, weight: 1.5 },');
    expect(out).toContain('bias: -0.25,');
    expect(out).toContain('silenceRelative:'); // the rest is untouched
    expect(out.split('\n').length).toBe(src.split('\n').length);
  });
});
