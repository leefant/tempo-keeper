import { t, type MessageKey } from '@/lib/i18n';
import { CLASSIFIERS } from '@/lib/classifiers/registry';
import type { PipelineState } from '@/lib/pipeline';
import type { Settings } from '@/lib/settings-schema';
import { SOUND_TYPES, getSoundType, type SoundTypeId } from '@/lib/sound-types';

const HISTORY_SEC = 30;
const GRAPH_W = 260;
const GRAPH_H = 64;
const BAND_H = 6;

interface Sample {
  t: number;
  scores: Partial<Record<SoundTypeId, number>>;
  current: SoundTypeId | null;
}

const CSS = `
:host { all: initial; }
.root {
  position: absolute; top: 12px; left: 12px; z-index: 60;
  pointer-events: none; user-select: none;
  font: 12px/1.35 Roboto, Arial, sans-serif; color: #fff;
  background: rgba(0, 0, 0, 0.62); border-radius: 8px; padding: 6px 8px;
  display: flex; flex-direction: column; gap: 4px; max-width: ${GRAPH_W + 16}px;
}
.root[hidden] { display: none; }
.badge { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.dot { width: 10px; height: 10px; border-radius: 50%; flex: none; background: #777; }
.type { font-weight: 600; }
.muted { opacity: 0.7; }
.status { padding: 0 5px; border-radius: 4px; background: rgba(255,255,255,0.18); }
canvas { display: block; width: ${GRAPH_W}px; height: ${GRAPH_H}px; }
.legend { display: flex; gap: 10px; }
.legend span::before { content: ''; display: inline-block; width: 8px; height: 2px; margin: 0 4px 3px 0; background: var(--c); }
.debug { font: 10px/1.3 ui-monospace, Menlo, monospace; opacity: 0.75; white-space: pre-wrap; }
`;

/** Indicator badge + probability graph rendered in a shadow root inside the YouTube player. */
export class Overlay {
  private readonly host: HTMLDivElement;
  private readonly root: HTMLDivElement;
  private readonly dot: HTMLSpanElement;
  private readonly typeEl: HTMLSpanElement;
  private readonly infoEl: HTMLSpanElement;
  private readonly statusEl: HTMLSpanElement;
  private readonly graphBox: HTMLDivElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly legend: HTMLDivElement;
  private readonly debugEl: HTMLDivElement;
  private history: Sample[] = [];
  private state: PipelineState | null = null;
  private drawPending = false;

  constructor(private settings: Settings) {
    this.host = document.createElement('div');
    this.host.setAttribute('data-tempo-keeper', '');
    const shadow = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.append(style);

    this.root = el('div', 'root');
    const badge = el('div', 'badge');
    this.dot = el('span', 'dot');
    this.typeEl = el('span', 'type');
    this.infoEl = el('span', 'muted');
    this.statusEl = el('span', 'status');
    badge.append(this.dot, this.typeEl, this.infoEl, this.statusEl);

    this.graphBox = el('div', '');
    this.canvas = document.createElement('canvas');
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = GRAPH_W * dpr;
    this.canvas.height = GRAPH_H * dpr;
    this.legend = el('div', 'legend muted');
    this.debugEl = el('div', 'debug');
    this.graphBox.append(this.canvas, this.legend, this.debugEl);

    this.root.append(badge, this.graphBox);
    shadow.append(this.root);
    this.applySettings();
  }

  /** Makes sure the overlay lives inside the given player container. */
  mount(container: Element): void {
    if (this.host.parentElement !== container) container.append(this.host);
  }

  unmount(): void {
    this.host.remove();
  }

  clearHistory(): void {
    this.history = [];
    this.scheduleDraw();
  }

  setSettings(settings: Settings): void {
    this.settings = settings;
    this.applySettings();
    if (this.state) this.render(this.state);
  }

  update(state: PipelineState, sample: boolean): void {
    this.state = state;
    if (sample) {
      const now = performance.now();
      this.history.push({ t: now, scores: { ...state.smoothed }, current: state.current });
      const cutoff = now - HISTORY_SEC * 1000;
      while (this.history.length && this.history[0].t < cutoff) this.history.shift();
    }
    this.render(state);
  }

  private applySettings(): void {
    const s = this.settings;
    this.root.hidden = !s.showIndicator;
    this.graphBox.hidden = !s.showGraph;
    this.graphBox.style.display = s.showGraph ? '' : 'none';
    this.legend.replaceChildren(
      ...SOUND_TYPES.map((type) => {
        const span = document.createElement('span');
        span.style.setProperty('--c', type.color);
        span.textContent = t(type.labelKey, s.language);
        return span;
      }),
    );
  }

  private render(state: PipelineState): void {
    const lang = this.settings.language;
    if (!this.settings.showIndicator) return;
    const type = state.current ? getSoundType(state.current) : null;
    this.dot.style.background = type?.color ?? '#777';
    this.typeEl.textContent = type ? t(type.labelKey, lang) : t('type.unknown', lang);
    const conf = state.current ? state.smoothed[state.current] : undefined;
    const classifier = CLASSIFIERS.find((c) => c.id === state.classifierId);
    const parts = [
      conf !== undefined ? `${Math.round(conf * 100)}%` : '',
      `${formatRate(state.rate)}×`,
      classifier ? t(classifier.labelKey, lang).split(' (')[0] : '',
    ];
    this.infoEl.textContent = parts.filter(Boolean).join(' · ');

    const statusKey: Partial<Record<PipelineState['status'], MessageKey>> = {
      manual: 'overlay.manual',
      disabled: 'overlay.disabled',
      noAudio: 'overlay.noAudio',
      loading: 'overlay.loadingModel',
      error: 'overlay.modelError',
    };
    const key = statusKey[state.status];
    this.statusEl.hidden = !key;
    this.statusEl.style.display = key ? '' : 'none';
    this.statusEl.textContent = key ? t(key, lang) : '';

    if (this.settings.showGraph) {
      this.debugEl.textContent = Object.entries(state.debug)
        .map(([k, v]) => `${k}=${typeof v === 'number' ? v.toFixed(2) : v}`)
        .join('  ');
      this.scheduleDraw();
    }
  }

  private scheduleDraw(): void {
    if (this.drawPending) return;
    this.drawPending = true;
    requestAnimationFrame(() => {
      this.drawPending = false;
      this.draw();
    });
  }

  private draw(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, GRAPH_W, GRAPH_H);

    const plotH = GRAPH_H - BAND_H - 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, plotH / 2 + 0.5);
    ctx.lineTo(GRAPH_W, plotH / 2 + 0.5);
    ctx.stroke();

    const h = this.history;
    if (h.length < 2) return;
    const now = performance.now();
    const x = (ts: number) => GRAPH_W - ((now - ts) / (HISTORY_SEC * 1000)) * GRAPH_W;

    // Accepted type as a band at the bottom.
    for (let i = 0; i < h.length - 1; i++) {
      const cur = h[i].current;
      if (!cur) continue;
      ctx.fillStyle = getSoundType(cur).color;
      ctx.fillRect(x(h[i].t), GRAPH_H - BAND_H, Math.max(1, x(h[i + 1].t) - x(h[i].t)), BAND_H);
    }

    // Probability lines.
    ctx.lineWidth = 1.5;
    for (const type of SOUND_TYPES) {
      ctx.strokeStyle = type.color;
      ctx.beginPath();
      let started = false;
      for (const s of h) {
        const v = s.scores[type.id];
        if (v === undefined) continue;
        const px = x(s.t);
        const py = plotH - v * plotH + 1;
        if (started) ctx.lineTo(px, py);
        else {
          ctx.moveTo(px, py);
          started = true;
        }
      }
      ctx.stroke();
    }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}

function formatRate(rate: number): string {
  return rate.toFixed(2).replace(/\.?0+$/, '');
}
