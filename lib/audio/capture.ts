/**
 * Taps the audio of a <video> element via the Web Audio API.
 *
 * Important constraints:
 * - createMediaElementSource() can be called only once per element, after which the element's
 *   audio is routed through the AudioContext. YouTube reuses its <video>, so sources are cached.
 * - If the AudioContext is suspended, the user hears nothing. Therefore the element is only
 *   hooked up once the context is actually running (after a user gesture if needed).
 */

export type PcmCallback = (pcm: Float32Array) => void;
export type TapMode = 'worklet' | 'script-processor';

let sharedContext: AudioContext | null = null;
let workletLoaded: Promise<boolean> | null = null;
const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

function getContext(): AudioContext {
  if (!sharedContext) sharedContext = new AudioContext({ latencyHint: 'playback' });
  return sharedContext;
}

/** Resolves when the context is running; resumes on the first user gesture if necessary. */
async function ensureRunning(ctx: AudioContext): Promise<void> {
  if (ctx.state === 'running') return;
  try {
    await ctx.resume();
  } catch {
    /* needs a gesture */
  }
  if ((ctx.state as AudioContextState) === 'running') return;
  await new Promise<void>((resolve) => {
    const events = ['pointerdown', 'keydown'] as const;
    const onGesture = async () => {
      try {
        await ctx.resume();
      } catch {
        return;
      }
      if (ctx.state === 'running') {
        events.forEach((e) => window.removeEventListener(e, onGesture, true));
        resolve();
      }
    };
    events.forEach((e) => window.addEventListener(e, onGesture, true));
  });
}

function loadWorklet(ctx: AudioContext, url: string): Promise<boolean> {
  if (!workletLoaded) {
    workletLoaded = ctx.audioWorklet
      .addModule(url)
      .then(() => true)
      .catch((err) => {
        console.warn('[tempo-keeper] AudioWorklet unavailable, falling back to ScriptProcessor', err);
        return false;
      });
  }
  return workletLoaded;
}

export class AudioTap {
  private node: AudioNode | null = null;
  private sink: GainNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private stopped = false;
  mode: TapMode | null = null;

  constructor(
    private readonly video: HTMLMediaElement,
    private readonly workletUrl: string,
    private readonly onPcm: PcmCallback,
  ) {}

  get sampleRate(): number {
    return getContext().sampleRate;
  }

  /** Starts tapping. Resolves once audio is flowing (may wait for a user gesture). */
  async start(): Promise<void> {
    const ctx = getContext();
    await ensureRunning(ctx);
    if (this.stopped) return;

    let source = sources.get(this.video);
    if (!source) {
      source = ctx.createMediaElementSource(this.video);
      source.connect(ctx.destination); // keep the audio audible
      sources.set(this.video, source);
    }
    this.source = source;

    // Nodes must be pulled by the graph to run: route the tap into a muted gain → destination.
    this.sink = ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(ctx.destination);

    if (await loadWorklet(ctx, this.workletUrl)) {
      if (this.stopped) return;
      const node = new AudioWorkletNode(ctx, 'pcm-tap', { numberOfInputs: 1, numberOfOutputs: 1 });
      node.port.onmessage = (e: MessageEvent<Float32Array>) => this.onPcm(e.data);
      this.node = node;
      this.mode = 'worklet';
    } else {
      const sp = ctx.createScriptProcessor(2048, 2, 1);
      sp.onaudioprocess = (e) => {
        const input = e.inputBuffer;
        const out = new Float32Array(input.length);
        for (let c = 0; c < input.numberOfChannels; c++) {
          const ch = input.getChannelData(c);
          for (let i = 0; i < ch.length; i++) out[i] += ch[i] / input.numberOfChannels;
        }
        this.onPcm(out);
      };
      this.node = sp;
      this.mode = 'script-processor';
    }
    source.connect(this.node);
    this.node.connect(this.sink);
  }

  stop(): void {
    this.stopped = true;
    if (this.node) {
      try {
        this.source?.disconnect(this.node);
      } catch {
        /* already disconnected */
      }
      this.node.disconnect();
      if (this.node instanceof AudioWorkletNode) this.node.port.onmessage = null;
      if (this.node instanceof ScriptProcessorNode) this.node.onaudioprocess = null;
    }
    this.sink?.disconnect();
    this.node = null;
    this.sink = null;
    // The source stays connected to the destination: the element must remain audible.
  }
}
