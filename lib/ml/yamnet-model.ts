import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import { loadGraphModel, type GraphModel } from '@tensorflow/tfjs-converter';

export const YAMNET_SAMPLE_RATE = 16000;

export interface YamnetModel {
  model: GraphModel;
  classNames: string[];
  backend: string;
}

let cache: Promise<YamnetModel> | null = null;

/** Picks WebGL (GPU) when available, otherwise the CPU backend. */
async function initBackend(): Promise<string> {
  for (const name of ['webgl', 'cpu']) {
    try {
      if (await tf.setBackend(name)) {
        await tf.ready();
        return name;
      }
    } catch {
      /* try next */
    }
  }
  throw new Error('No TensorFlow.js backend available');
}

export function parseClassMap(csv: string): string[] {
  const names: string[] = [];
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    const m = line.match(/^(\d+),[^,]*,(.*)$/);
    if (m) names[Number(m[1])] = m[2].replace(/^"|"$/g, '');
  }
  return names;
}

/** Loads the model once per page and warms it up. */
export function loadYamnet(modelUrl: string): Promise<YamnetModel> {
  if (!cache) {
    cache = (async () => {
      const backend = await initBackend();
      const model = await loadGraphModel(modelUrl);
      const csvUrl = modelUrl.replace(/model\.json$/, 'yamnet_class_map.csv');
      const classNames = parseClassMap(await (await fetch(csvUrl)).text());
      // Warm-up: compiles shaders / allocates buffers so the first real inference is fast.
      const warm = tf.zeros([YAMNET_SAMPLE_RATE]);
      const out = model.predict(warm) as tf.Tensor | tf.Tensor[];
      tf.dispose([warm, out]);
      return { model, classNames, backend };
    })();
    cache.catch(() => (cache = null));
  }
  return cache;
}

/** Runs YAMNet on 16 kHz mono audio and returns class scores averaged over patches. */
export async function predictScores(model: GraphModel, waveform: Float32Array): Promise<Float32Array> {
  const result = tf.tidy(() => {
    const out = model.predict(tf.tensor1d(waveform)) as tf.Tensor | tf.Tensor[] | tf.NamedTensorMap;
    const scores = out instanceof tf.Tensor ? out : Array.isArray(out) ? out[0] : out['scores'];
    return tf.mean(scores, 0);
  });
  const data = (await result.data()) as Float32Array;
  result.dispose();
  return data;
}
