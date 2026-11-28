import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import { loadGraphModel } from '@tensorflow/tfjs-converter';
import { expandRanges, YAMNET_NUM_CLASSES, YAMNET_TYPE_CLASSES } from '@/lib/classifiers/yamnet-classes';
import { parseClassMap, predictScores } from '@/lib/ml/yamnet-model';

const MODEL_DIR = join(__dirname, '..', 'public', 'models', 'yamnet');
const hasModel = existsSync(join(MODEL_DIR, 'model.json'));

describe('YAMNet class mapping', () => {
  const names = parseClassMap(readFileSync(join(MODEL_DIR, 'yamnet_class_map.csv'), 'utf8'));

  it('parses all 521 class names', () => {
    expect(names.length).toBe(YAMNET_NUM_CLASSES);
    expect(names[0]).toBe('Speech');
    expect(names[1]).toBe('Child speech, kid speaking');
  });

  it('maps the expected classes to each sound type', () => {
    const of = (type: keyof typeof YAMNET_TYPE_CLASSES) => expandRanges(YAMNET_TYPE_CLASSES[type]).map((i) => names[i]);
    expect(of('speech')).toEqual(expect.arrayContaining(['Speech', 'Conversation', 'Narration, monologue']));
    expect(of('music')).toEqual(expect.arrayContaining(['Music', 'Guitar', 'Electric guitar', 'Piano', 'Singing', 'Scary music', 'Distortion']));
    expect(of('silence')).toEqual(['Silence']);
  });

  it('does not assign a class to two types', () => {
    const all = Object.values(YAMNET_TYPE_CLASSES).flatMap(expandRanges);
    expect(new Set(all).size).toBe(all.length);
  });
});

/** Same deterministic input as scripts/convert-yamnet.py. */
function testSignal(): Float32Array {
  const n = 24000;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / 16000;
    let s = 0;
    for (const f of [220, 277.18, 329.63]) for (let h = 1; h <= 4; h++) s += Math.sin(2 * Math.PI * f * h * t) / (h * 4);
    x[i] = 0.25 * s;
  }
  return x;
}

describe.skipIf(!hasModel)('YAMNet TF.js model', () => {
  it('matches the reference output of the original TensorFlow model', async () => {
    await tf.setBackend('cpu');
    const modelJson = JSON.parse(readFileSync(join(MODEL_DIR, 'model.json'), 'utf8'));
    const weightSpecs = modelJson.weightsManifest.flatMap((g: { weights: unknown[] }) => g.weights);
    const buffers = modelJson.weightsManifest.flatMap((g: { paths: string[] }) => g.paths.map((p) => readFileSync(join(MODEL_DIR, p))));
    const weightData = new Uint8Array(Buffer.concat(buffers)).buffer;
    const model = await loadGraphModel(
      tf.io.fromMemory({ modelTopology: modelJson.modelTopology, weightSpecs, weightData, format: modelJson.format, generatedBy: modelJson.generatedBy, convertedBy: modelJson.convertedBy, signature: modelJson.signature, userDefinedMetadata: modelJson.userDefinedMetadata }),
    );

    const scores = await predictScores(model, testSignal());
    expect(scores.length).toBe(YAMNET_NUM_CLASSES);

    const ref: { top: [number, number][] } = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'yamnet-reference.json'), 'utf8'));
    for (const [idx, p] of ref.top.slice(0, 5)) expect(Math.abs(scores[idx] - p), `class ${idx}`).toBeLessThan(0.01);
    const topIdx = scores.indexOf(Math.max(...scores));
    expect(topIdx).toBe(ref.top[0][0]);
  }, 60_000);
});
