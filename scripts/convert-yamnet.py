#!/usr/bin/env python3
"""
Converts Google's official YAMNet (Keras weights + model code from tensorflow/models)
into a TensorFlow.js graph model, and writes a reference output for the JS test.

The ready-made TF.js YAMNet is no longer downloadable from TF Hub / Kaggle, so we convert it.
This is a one-time step; the result is committed to public/models/yamnet/.

Requirements (Python 3.10): tensorflow-cpu==2.15.1, tensorflowjs==4.17.0 (installed with --no-deps),
tensorflow-hub, h5py, packaging, six.

Inputs (download into SRC_DIR):
  https://raw.githubusercontent.com/tensorflow/models/master/research/audioset/yamnet/{params,yamnet,features}.py
  https://raw.githubusercontent.com/tensorflow/models/master/research/audioset/yamnet/yamnet_class_map.csv
  https://storage.googleapis.com/audioset/yamnet.h5

Usage: python3 scripts/convert-yamnet.py SRC_DIR WORK_DIR
"""
import json
import os
import shutil
import sys

import numpy as np

src_dir, work_dir = sys.argv[1], sys.argv[2]
sys.path.insert(0, src_dir)

import tensorflow as tf  # noqa: E402

try:
    import tf_keras  # noqa: F401  (TF >= 2.16)
except ImportError:  # TF 2.15: Keras 2 is tf.keras; upstream yamnet.py imports tf_keras
    sys.modules['tf_keras'] = tf.keras
    sys.modules['tf_keras.layers'] = tf.keras.layers

import params as yamnet_params  # noqa: E402
import yamnet as yamnet_lib  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(REPO, 'public', 'models', 'yamnet')
FIXTURE = os.path.join(REPO, 'tests', 'fixtures', 'yamnet-reference.json')

params = yamnet_params.Params()
model = yamnet_lib.yamnet_frames_model(params)
model.load_weights(os.path.join(src_dir, 'yamnet.h5'))


class Yamnet(tf.Module):
    def __init__(self, m):
        super().__init__()
        self.m = m

    @tf.function(input_signature=[tf.TensorSpec(shape=[None], dtype=tf.float32, name='waveform')])
    def serve(self, waveform):
        scores, _embeddings, _spectrogram = self.m(waveform)
        return {'scores': scores}


module = Yamnet(model)
saved_dir = os.path.join(work_dir, 'yamnet_saved_model')
shutil.rmtree(saved_dir, ignore_errors=True)
tf.saved_model.save(module, saved_dir, signatures={'serving_default': module.serve})

# tensorflowjs imports these unconditionally, but they are not needed for this model.
import types  # noqa: E402

for _name in ('tensorflow_decision_forests', 'jax', 'jax.experimental', 'jax.experimental.jax2tf'):
    try:
        __import__(_name)
    except ImportError:
        sys.modules[_name] = types.ModuleType(_name)

from tensorflowjs.converters import tf_saved_model_conversion_v2  # noqa: E402

shutil.rmtree(OUT_DIR, ignore_errors=True)
tf_saved_model_conversion_v2.convert_tf_saved_model(
    saved_dir,
    OUT_DIR,
    signature_def='serving_default',
    saved_model_tags='serve',
    # No weight quantization: float16 shifted YAMNet scores by up to ~0.15 vs the original model.
)
shutil.copy(os.path.join(src_dir, 'yamnet_class_map.csv'), os.path.join(OUT_DIR, 'yamnet_class_map.csv'))


def test_signal():
    """Deterministic 1.5 s @16 kHz test input; must match tests/yamnet.test.ts."""
    n = 24000
    t = np.arange(n, dtype=np.float64) / 16000.0
    x = np.zeros(n)
    for f in (220.0, 277.18, 329.63):
        for h in range(1, 5):
            x += np.sin(2 * np.pi * f * h * t) / (h * 4)
    x *= 0.25
    return x.astype(np.float32)


scores = module.serve(tf.constant(test_signal()))['scores'].numpy()
mean = scores.mean(axis=0)
top = np.argsort(-mean)[:10]
os.makedirs(os.path.dirname(FIXTURE), exist_ok=True)
with open(FIXTURE, 'w') as f:
    json.dump({'patches': int(scores.shape[0]), 'top': [[int(i), float(mean[i])] for i in top]}, f, indent=2)
print('wrote', OUT_DIR, 'and', FIXTURE)
print('reference top classes:', [(int(i), round(float(mean[i]), 3)) for i in top[:5]])
