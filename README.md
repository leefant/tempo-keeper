<p align="center">
  <img src="public/icon/128.png" width="96" height="96" alt="Tempo Keeper icon">
</p>

# Tempo Keeper

[![CI](https://github.com/leefant/tempo-keeper/actions/workflows/ci.yml/badge.svg)](https://github.com/leefant/tempo-keeper/actions/workflows/ci.yml)

A Chrome extension for YouTube that changes playback speed based on what is playing: **speech** at a fast speed (2× by default), **music** at normal speed (1×). It is made for gear and instrument review videos, where you want to get through the talking quickly but hear the playing as it was recorded.

The sound type is detected live in the browser from the video's audio. Nothing is sent anywhere.

## Features

- Switches speed automatically by sound type: speech, music and silence. The set of types can be extended.
- A separate playback speed for each sound type. Silence can be set to "keep the current speed".
- Several detection methods, chosen in the settings:
  - **Heuristic**: signal processing, no AI. Light and instant, but less accurate.
  - **YAMNet (AI)**: Google's sound classification neural network running locally in TensorFlow.js. More accurate, but heavier.
- An indicator on the player shows the detected type, its confidence, the current speed and the detection method. An optional graph shows the type probabilities over the last 30 seconds, plus the raw features for tuning.
- Detection waits a different amount of time depending on the direction: it switches to music quickly and back to speech slowly, so the speed doesn't flip back and forth.
- An optional rewind when music starts (off by default), so the bit that already played at high speed is heard again at normal speed.
- If you change the speed yourself, automatic mode pauses until the next video.
- The interface is in English and Russian, switched in the popup.

## Requirements

- Node.js **22.12+**. The project pins Node 22 in `.nvmrc`.
- Google Chrome or another Chromium-based browser.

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

### Other commands

| Command | What it does |
|---|---|
| `npm test` | Unit tests (vitest) |
| `npm run compile` | Type check (`tsc --noEmit`) |
| `npm run zip` | Packs a zip for the Chrome Web Store |
| `npm run icons` | Renders the PNG icons from the SVG sources |

### Continuous integration

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs on every push to `main` and on every pull request:

1. installs Node from `.nvmrc` and the dependencies (`npm ci`);
2. checks types (`npm run compile`);
3. runs the unit tests (`npm test`);
4. builds and zips the extension (`npm run zip`).

The zip is attached to the run as an artifact (kept for 14 days). Download it from the run page, unzip it and load the folder with **Load unpacked**. You can also start a run by hand from the Actions tab (**Run workflow**).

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
  sound-types.ts         list of sound types
  settings*.ts           settings: schema, validation, storage
  i18n/                  translation dictionaries
public/
  pcm-tap-worklet.js     AudioWorkletProcessor
  _locales/              extension name and description shown in chrome://extensions
  icon/                  PNG icons (generated by npm run icons)
  models/yamnet/         YAMNet TF.js model and class map (converted, see above)
assets/icon/             SVG icon sources
scripts/build-icons.mjs  renders SVG to PNG
scripts/convert-yamnet.py converts the official YAMNet to TF.js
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
- Switching happens with a delay of 0.6–2 seconds, the time needed to detect the type. The rewind option partly makes up for it.
- Chrome only for now. The code uses standard WebExtensions and Web Audio APIs, so a Firefox port should be straightforward.

## Roadmap

- [x] YAMNet classifier (TensorFlow.js)
- [ ] Tuning the heuristic on real reviews
- [ ] Firefox support
- [x] Icons
- [ ] Chrome Web Store release
