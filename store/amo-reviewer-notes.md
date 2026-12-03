# Notes for AMO reviewers

Paste the "Notes to reviewer" section into the field of the same name when uploading a version. Upload `.output/tempo-keeper-<version>-sources.zip` as the source code.

## Notes to reviewer

Tempo Keeper switches YouTube playback speed by sound type: it reads the video's audio with the Web Audio API (MediaElementAudioSourceNode + AudioWorklet), classifies speech vs music locally, and sets video.playbackRate. It makes no network requests and collects no data.

Why the code is minified: the extension is built with WXT (Vite). The source zip contains the full project.

Build steps (Linux/macOS, Node.js 22.12 or newer, npm 10+):

    npm ci
    npm run zip:firefox

The built extension is in `.output/firefox-mv3/` and the zip in `.output/tempo-keeper-<version>-firefox.zip`. `npm ci` also runs `wxt prepare` (generates TypeScript types only).

Third-party code and data:
- TensorFlow.js 4.22.0 (@tensorflow/tfjs-core, tfjs-converter, tfjs-backend-webgl, tfjs-backend-cpu) from npm, bundled into content-scripts/content.js. Used to run the YAMNet model.
- models/yamnet/: Google's YAMNet audio classification model (Apache-2.0, https://github.com/tensorflow/models/tree/master/research/audioset/yamnet), converted to TensorFlow.js graph format by scripts/convert-yamnet.py. These are model weights (data), not code. The files are web_accessible_resources only so that the content script can fetch them from the extension package; nothing is loaded from the network.
- Licenses: THIRD_PARTY_NOTICES.txt.

How to test:
1. Open any YouTube video with talking and music, e.g. an instrument review.
2. Click the page once (browsers start audio processing only after user interaction).
3. An indicator appears in the top left corner of the player. During speech the speed becomes 2×, during music 1×.
4. The toolbar popup changes speeds, delays and the detection method (Heuristic or YAMNet).
