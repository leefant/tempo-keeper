import type { Settings } from './settings-schema';
import type { SoundTypeId } from './sound-types';

/** Window after a new video loads during which YouTube's own rate resets are not "manual". */
const LOAD_GRACE_MS = 1500;

/**
 * Applies playback rates to the video and detects manual speed changes by the user
 * (anything that changes playbackRate other than this controller).
 */
export class RateController {
  private video: HTMLMediaElement | null = null;
  private expectedRate: number | null = null;
  private graceUntil = 0;
  private lastType: SoundTypeId | null = null;
  /**
   * The speed chosen by the user or YouTube (the last rate not set by this controller).
   * Restored when auto mode is turned off.
   */
  private baseRate = 1;
  manualOverride = false;
  onChange: (() => void) | null = null;

  constructor(private getSettings: () => Settings) {}

  attach(video: HTMLMediaElement): void {
    this.detach();
    this.video = video;
    this.baseRate = video.playbackRate;
    video.addEventListener('ratechange', this.onRateChange);
    video.addEventListener('loadedmetadata', this.onNewMedia);
    video.addEventListener('emptied', this.onNewMedia);
    this.newVideo();
  }

  detach(): void {
    if (!this.video) return;
    this.video.removeEventListener('ratechange', this.onRateChange);
    this.video.removeEventListener('loadedmetadata', this.onNewMedia);
    this.video.removeEventListener('emptied', this.onNewMedia);
    this.video = null;
  }

  get rate(): number {
    return this.video?.playbackRate ?? 1;
  }

  /** Call when a new video starts: clears manual override. */
  newVideo(): void {
    this.manualOverride = false;
    this.graceUntil = performance.now() + LOAD_GRACE_MS;
    this.onChange?.();
  }

  /** Applies the rate configured for the given sound type (if auto mode is active). */
  applyType(type: SoundTypeId | null, opts: { rewind?: boolean } = {}): void {
    const prevType = this.lastType;
    this.lastType = type;
    const v = this.video;
    const s = this.getSettings();
    if (!v || !type || !s.enabled || this.manualOverride) return;
    const target = s.rates[type];
    if (target === null || target === undefined) return;
    const prevRate = v.playbackRate;
    if (Math.abs(prevRate - target) < 0.001) return;

    if (opts.rewind && type === 'music' && prevType !== 'music' && target < prevRate && s.rewindOnMusicSec > 0 && !v.paused) {
      v.currentTime = Math.max(0, v.currentTime - s.rewindOnMusicSec);
    }
    this.setRate(target);
  }

  /** Returns to the user's / YouTube's own speed (used when auto mode is turned off). */
  restoreBaseRate(): void {
    const v = this.video;
    if (!v || Math.abs(v.playbackRate - this.baseRate) < 0.001) return;
    this.setRate(this.baseRate);
  }

  /** Re-applies the rate for the last detected type (e.g. after settings changed). */
  reapply(): void {
    this.applyType(this.lastType);
  }

  resetType(): void {
    this.lastType = null;
  }

  private setRate(rate: number): void {
    const v = this.video;
    if (!v) return;
    v.preservesPitch = true;
    this.expectedRate = rate;
    v.playbackRate = rate;
    this.onChange?.();
  }

  private onRateChange = (): void => {
    const v = this.video;
    if (!v) return;
    if (this.expectedRate !== null && Math.abs(v.playbackRate - this.expectedRate) < 0.001) {
      this.expectedRate = null;
      this.onChange?.();
      return;
    }
    // Changed by someone else (the user or YouTube): remember it as the base speed.
    this.baseRate = v.playbackRate;
    if (performance.now() < this.graceUntil) {
      // YouTube resets/restores the speed when a video loads: re-apply ours.
      queueMicrotask(() => this.reapply());
    } else if (this.getSettings().pauseOnManualChange) {
      this.manualOverride = true;
    }
    this.onChange?.();
  };

  private onNewMedia = (): void => {
    this.graceUntil = performance.now() + LOAD_GRACE_MS;
    this.reapply();
  };
}
