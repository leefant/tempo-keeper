import { CLASSIFIERS } from '@/lib/classifiers/registry';
import { LANGUAGES, t, type MessageKey } from '@/lib/i18n';
import { defaultSettings, loadSettings, saveSettings, watchSettings, MAX_RATE, MIN_RATE, clampRate, type Settings } from '@/lib/settings';
import { SOUND_TYPES } from '@/lib/sound-types';

const PRESETS = [1, 1.5, 2];
const app = document.getElementById('app')!;
let settings: Settings = defaultSettings();

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & Record<string, unknown> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

async function update(patch: (s: Settings) => void): Promise<void> {
  const next = structuredClone(settings);
  patch(next);
  settings = next;
  render();
  await saveSettings(next);
}

function render(): void {
  const s = settings;
  const tr = (key: MessageKey) => t(key, s.language);
  document.documentElement.lang = s.language;

  const languageSelect = h(
    'select',
    { onchange: (e: Event) => update((n) => (n.language = (e.target as HTMLSelectElement).value as Settings['language'])) },
    ...LANGUAGES.map((l) => h('option', { value: l.code, selected: l.code === s.language }, l.name)),
  );

  const header = h(
    'header',
    {},
    h('h1', {}, 'Tempo Keeper'),
    h('label', { className: 'row', title: tr('popup.language') }, languageSelect),
  );

  const general = h(
    'section',
    {},
    h(
      'label',
      { className: 'check' },
      h('input', {
        type: 'checkbox',
        checked: s.enabled,
        onchange: (e: Event) => update((n) => (n.enabled = (e.target as HTMLInputElement).checked)),
      }),
      tr('popup.enabled'),
    ),
    h(
      'label',
      { className: 'row' },
      tr('popup.classifier'),
      h(
        'select',
        { onchange: (e: Event) => update((n) => (n.classifierId = (e.target as HTMLSelectElement).value as Settings['classifierId'])) },
        ...CLASSIFIERS.map((c) =>
          h('option', { value: c.id, selected: c.id === s.classifierId, disabled: c.create === null }, tr(c.labelKey)),
        ),
      ),
    ),
  );

  const rates = h('section', {}, h('h2', {}, tr('popup.rates')));
  for (const type of SOUND_TYPES) {
    const value = s.rates[type.id];
    const setRate = (rate: number | null) => update((n) => (n.rates[type.id] = rate));
    const input = h('input', {
      type: 'number',
      min: String(MIN_RATE),
      max: String(MAX_RATE),
      step: '0.05',
      value: value === null ? '' : String(value),
      placeholder: tr('popup.keepRate'),
      title: value === null ? tr('popup.keepRateHint') : '',
      onchange: (e: Event) => {
        const raw = (e.target as HTMLInputElement).value.trim();
        if (raw === '') return setRate(null);
        const num = Number(raw.replace(',', '.'));
        if (Number.isFinite(num)) setRate(clampRate(num));
        else render();
      },
    });
    const presets = h(
      'div',
      { className: 'presets' },
      ...PRESETS.map((p) =>
        h('button', { className: value === p ? 'active' : '', onclick: () => setRate(p) }, `${p}×`),
      ),
      h('button', { className: value === null ? 'active' : '', title: tr('popup.keepRateHint'), onclick: () => setRate(null) }, '—'),
    );
    const dot = h('span', { className: 'dot' });
    dot.style.background = type.color;
    rates.append(
      h('div', { className: 'rate-row' }, h('span', { className: 'type-name' }, dot, tr(type.labelKey)), input, presets),
    );
  }

  const checkbox = (key: 'showIndicator' | 'showGraph' | 'pauseOnManualChange', label: MessageKey) =>
    h(
      'label',
      { className: 'check' },
      h('input', {
        type: 'checkbox',
        checked: s[key],
        onchange: (e: Event) => update((n) => (n[key] = (e.target as HTMLInputElement).checked)),
      }),
      tr(label),
    );

  const display = h(
    'section',
    {},
    h('h2', {}, tr('popup.display')),
    checkbox('showIndicator', 'popup.showIndicator'),
    checkbox('showGraph', 'popup.showGraph'),
    checkbox('pauseOnManualChange', 'popup.pauseOnManual'),
    h(
      'label',
      { className: 'row' },
      tr('popup.rewind'),
      h('input', {
        type: 'number',
        min: '0',
        max: '5',
        step: '0.5',
        value: String(s.rewindOnMusicSec),
        onchange: (e: Event) => {
          const num = Number((e.target as HTMLInputElement).value.replace(',', '.'));
          if (Number.isFinite(num)) void update((n) => (n.rewindOnMusicSec = Math.min(5, Math.max(0, num))));
          else render();
        },
      }),
    ),
    h('p', { className: 'hint' }, tr('popup.rewindHint')),
    h(
      'button',
      { className: 'reset', onclick: () => update((n) => Object.assign(n, defaultSettings(), { language: n.language })) },
      tr('popup.reset'),
    ),
  );

  app.replaceChildren(header, general, rates, display);
}

void (async () => {
  settings = await loadSettings();
  render();
  watchSettings((next) => {
    if (JSON.stringify(next) !== JSON.stringify(settings)) {
      settings = next;
      render();
    }
  });
})();
