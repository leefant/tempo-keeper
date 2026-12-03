import { defineConfig } from 'wxt';

export default defineConfig({
  // Manifest V3 for every browser. (WXT builds Firefox as MV2 by default; Firefox supports MV3 since 109.)
  manifestVersion: 3,
  manifest: ({ browser }) => ({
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
    ...(browser === 'firefox' && {
      browser_specific_settings: {
        gecko: {
          // Permanent add-on ID: needed for storage.sync and for addons.mozilla.org.
          // Change it before the first AMO upload if you prefer another one; it can't change afterwards.
          id: 'tempo-keeper@leefant',
          // 140 = current ESR; also the first version that understands data_collection_permissions.
          strict_min_version: '140.0',
          // Required by addons.mozilla.org: the extension collects and sends no data.
          data_collection_permissions: { required: ['none'] },
        },
        // Firefox for Android understands data_collection_permissions only from 142.
        gecko_android: { strict_min_version: '142.0' },
      },
    }),
  }),
  zip: {
    // Firefox also gets a sources zip for addons.mozilla.org review: keep local data out of it.
    excludeSources: ['data/**', '.idea/**'],
  },
  webExt: {
    binaries: { chrome: '/usr/bin/google-chrome', firefox: '/usr/bin/firefox' },
    startUrls: ['https://www.youtube.com/'],
  },
});
