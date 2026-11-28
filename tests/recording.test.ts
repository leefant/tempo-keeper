import { describe, expect, it } from 'vitest';
import { makeRow, Recorder, recordingFileName } from '@/lib/recording';

const heuristic = {
  debug: { dBFS: -20.123456, rel: 0.9, ler: 0.41, hzcrr: 0.2, mod4: 0.5, fluxCv: 0.9, z: 2.5 },
  scores: { speech: 0.8, music: 0.15, silence: 0.05 },
};
const yamnet = { debug: { top: 'Speech', topP: 0.93, speech: 0.93, music: 0.1, silence: 0, ms: 12, backend: 'webgl' } };

describe('recording', () => {
  it('builds a row from both engines and rounds the numbers', () => {
    const row = makeRow(heuristic, yamnet, { t: 12.3456, rate: 1, video: 'abc', ad: false })!;
    expect(row.h.ler).toBe(0.41);
    expect(row.h.dBFS).toBe(-20.1235);
    expect(row.y.top).toBe('Speech');
    expect(row.t).toBe(12.35);
  });

  it('skips a row when a feature is missing (engine not warmed up)', () => {
    expect(makeRow({ ...heuristic, debug: {} }, yamnet, { t: 0, rate: 1, video: '', ad: false })).toBeNull();
  });

  it('collects rows while active and produces a file', () => {
    const r = new Recorder();
    const row = makeRow(heuristic, yamnet, { t: 1, rate: 1, video: 'abc', ad: false })!;
    r.add(row, 0); // ignored: not started
    r.start(1000);
    r.add(row, 1500);
    r.add({ ...row, video: 'def' }, 2000);
    expect(r.status(61_000)).toEqual({ active: true, samples: 2, videos: 2, seconds: 60 });
    const file = r.stop({ extensionVersion: '0.1.0', heuristicParams: { bias: 0 }, createdAt: new Date('2026-11-28T10:00:00Z') });
    expect(file.format).toBe('tempo-keeper-recording');
    expect(file.rows.map((x) => x.ms)).toEqual([500, 1000]);
    expect(r.status(0).active).toBe(false);
  });

  it('names files by date', () => {
    expect(recordingFileName(new Date(2026, 10, 28, 9, 5))).toBe('tempo-keeper-recording-2026-11-28-0905.json');
  });
});
