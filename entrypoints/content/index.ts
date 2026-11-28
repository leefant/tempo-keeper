import { isPopupMessage, type PopupMessage, type RecordingReply } from '@/lib/messages';
import { TempoPipeline } from '@/lib/pipeline';
import { recordingFileName } from '@/lib/recording';
import { loadSettings, watchSettings } from '@/lib/settings';
import { Overlay } from './overlay';

const VIDEO_SELECTOR = '#movie_player video.html5-main-video, video.html5-main-video';
const PLAYER_SELECTOR = '#movie_player';

export default defineContentScript({
  matches: ['*://*.youtube.com/*'],
  excludeMatches: ['*://music.youtube.com/*'],
  runAt: 'document_idle',

  async main(ctx) {
    let settings = await loadSettings();
    const pipeline = new TempoPipeline(settings, browser.runtime.getURL('/pcm-tap-worklet.js'), {
      resolveUrl: (path) => browser.runtime.getURL(path as '/'),
    });
    const overlay = new Overlay(settings);
    pipeline.onState = (state, sample) => overlay.update(state, sample);

    const unwatch = watchSettings((next) => {
      if (ctx.isInvalid) return;
      settings = next;
      pipeline.updateSettings(next);
      overlay.setSettings(next);
    });

    // YouTube is a SPA: the player and <video> appear late and may be replaced.
    const sync = () => {
      const video = document.querySelector<HTMLVideoElement>(VIDEO_SELECTOR);
      const player = document.querySelector(PLAYER_SELECTOR) ?? video?.parentElement;
      if (video && video !== pipeline.currentVideo) {
        overlay.clearHistory();
        void pipeline.attach(video);
      }
      if (player) overlay.mount(player);
    };
    sync();
    ctx.setInterval(sync, 1000);

    // Removed automatically when the context is invalidated.
    ctx.addEventListener(document, 'yt-navigate-finish' as keyof DocumentEventMap, () => {
      sync();
      pipeline.newVideo();
      overlay.clearHistory();
    });

    // Recording mode, controlled from the popup.
    const recordingContext = () => ({
      video: new URLSearchParams(location.search).get('v') ?? location.pathname,
      ad: document.querySelector(PLAYER_SELECTOR)?.classList.contains('ad-showing') ?? false,
    });
    const handleMessage = (msg: PopupMessage): RecordingReply => {
      switch (msg.type) {
        case 'recording:start':
          return pipeline.startRecording(recordingContext);
        case 'recording:stop': {
          const file = pipeline.stopRecording(browser.runtime.getManifest().version);
          const reply: RecordingReply = { ...pipeline.recordingStatus(), savedSamples: file.rows.length };
          if (file.rows.length > 0) {
            reply.savedFile = recordingFileName(new Date());
            downloadJson(file, reply.savedFile);
          }
          return reply;
        }
        case 'recording:status':
          return pipeline.recordingStatus();
      }
    };
    browser.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
      if (ctx.isInvalid || !isPopupMessage(msg)) return;
      sendResponse(handleMessage(msg));
    });

    // Runs when the extension is reloaded/updated/removed while this page stays open. The old
    // script is then cut off from the extension: browser.* APIs (storage, runtime) throw, so every
    // step is isolated, and the most important one (giving the speed back) goes first.
    ctx.onInvalidated(() => {
      safely(() => pipeline.detach());
      safely(() => overlay.unmount());
      // Storage listeners die with the context. Even reading `browser.storage` may throw
      // "Extension context invalidated" here, so the check itself is inside safely().
      safely(() => {
        if (browser.storage) unwatch();
      });
    });
  },
});

function safely(fn: () => void): void {
  try {
    fn();
  } catch {
    /* the extension context is gone; nothing left to clean up there */
  }
}

/** Saves data as a .json file into the user's Downloads folder. */
function downloadJson(data: unknown, fileName: string): void {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
