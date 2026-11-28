import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: '__MSG_extName__',
    description: '__MSG_extDescription__',
    default_locale: 'en',
    permissions: ['storage'],
    web_accessible_resources: [
      {
        resources: ['pcm-tap-worklet.js', 'models/yamnet/*'],
        matches: ['*://*.youtube.com/*'],
      },
    ],
  },
  webExt: {
    binaries: { chrome: '/usr/bin/google-chrome' },
    startUrls: ['https://www.youtube.com/'],
  },
});
