# addons.mozilla.org listing

Texts to paste into the AMO submission form. AMO takes plain text with line breaks; a few HTML tags work too.

- **Name:** Tempo Keeper
- **Add-on URL (slug):** tempo-keeper
- **Categories (Firefox):** Photos, Music & Videos
- **Tags:** youtube, playback speed, video speed, music, speech
- **License:** MIT
- **Privacy policy:** contents of [PRIVACY.md](../PRIVACY.md)
- **Support site:** the project's GitHub page (only if the repository is public), otherwise leave empty
- **Support email:** optional

## English (default locale)

### Summary (max 250 characters)

Speeds up YouTube when people talk and slows down to normal when music plays. Made for instrument and gear reviews: get through the talking at 2×, hear the playing as recorded. Everything runs locally.

### Description

Tempo Keeper listens to the YouTube video you are watching and switches the playback speed by what is playing:

- speech at a fast speed (2× by default),
- music at normal speed (1×),
- silence keeps the current speed.

It is made for guitar, synth, pedal and other instrument reviews, where you want to get through the talking quickly but hear the playing as it was recorded.

Features:
- Two detection methods: a light signal-processing heuristic, or YAMNet, Google's sound classification neural network, running locally with TensorFlow.js.
- Separate speed for each sound type, from 0.25× to 4×.
- Adjustable switching delay with Fast / Normal / Stable presets.
- An indicator on the player shows the detected sound type, confidence and current speed, with an optional graph of the last 30 seconds.
- Optional rewind when music starts, to replay the part that played too fast.
- If you change the speed yourself, automatic mode pauses until the next video.
- English and Russian interface.

Privacy: the audio is analysed only in your browser and is never recorded or sent anywhere. No analytics, no accounts, no network requests.

Note: the browser starts audio processing after you interact with the page. If a video started by itself, click the page or press space once.

## Русский

### Краткое описание (до 250 символов)

Ускоряет YouTube, когда говорят, и возвращает обычную скорость, когда играет музыка. Для обзоров инструментов: разговор на 2×, игра как записана. Всё работает локально.

### Описание

Tempo Keeper слушает видео на YouTube и переключает скорость воспроизведения по тому, что звучит:

- речь — быстро (по умолчанию 2×),
- музыка — с обычной скоростью (1×),
- тишина — скорость не меняется.

Сделано для обзоров гитар, синтезаторов, педалей и других инструментов: разговор хочется пролистать быстро, а игру услышать так, как она записана.

Возможности:
- Два способа распознавания: лёгкая эвристика на обработке сигнала или нейросеть YAMNet от Google, работающая локально через TensorFlow.js.
- Своя скорость для каждого типа звука, от 0,25× до 4×.
- Настраиваемая задержка переключения с пресетами «Быстро / Обычно / Стабильно».
- Индикатор на плеере показывает тип звука, уверенность и текущую скорость, есть график за последние 30 секунд.
- Откат назад при начале музыки, чтобы переслушать фрагмент, проигранный слишком быстро.
- Если поменять скорость вручную, автоматический режим встаёт на паузу до следующего видео.
- Интерфейс на английском и русском.

Конфиденциальность: звук анализируется только в браузере, никуда не записывается и не отправляется. Без аналитики, аккаунтов и сетевых запросов.

Примечание: браузер разрешает обработку звука после взаимодействия со страницей. Если видео запустилось само, кликните по странице или нажмите пробел.

## Screenshots

1280×800 PNG or JPG, up to 10. Suggested:
1. A review video with the indicator showing "Speech · 2×" and the graph.
2. The same during playing, indicator "Music · 1×".
3. The settings popup.
