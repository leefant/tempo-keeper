import { CLASSIFIERS } from '@/lib/classifiers/registry';
import { LANGUAGES, t, type MessageKey } from '@/lib/i18n';
import {
  defaultSettings, loadSettings, saveSettings, watchSettings, MAX_RATE, MIN_RATE, MAX_DELAY_SEC, DELAY_PRESETS,
  clampRate, clampDelay, type Settings,
} from '@/lib/settings';
import type { PopupMessage, RecordingReply } from '@/lib/messages';
import { SOUND_TYPES } from '@/lib/sound-types';

const PRESETS = [1, 1.5, 2];
/**
 * The "Recording for tuning" section is a developer tool (see README, "Tuning the heuristic").
 * Hidden by default; set to true and rebuild to record data for `npm run fit`.
 */
const SHOW_RECORDING = false;
const app = document.getElementById('app')!;
let settings: Settings = defaultSettings();

// Recording section: updated on its own (polled), so typing in other fields is not disturbed.
const recBox = document.createElement('section');
let recReply: RecordingReply | null = null;
let recNote: { key: MessageKey; params?: Record<string, string | number> } | null = null;

async function sendToTab(msg: PopupMessage): Promise<RecordingReply | null> {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) return null;
    return ((await browser.tabs.sendMessage(tab.id, msg)) as RecordingReply | undefined) ?? null;
  } catch {
    return null; // no content script in this tab (not YouTube, or opened before an update)
  }
}

async function refreshRecording(msg: PopupMessage = { type: 'recording:status' }): Promise<void> {
  recReply = await sendToTab(msg);
  if (!recReply) recNote = { key: 'rec.noTab' };
  else if (msg.type === 'recording:stop')
    recNote = recReply.savedFile
      ? { key: 'rec.saved', params: { samples: recReply.savedSamples ?? 0, file: recReply.savedFile } }
      : { key: 'rec.empty' };
  else if (msg.type === 'recording:start' || recNote?.key === 'rec.noTab') recNote = null;
  renderRecording();
}

function renderRecording(): void {
  const tr = (key: MessageKey, params?: Record<string, string | number>) => t(key, settings.language, params);
  const r = recReply;
  const status = !r
    ? ''
    : r.active
      ? tr('rec.active', { samples: r.samples, videos: r.videos, minutes: Math.floor(r.seconds / 60) })
      : tr('rec.idle');
  const button = r?.active
    ? h('button', { className: 'rec-button active', onclick: () => refreshRecording({ type: 'recording:stop' }) }, tr('rec.stop'))
    : h('button', { className: 'rec-button', disabled: !r, onclick: () => refreshRecording({ type: 'recording:start' }) }, tr('rec.start'));
  recBox.replaceChildren(
    h('h2', {}, tr('rec.title')),
    h('div', { className: 'rec-row' }, button, h('span', { className: r?.active ? 'rec-status live' : 'rec-status' }, status)),
    ...(recNote ? [h('p', { className: 'hint' }, tr(recNote.key, recNote.params))] : []),
    h('p', { className: 'hint' }, tr('rec.hint')),
  );
}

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
          h('option', { value: c.id, selected: c.id === s.classifierId, disabled: !c.available }, tr(c.labelKey)),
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

  const delayPresetKeys = { fast: 'popup.delayFast', normal: 'popup.delayNormal', stable: 'popup.delayStable' } as const;
  const delays = h(
    'section',
    {},
    h('h2', {}, tr('popup.delays')),
    h(
      'div',
      { className: 'presets wide' },
      ...Object.entries(DELAY_PRESETS).map(([name, preset]) =>
        h(
          'button',
          {
            className: SOUND_TYPES.every((t) => s.delays[t.id] === preset[t.id]) ? 'active' : '',
            onclick: () => update((n) => (n.delays = { ...preset })),
          },
          tr(delayPresetKeys[name as keyof typeof delayPresetKeys]),
        ),
      ),
    ),
  );
  for (const type of SOUND_TYPES) {
    const dot = h('span', { className: 'dot' });
    dot.style.background = type.color;
    delays.append(
      h(
        'label',
        { className: 'row' },
        h('span', { className: 'type-name' }, dot, tr(type.labelKey)),
        h('input', {
          type: 'number',
          min: '0',
          max: String(MAX_DELAY_SEC),
          step: '0.1',
          value: String(s.delays[type.id]),
          onchange: (e: Event) => {
            const num = Number((e.target as HTMLInputElement).value.replace(',', '.'));
            if (Number.isFinite(num)) void update((n) => (n.delays[type.id] = clampDelay(num)));
            else render();
          },
        }),
      ),
    );
  }
  delays.append(h('p', { className: 'hint' }, tr('popup.delaysHint')));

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

  if (SHOW_RECORDING) renderRecording();
  app.replaceChildren(header, general, rates, delays, display, ...(SHOW_RECORDING ? [recBox] : []));
}

void (async () => {
  settings = await loadSettings();
  render();
  if (SHOW_RECORDING) {
    await refreshRecording();
    setInterval(() => void refreshRecording(), 1000);
  }
  watchSettings((next) => {
    if (JSON.stringify(next) !== JSON.stringify(settings)) {
      settings = next;
      render();
    }
  });
})();
