import type { MessageKey } from './en';

export const ru: Record<MessageKey, string> = {
  'type.speech': 'Речь',
  'type.music': 'Музыка',
  'type.silence': 'Тишина',
  'type.unknown': 'Слушаю…',

  'classifier.heuristic': 'Эвристика (DSP, без ИИ)',
  'classifier.yamnet': 'YAMNet (ИИ, TensorFlow.js)',

  'popup.language': 'Язык',
  'popup.enabled': 'Автоматическая скорость',
  'popup.classifier': 'Способ распознавания',
  'popup.rates': 'Скорость для каждого типа звука',
  'popup.keepRate': 'не менять',
  'popup.keepRateHint': 'Не менять скорость',
  'popup.display': 'Отображение',
  'popup.showIndicator': 'Показывать индикатор на плеере',
  'popup.showGraph': 'Показывать график вероятностей',
  'popup.rewind': 'Откат при начале музыки, с',
  'popup.rewindHint': 'Переигрывает фрагмент музыки, который успел проиграться быстро до распознавания. 0 — выключено.',
  'popup.pauseOnManual': 'Приостанавливать авторежим при ручной смене скорости',
  'popup.reset': 'Сбросить настройки',

  'overlay.manual': 'вручную',
  'overlay.disabled': 'выкл',
  'overlay.noAudio': 'нет доступа к звуку',
  'overlay.loadingModel': 'загрузка модели…',
  'overlay.modelError': 'ошибка модели',
};
