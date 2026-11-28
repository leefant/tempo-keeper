import { TempoPipeline } from '@/lib/pipeline';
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

    const onNavigate = () => {
      sync();
      pipeline.newVideo();
      overlay.clearHistory();
    };
    document.addEventListener('yt-navigate-finish', onNavigate);

    ctx.onInvalidated(() => {
      document.removeEventListener('yt-navigate-finish', onNavigate);
      unwatch();
      pipeline.detach();
      overlay.unmount();
    });
  },
});
