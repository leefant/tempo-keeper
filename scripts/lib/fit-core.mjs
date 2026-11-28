// Core of the heuristic tuning: labelling with YAMNet, logistic regression, evaluation and
// patching HEURISTIC_PARAMS. Plain JS (no dependencies) so the CLI runs with bare Node;
// covered by tests/fit-core.test.ts.

/** Heuristic feature name (HEURISTIC_PARAMS.features) → field in a recording row's `h`. */
export const FEATURES = /** @type {const} */ ({
  lowEnergyRatio: 'ler',
  hzcrr: 'hzcrr',
  modulation4Hz: 'mod4',
  fluxCv: 'fluxCv',
});
export const FEATURE_NAMES = Object.keys(FEATURES);
/** Same clipping as the heuristic applies to normalised features. */
export const CLIP = 3;

/**
 * Turns YAMNet's answer into a label: 'speech' | 'music' | 'silence', or null when YAMNet is
 * unsure (no type reaches `minConfidence` after normalisation), nothing was recognised, or an ad played.
 */
export function labelRow(row, minConfidence = 0.6, minRaw = 0.15) {
  if (row.ad) return null;
  const { speech, music, silence } = row.y;
  const sum = speech + music + silence;
  if (!(sum > 0) || Math.max(speech, music, silence) < minRaw) return null;
  const p = { speech: speech / sum, music: music / sum, silence: silence / sum };
  const best = /** @type {'speech'|'music'|'silence'} */ (Object.keys(p).reduce((a, b) => (p[b] > p[a] ? b : a)));
  return p[best] >= minConfidence ? best : null;
}

export function featureVector(row) {
  return FEATURE_NAMES.map((name) => row.h[FEATURES[name]]);
}

/** Speech-vs-music dataset (silence is handled by separate thresholds in the heuristic). */
export function buildDataset(rows, minConfidence) {
  const counts = { speech: 0, music: 0, silence: 0, unsure: 0, ads: 0 };
  const X = [];
  const y = [];
  const z = [];
  const groups = [];
  for (const row of rows) {
    if (row.ad) {
      counts.ads++;
      continue;
    }
    const label = labelRow(row, minConfidence);
    if (label === null) counts.unsure++;
    else counts[label]++;
    if (label !== 'speech' && label !== 'music') continue;
    const x = featureVector(row);
    if (x.some((v) => !Number.isFinite(v))) continue;
    X.push(x);
    y.push(label === 'speech' ? 1 : 0);
    z.push(row.h.z);
    groups.push(row.video || '?');
  }
  return { X, y, z, groups, counts };
}

export function standardizer(X) {
  const d = X[0]?.length ?? 0;
  const mean = new Array(d).fill(0);
  const std = new Array(d).fill(0);
  for (const x of X) for (let j = 0; j < d; j++) mean[j] += x[j] / X.length;
  for (const x of X) for (let j = 0; j < d; j++) std[j] += (x[j] - mean[j]) ** 2 / X.length;
  for (let j = 0; j < d; j++) std[j] = Math.sqrt(std[j]) || 1;
  return { mean, std };
}

export function transform(X, { mean, std }) {
  return X.map((x) => x.map((v, j) => Math.max(-CLIP, Math.min(CLIP, (v - mean[j]) / std[j]))));
}

const sigmoid = (v) => 1 / (1 + Math.exp(-v));

/** Logistic regression by full-batch gradient descent, classes balanced by sample weights. */
export function fitLogistic(Xs, y, { l2 = 0.01, iters = 3000, lr = 0.5 } = {}) {
  const n = Xs.length;
  const d = Xs[0].length;
  const pos = y.reduce((a, b) => a + b, 0);
  const wPos = n / (2 * Math.max(1, pos));
  const wNeg = n / (2 * Math.max(1, n - pos));
  const w = new Array(d).fill(0);
  let b = 0;
  for (let it = 0; it < iters; it++) {
    const gw = new Array(d).fill(0);
    let gb = 0;
    for (let i = 0; i < n; i++) {
      let s = b;
      for (let j = 0; j < d; j++) s += w[j] * Xs[i][j];
      const err = (sigmoid(s) - y[i]) * (y[i] ? wPos : wNeg);
      for (let j = 0; j < d; j++) gw[j] += err * Xs[i][j];
      gb += err;
    }
    for (let j = 0; j < d; j++) w[j] -= lr * (gw[j] / n + l2 * w[j]);
    b -= lr * (gb / n);
  }
  return { w, b };
}

export function predictZ(Xs, { w, b }) {
  return Xs.map((x) => x.reduce((s, v, j) => s + w[j] * v, b));
}

/** Accuracy and confusion of "z > 0 means speech" against labels (1 = speech). */
export function evaluate(zs, y) {
  const c = { speechAsSpeech: 0, speechAsMusic: 0, musicAsMusic: 0, musicAsSpeech: 0 };
  zs.forEach((z, i) => {
    const pred = z > 0 ? 1 : 0;
    if (y[i]) pred ? c.speechAsSpeech++ : c.speechAsMusic++;
    else pred ? c.musicAsSpeech++ : c.musicAsMusic++;
  });
  const n = zs.length || 1;
  const speechRecall = c.speechAsSpeech / Math.max(1, c.speechAsSpeech + c.speechAsMusic);
  const musicRecall = c.musicAsMusic / Math.max(1, c.musicAsMusic + c.musicAsSpeech);
  return {
    n: zs.length,
    accuracy: (c.speechAsSpeech + c.musicAsMusic) / n,
    balancedAccuracy: (speechRecall + musicRecall) / 2,
    speechRecall,
    musicRecall,
    confusion: c,
  };
}

/**
 * Normalisation scale = SCALE_SHRINK × standard deviation. With clipping at ±CLIP this makes each
 * feature saturate at about ±1 std, like the hand-tuned weights did: a single extreme value
 * (a loud drum hit, a long pause) cannot outvote the other features. On real recordings this
 * beat both plain standardisation and the hand-tuned weights in leave-one-video-out tests.
 */
export const SCALE_SHRINK = 1 / 3;

/** Normalisation + logistic regression on the given rows. */
export function fitModel(X, y, opts) {
  const s = standardizer(X);
  const norm = { mean: s.mean, std: s.std.map((v) => v * SCALE_SHRINK) };
  return { norm, model: fitLogistic(transform(X, norm), y, opts) };
}

/**
 * Cross-validation fold of every row: one fold per video when there are 3+ videos (so the
 * score reflects unseen videos), otherwise 5 folds of interleaved 40-row time blocks.
 */
export function foldIds(groups) {
  const videos = [...new Set(groups)].sort();
  const byVideo = videos.length >= 3;
  const folds = byVideo ? groups.map((g) => videos.indexOf(g)) : groups.map((_, i) => Math.floor(i / 40) % 5);
  return { folds, count: byVideo ? videos.length : 5, byVideo };
}

/**
 * Out-of-fold predictions: each row is scored by a model fitted without its fold.
 * Returns the current heuristic's and the fitted model's results on the same rows.
 */
export function crossValidate({ X, y, z, groups }, opts) {
  const { folds, count, byVideo } = foldIds(groups);
  const zFit = new Array(y.length).fill(0);
  for (let k = 0; k < count; k++) {
    const train = [];
    const test = [];
    folds.forEach((f, i) => (f === k ? test : train).push(i));
    const ys = train.map((i) => y[i]);
    if (test.length === 0 || !ys.includes(0) || !ys.includes(1)) continue;
    const { norm, model } = fitModel(train.map((i) => X[i]), ys, opts);
    predictZ(transform(test.map((i) => X[i]), norm), model).forEach((v, j) => (zFit[test[j]] = v));
  }
  return { byVideo, folds: count, before: evaluate(z, y), after: evaluate(zFit, y) };
}

/** Converts a fit on standardised features into HEURISTIC_PARAMS form. */
export function toHeuristicParams({ mean, std }, { w, b }) {
  const r = (v, k = 4) => Math.round(v * 10 ** k) / 10 ** k;
  const features = {};
  FEATURE_NAMES.forEach((name, j) => (features[name] = { center: r(mean[j]), scale: r(std[j]), weight: r(w[j], 3) }));
  return { features, bias: r(b, 3) };
}

/** Replaces the `features: {...}` and `bias:` entries of HEURISTIC_PARAMS in heuristic.ts source. */
export function applyParamsToSource(src, params) {
  const re = /( {2}features: \{\n)[\s\S]*?\n( {2}\},\n {2}bias: )[^,\n]+,/;
  if (!re.test(src)) throw new Error('Could not find HEURISTIC_PARAMS.features / bias in heuristic.ts');
  const lines = FEATURE_NAMES.map((name) => {
    const f = params.features[name];
    return `    ${name}: { center: ${f.center}, scale: ${f.scale}, weight: ${f.weight} },`;
  }).join('\n');
  return src.replace(re, (_, head, tail) => `${head}${lines}\n${tail}${params.bias},`);
}

/** Mean and standard deviation of each raw feature per class: shows how well it separates them. */
export function classStats(X, y) {
  return FEATURE_NAMES.map((name, j) => {
    const of = (cls) => X.filter((_, i) => y[i] === cls).map((x) => x[j]);
    const st = (arr) => {
      const m = arr.reduce((a, b) => a + b, 0) / Math.max(1, arr.length);
      const sd = Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, arr.length));
      return { mean: m, std: sd };
    };
    return { name, speech: st(of(1)), music: st(of(0)) };
  });
}

/** How the heuristic's silence detection agrees with YAMNet's "Silence". */
export function silenceAgreement(rows, minConfidence) {
  const c = { both: 0, onlyYamnet: 0, onlyHeuristic: 0 };
  for (const row of rows) {
    if (row.ad) continue;
    const y = labelRow(row, minConfidence) === 'silence';
    const h = row.h.silence > 0.5;
    if (y && h) c.both++;
    else if (y) c.onlyYamnet++;
    else if (h) c.onlyHeuristic++;
  }
  return c;
}
