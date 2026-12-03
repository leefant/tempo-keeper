<p align="center">
  <img src="public/icon/128.png" width="96" height="96" alt="Tempo Keeper icon">
</p>

# Tempo Keeper

[![CI](https://github.com/leefant/tempo-keeper/actions/workflows/ci.yml/badge.svg)](https://github.com/leefant/tempo-keeper/actions/workflows/ci.yml)

A Chrome and Firefox extension for YouTube that changes playback speed based on what is playing: **speech** at a fast speed (2× by default), **music** at normal speed (1×). It is made for gear and instrument review videos, where you want to get through the talking quickly but hear the playing as it was recorded.

The sound type is detected live in the browser from the video's audio. Nothing is sent anywhere.

## Features

- Switches speed automatically by sound type: speech, music and silence. The set of types can be extended.
- A separate playback speed for each sound type. Silence can be set to "keep the current speed".
- Several detection methods, chosen in the settings:
  - **Heuristic**: signal processing, no AI. Light and instant, but less accurate.
  - **YAMNet (AI)**: Google's sound classification neural network running locally in TensorFlow.js. More accurate, but heavier.
- An indicator on the player shows the detected type, its confidence, the current speed and the detection method. An optional graph shows the type probabilities over the last 30 seconds, plus the raw features for tuning.
- Switching delay per sound type, with Fast / Normal / Stable presets. By default it switches to music quickly (0.6 s) and back to speech slowly (2 s), so the speed doesn't flip back and forth; shorter delays switch faster but more often by mistake.
- An optional rewind when music starts (off by default), so the bit that already played at high speed is heard again at normal speed.
- If you change the speed yourself, automatic mode pauses until the next video.
- The interface is in English and Russian, switched in the popup.

## Requirements

- Node.js **22.12+**. The project pins Node 22 in `.nvmrc`.
- Google Chrome (or another Chromium-based browser), or Firefox 140+.

## Getting started

```bash
cd /path/to/tempo-keeper
nvm use          # switches to Node 22 from .nvmrc
npm install
```

### Development mode

```bash
npm run dev
```

WXT starts a separate Chrome profile with the extension installed and opens YouTube. Code changes are applied automatically. The dev build in `.output/chrome-mv3-dev` only works while `npm run dev` is running.

### Production build and manual install

```bash
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and select `.output/chrome-mv3`.
   `.output` is a hidden folder. In the Linux file dialog, press **Ctrl+H** to show hidden folders, or press **Ctrl+L** and paste the full path.
3. Reload any open YouTube tabs.

After changing the code, run `npm run build` again and click **Reload** on the extension's card.

### Firefox

```bash
npm run dev:firefox     # separate Firefox profile with the extension, reloads on changes
npm run build:firefox   # production build in .output/firefox-mv3
```

To install a build by hand:

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and select `.output/firefox-mv3/manifest.json`.
3. Reload any open YouTube tabs.

A temporary add-on is removed when Firefox closes. Regular Firefox installs only add-ons signed by Mozilla, so for a permanent install upload `npm run zip:firefox` output to [addons.mozilla.org](https://addons.mozilla.org/developers/): either listed publicly or "on your own" (unlisted), which signs the file without publishing it. Firefox Developer Edition and Nightly can also install unsigned zips after setting `xpinstall.signatures.required` to `false` in `about:config`.

For an AMO submission, the listing texts are in [`store/amo-listing.md`](store/amo-listing.md), the notes and build steps for reviewers in [`store/amo-reviewer-notes.md`](store/amo-reviewer-notes.md), and the privacy policy in [`PRIVACY.md`](PRIVACY.md). Upload `.output/tempo-keeper-<version>-firefox.zip` as the add-on and `.output/tempo-keeper-<version>-sources.zip` as its source code.

### Chrome Web Store

Upload `npm run zip` output (`.output/tempo-keeper-<version>-chrome.zip`); Chrome does not need the source code. The answers for every dashboard tab (single purpose, permission justifications, data usage, test instructions) are in [`store/chrome-listing.md`](store/chrome-listing.md). The required 440×280 promo tile is `store/chrome-promo-440x280.png`; it is rendered from `assets/store/promo-small.svg` by `npm run store-images`.

The Firefox build is the same code and Manifest V3. The add-on ID (`tempo-keeper@leefant`), the minimum version and the "collects no data" declaration required by addons.mozilla.org are set in [`wxt.config.ts`](wxt.config.ts).

### Other commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests (vitest) |
| `npm run compile` | Type check (`tsc --noEmit`) |
| `npm run zip` | Packs a zip for the Chrome Web Store |
| `npm run zip:firefox` | Packs a zip for addons.mozilla.org, plus the sources zip its review asks for |
| `npm run icons` | Renders the PNG icons from the SVG sources |
| `npm run store-images` | Renders the store promo images into `store/` |
| `npm run fit` | Tunes the heuristic on recordings (see [Tuning the heuristic](#tuning-the-heuristic)) |

### Continuous integration

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push to `main` and on every pull request:

1. installs Node from `.nvmrc` and the dependencies (`npm ci`);
2. checks types (`npm run compile`);
3. runs the unit tests (`npm test`);
4. builds and zips the extension for Chrome and Firefox (`npm run zip`, `npm run zip:firefox`).

The zips are attached to the run as artifacts (kept for 14 days). Download one from the run page, unzip it and load it as described above. You can also start a run by hand from the Actions tab (**Run workflow**).

### Icons

The SVG sources are in `assets/icon/`:
- `icon-small.svg` is simplified (three thick bars and a bold note) so it stays readable at 16 and 32 px, the size of the browser toolbar;
- `icon-large.svg` is the detailed version for 48 and 128 px (`chrome://extensions` and the Chrome Web Store).

After editing an SVG, run `npm run icons`. It regenerates `public/icon/<size>.png`, and WXT adds the files to the manifest automatically.

## Usage

Open any YouTube video and an indicator appears in the top left corner of the player. Click the extension icon to open the settings:

- **Language**: English or Russian.
- **Automatic speed**: turns automatic switching on and off. Detection and the indicator keep working when it is off, which is handy for watching how detection behaves.
- **Detection method**: which classifier to use.
- **Playback speed per sound type**: from 0.25 to 4, with 1× / 1.5× / 2× presets. `—` means "keep the current speed".
- **Display**: show the indicator and the graph; pause automatic mode on manual speed changes; how many seconds to rewind when music starts.

Settings are saved right away and synced through your Chrome account (`storage.sync`).

## How it works

```
<video> ─► MediaElementSource ─┬─► destination (you still hear the audio)
                               └─► AudioWorklet (mono PCM)
                                        │
                                        ▼
                              Classifier.process(pcm)        ← swappable engine
                                        │  scores {speech, music, silence}
                                        ▼
                              DecisionEngine                 ← smoothing (EMA) + hysteresis
                                        │  stable sound type
                                        ▼
                              RateController ─► video.playbackRate
                                        │
                                        ▼
                              Overlay (indicator + graph)
```

### Heuristic classifier

It splits the audio into frames of 1024 samples with a 512-sample step and evaluates a 1.5-second window every 250 ms. It uses four classic features that separate speech from music:

| Feature | Idea |
|---|---|
| `ler`: low-energy ratio | Speech has pauses between words, so many frames are quiet |
| `hzcrr`: high zero-crossing-rate ratio | Speech alternates voiced and unvoiced sounds |
| `mod4`: ~4 Hz envelope modulation | The syllable rate of speech. The band is multiplied by the current playback speed, because at 2× syllables come at ~8 Hz |
| `fluxCv`: spectral flux variability | The speech spectrum changes in bursts, music changes more smoothly |

The features are combined into a weighted sum and passed through a logistic function, which gives the probability of speech. Silence is measured against the long-term average loudness, so the YouTube volume slider doesn't throw it off.

All weights and thresholds live in `HEURISTIC_PARAMS` in [`lib/classifiers/heuristic.ts`](lib/classifiers/heuristic.ts). To tune them, turn on the graph: the raw feature values are shown under it.

### YAMNet classifier (AI)

[YAMNet](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet) is Google's neural network trained on AudioSet. It recognises 521 classes of sounds: speech, singing, dozens of instruments and genres, silence, noise and more. It runs locally in the browser on TensorFlow.js, using the GPU (WebGL) when available and the CPU otherwise.

- The audio is downsampled to 16 kHz. A 0.975 s window is classified every 0.48 s.
- The 521 classes are grouped into our sound types in [`lib/classifiers/yamnet-classes.ts`](lib/classifiers/yamnet-classes.ts). Singing, instruments, genres, Distortion and Harmonic count as music. The score of a type is the best score among its classes, normalised across types.
- The model loads when YAMNet is first selected; the indicator shows "loading model…" meanwhile. The debug line under the graph shows the top YAMNet class, the raw scores per type, the inference time and the backend.

**Where the model comes from.** The ready-made TF.js YAMNet is no longer downloadable from TF Hub or Kaggle, so the official Google weights (`yamnet.h5`) and model code (tensorflow/models) were converted with [`scripts/convert-yamnet.py`](scripts/convert-yamnet.py). The result (float32 weights, ~15 MB; float16 quantization changed the scores noticeably) is committed to `public/models/yamnet/`. You only need to run the conversion again to change the model; the script header lists its requirements. The YAMNet model is distributed by Google under the Apache 2.0 license.

## Tuning the heuristic

The heuristic's weights are set by hand. Weights fitted on 9 instrument reviews scored better against YAMNet in cross-validation but worked noticeably worse in real use, so the hand-set ones were restored. Before applying fitted weights, try them while watching, not only by the script's numbers. To tune them on real reviews, the extension can record data while you watch, and a script fits the weights, with YAMNet acting as the "teacher".

**1. Record.** The recording section is hidden in the popup by default: set `SHOW_RECORDING = true` in [`entrypoints/popup/main.ts`](entrypoints/popup/main.ts) and rebuild. Open a review on YouTube, click the extension icon and press **Start recording** in the "Recording for tuning" section. While recording, the heuristic and YAMNet both run, and about twice a second the extension stores the heuristic's features next to YAMNet's answer for the same moment. You can switch between videos in the same tab. Press **Stop and save**: the browser saves `tempo-keeper-recording-<date>.json` to Downloads.

- Record 5–10 different reviews (guitars, synths, pedals, drums) with both talking and playing.
- For the most reliable labels, turn off **Automatic speed** and watch at 1×: YAMNet was trained on normal-speed audio.
- Only numbers are saved (features, YAMNet scores, video time and video ID), never audio. Ads are marked and skipped.
- The recording lives in the tab's memory: save it before closing the tab or reloading the extension.

**2. Fit.** Put the files into `data/recordings/` (ignored by git) and run:

```bash
npm run fit
```

The script labels each row with YAMNet's answer (rows where YAMNet is unsure are skipped) and fits a logistic regression on the heuristic's four features. It prints:
- how well each feature separates speech from music;
- agreement with YAMNet for the current and the fitted weights, measured by cross-validation: each video is left out in turn and scored by weights fitted on the others, so the numbers reflect videos the fit has not seen;
- how the silence detection agrees with YAMNet;
- the suggested `HEURISTIC_PARAMS`.

A full report is written to `data/fit-report.json`.

**3. Apply.** `npm run fit -- --apply` writes the new weights into [`lib/classifiers/heuristic.ts`](lib/classifiers/heuristic.ts). It refuses to apply when there is too little data (fewer than 200 rows of speech or of music) or when on held-out data the fitted weights lose balanced accuracy or recognise less music (playing music at 2× is the costlier mistake); `--force` overrides both. Then run the tests, rebuild and reload the extension. Other options: `--min-confidence 0.7` (how sure YAMNet must be for a row to be used, default 0.6) and explicit file paths instead of `data/recordings/`.

## Project layout

```
entrypoints/
  content/index.ts       content script: finds the video, handles YouTube's in-page navigation
  content/overlay.ts     indicator and graph (shadow DOM inside #movie_player)
  popup/                 settings UI (plain TypeScript)
lib/
  audio/capture.ts       audio capture: AudioWorklet, with ScriptProcessor as a fallback
  classifiers/
    types.ts             Classifier interface
    heuristic.ts         heuristic classifier
    yamnet.ts            YAMNet classifier (AI)
    yamnet-classes.ts    YAMNet classes → sound types
    registry.ts          list of detection methods (metadata)
    factory.ts           creates a classifier by id
  ml/yamnet-model.ts     loading and running the TF.js model
  dsp/                   FFT, per-frame features, resampler
  decision.ts            smoothing and hysteresis
  rate-controller.ts     applying the speed, manual changes, rewind
  pipeline.ts            connects all the stages
  recording.ts           recording mode (rows of heuristic features + YAMNet answers)
  messages.ts            popup ↔ content script messages
  sound-types.ts         list of sound types
  settings*.ts           settings: schema, validation, storage
  i18n/                  translation dictionaries
public/
  pcm-tap-worklet.js     AudioWorkletProcessor
  _locales/              extension name and description shown in chrome://extensions
  icon/                  PNG icons (generated by npm run icons)
  models/yamnet/         YAMNet TF.js model and class map (converted, see above)
assets/icon/             SVG icon sources
assets/store/            SVG sources of store promo images
scripts/build-icons.mjs  renders SVG to PNG
scripts/build-store-images.mjs renders store promo images (npm run store-images)
scripts/convert-yamnet.py converts the official YAMNet to TF.js
scripts/fit-heuristic.mjs tunes the heuristic on recordings (npm run fit)
scripts/lib/fit-core.mjs  labelling, logistic regression, evaluation
data/recordings/         your recordings (not in git)
store/                   store listing texts, reviewer notes, promo images
tests/                   unit tests on synthetic signals
```

## Extending

**A new sound type** (for example `singing`):
1. Add an entry to `SOUND_TYPES` in [`lib/sound-types.ts`](lib/sound-types.ts) with an id, label key, color and default speed.
2. Add the label to every dictionary in `lib/i18n/locales/`.
3. Make at least one classifier return a score for the new type.

**A new detection method**:
1. Implement the `Classifier` interface from [`lib/classifiers/types.ts`](lib/classifiers/types.ts). The classifier receives raw mono PCM and splits it into frames itself.
2. Add it to `CLASSIFIERS` in [`lib/classifiers/registry.ts`](lib/classifiers/registry.ts) (the popup lists it automatically) and to `createClassifier` in [`lib/classifiers/factory.ts`](lib/classifiers/factory.ts).
3. Add its label to the dictionaries in `lib/i18n/locales/`.

**A new interface language**:
1. Create `lib/i18n/locales/xx.ts` typed as `Record<MessageKey, string>`. TypeScript won't let you leave out a key.
2. Add it to `LANGUAGES` in [`lib/i18n/index.ts`](lib/i18n/index.ts).

## Limitations

- The heuristic is the simplest and least accurate method. It struggles with speech over a playing instrument, with playing that has commentary on top, and with rhythmic music around 4–8 Hz.
- YAMNet was trained on audio at normal speed. At 2× speech is usually still recognised, but confidence may drop. TensorFlow.js adds about 1 MB to the content script, and on machines without a GPU inference runs on the CPU and loads it more.
- Switching lags behind the sound: the configurable delay (0.6–2 s by default) plus about a second the classifier needs to hear the new sound (the heuristic looks at a 1.5 s window, YAMNet at 0.96 s). Even with zero delay it is not instant. The rewind option partly makes up for it.
- In Chrome, every file of the YAMNet model logs "Unsafe attempt to load URL … Domains, protocols and ports must match" on the extensions page. The files do load (checked: every request returns 200) and the model works; Chrome reports any content-script read of the extension's own files this way. Firefox does not.

## Roadmap

- [x] YAMNet classifier (TensorFlow.js)
- [x] Tools for tuning the heuristic: recording mode and `npm run fit`
- [ ] Tuning the heuristic on real reviews (a first fit on 9 videos looked better by the numbers but was worse in use and was reverted)
- [x] Firefox support
- [x] Icons
- [ ] addons.mozilla.org release
- [ ] Chrome Web Store release

## License

[MIT](LICENSE). Bundled third-party components (YAMNet model, TensorFlow.js and their dependencies) keep their own licenses, listed in [`public/THIRD_PARTY_NOTICES.txt`](public/THIRD_PARTY_NOTICES.txt), which is also shipped inside the extension. See also the [privacy policy](PRIVACY.md).
