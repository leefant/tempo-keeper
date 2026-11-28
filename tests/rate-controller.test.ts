import { describe, expect, it } from 'vitest';
import { RateController } from '@/lib/rate-controller';
import { defaultSettings, type Settings } from '@/lib/settings-schema';

/** Minimal stand-in for HTMLMediaElement: fires `ratechange` when playbackRate is set. */
class FakeVideo extends EventTarget {
  private _rate = 1;
  paused = false;
  currentTime = 100;
  preservesPitch = true;
  get playbackRate() {
    return this._rate;
  }
  set playbackRate(v: number) {
    this._rate = v;
    this.dispatchEvent(new Event('ratechange'));
  }
}

function setup(initialRate = 1) {
  const settings: Settings = defaultSettings();
  const video = new FakeVideo();
  video.playbackRate = initialRate;
  const rc = new RateController(() => settings);
  rc.attach(video as unknown as HTMLMediaElement);
  return { settings, video, rc };
}

/** Moves past the grace period that follows a new video. */
const afterGrace = (rc: RateController) => ((rc as unknown as { graceUntil: number }).graceUntil = 0);

describe('RateController', () => {
  it('applies the rate of the detected type when enabled', () => {
    const { video, rc } = setup();
    rc.applyType('speech');
    expect(video.playbackRate).toBe(2);
    rc.applyType('music');
    expect(video.playbackRate).toBe(1);
  });

  it('does not change the speed while disabled, but applies it as soon as enabled', () => {
    const { settings, video, rc } = setup();
    settings.enabled = false;
    rc.applyType('speech');
    expect(video.playbackRate).toBe(1);
    settings.enabled = true;
    rc.reapply();
    expect(video.playbackRate).toBe(2);
  });

  it('restores the original speed when auto mode is turned off', () => {
    const { video, rc } = setup(1.25);
    afterGrace(rc);
    rc.applyType('speech');
    expect(video.playbackRate).toBe(2);
    rc.restoreBaseRate();
    expect(video.playbackRate).toBe(1.25);
    expect(rc.manualOverride).toBe(false);
  });

  it('treats a speed change by someone else as manual and keeps it as the base speed', () => {
    const { video, rc } = setup();
    afterGrace(rc);
    rc.applyType('speech');
    video.playbackRate = 1.5; // user picks a speed in the YouTube menu
    expect(rc.manualOverride).toBe(true);
    rc.applyType('music');
    expect(video.playbackRate).toBe(1.5);
    rc.restoreBaseRate();
    expect(video.playbackRate).toBe(1.5);
  });

  it('keeps the speed for types with a null rate', () => {
    const { video, rc } = setup();
    rc.applyType('speech');
    rc.applyType('silence');
    expect(video.playbackRate).toBe(2);
  });
});
