<p align="center">
  <img src="public/icon/128.png" width="96" height="96" alt="Tempo Keeper icon">
</p>

# Tempo Keeper

A Chrome extension for YouTube that changes playback speed based on what is playing: **speech** at a fast speed (2× by default), **music** at normal speed (1×). It is made for gear and instrument review videos, where you want to get through the talking quickly but hear the playing as it was recorded.

The sound type is detected live in the browser from the video's audio. Nothing is sent anywhere.

## Features

- Switches speed automatically by sound type: speech, music and silence. The set of types can be extended.
- A separate playback speed for each sound type. Silence can be set to "keep the current speed".
- Several detection methods, chosen in the settings. Right now there is one, a **heuristic** (signal processing, no AI). An AI method (YAMNet) is planned.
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
    registry.ts          list of detection methods
  dsp/                   FFT and per-frame features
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
assets/icon/             SVG icon sources
scripts/build-icons.mjs  renders SVG to PNG
tests/                   unit tests on synthetic signals
```

## Extending

**A new sound type** (for example `singing`):
1. Add an entry to `SOUND_TYPES` in [`lib/sound-types.ts`](lib/sound-types.ts) with an id, label key, color and default speed.
2. Add the label to every dictionary in `lib/i18n/locales/`.
3. Make at least one classifier return a score for the new type.

**A new detection method** (for example YAMNet):
1. Implement the `Classifier` interface from [`lib/classifiers/types.ts`](lib/classifiers/types.ts). The classifier receives raw mono PCM and splits it into frames itself.
2. Register it in `CLASSIFIERS` in [`lib/classifiers/registry.ts`](lib/classifiers/registry.ts). The popup lists it automatically.

**A new interface language**:
1. Create `lib/i18n/locales/xx.ts` typed as `Record<MessageKey, string>`. TypeScript won't let you leave out a key.
2. Add it to `LANGUAGES` in [`lib/i18n/index.ts`](lib/i18n/index.ts).

## Limitations

- The heuristic is the simplest and least accurate method. It struggles with speech over a playing instrument, with playing that has commentary on top, and with rhythmic music around 4–8 Hz. The AI method is meant to fix this.
- Switching happens with a delay of 0.6–2 seconds, the time needed to detect the type. The rewind option partly makes up for it.
- Chrome only for now. The code uses standard WebExtensions and Web Audio APIs, so a Firefox port should be straightforward.

## Roadmap

- [ ] YAMNet classifier (TensorFlow.js)
- [ ] Tuning the heuristic on real reviews
- [ ] Firefox support
- [x] Icons
- [ ] Chrome Web Store release
