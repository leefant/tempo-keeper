/** Reference dictionary: every other locale must provide exactly these keys. */
export const en = {
  'type.speech': 'Speech',
  'type.music': 'Music',
  'type.silence': 'Silence',
  'type.unknown': 'Listening…',

  'classifier.heuristic': 'Heuristic (DSP, no AI)',
  'classifier.yamnet': 'YAMNet (AI, TensorFlow.js)',

  'popup.language': 'Language',
  'popup.enabled': 'Automatic speed',
  'popup.classifier': 'Detection method',
  'popup.rates': 'Playback speed per sound type',
  'popup.keepRate': 'keep',
  'popup.keepRateHint': 'Do not change the speed',
  'popup.delays': 'Switching delay',
  'popup.delaysHint': 'How many seconds a sound type must be heard before the speed switches to it. Shorter = faster switching but more false switches. Detection itself also needs about 1 second of sound.',
  'popup.delayFast': 'Fast',
  'popup.delayNormal': 'Normal',
  'popup.delayStable': 'Stable',
  'popup.display': 'Display',
  'popup.showIndicator': 'Show indicator on the player',
  'popup.showGraph': 'Show probability graph',
  'popup.rewind': 'Rewind on music start, s',
  'popup.rewindHint': 'Replays the part of the music that was played too fast before detection. 0 = off.',
  'popup.pauseOnManual': 'Pause auto mode when I change speed manually',
  'popup.reset': 'Reset to defaults',

  'rec.title': 'Recording for tuning',
  'rec.hint': 'Saves the heuristic features and YAMNet answers while videos play, to tune the heuristic. For best results turn off Automatic speed and watch at 1×. Only numbers are saved, no audio.',
  'rec.start': 'Start recording',
  'rec.stop': 'Stop and save',
  'rec.idle': 'Not recording',
  'rec.active': 'Recording: {samples} samples · {videos} videos · {minutes} min',
  'rec.saved': 'Saved {samples} samples to Downloads: {file}',
  'rec.empty': 'Nothing was recorded: play a video while recording.',
  'rec.noTab': 'Open a YouTube video in this tab (reload it if it was open before the extension was updated).',

  'overlay.manual': 'manual',
  'overlay.disabled': 'off',
  'overlay.noAudio': 'no audio access',
  'overlay.loadingModel': 'loading model…',
  'overlay.modelError': 'model error',
} as const;

export type MessageKey = keyof typeof en;
