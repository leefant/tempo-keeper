#!/usr/bin/env node
// Tunes the heuristic classifier on recordings made with the extension's recording mode.
// YAMNet's answers serve as labels; a logistic regression fits the heuristic's weights.
//
// Usage:
//   npm run fit                          # all data/recordings/*.json
//   npm run fit -- file1.json file2.json
//   npm run fit -- --apply               # also write the new weights into lib/classifiers/heuristic.ts
//   npm run fit -- --min-confidence 0.7  # how sure YAMNet must be for a row to be used (default 0.6)
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  applyParamsToSource, buildDataset, classStats, crossValidate, fitModel, silenceAgreement, toHeuristicParams,
} from './lib/fit-core.mjs';

const MIN_PER_CLASS = 200;
const HEURISTIC_TS = 'lib/classifiers/heuristic.ts';
const REPORT = 'data/fit-report.json';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const force = args.includes('--force');
const mcIdx = args.indexOf('--min-confidence');
const minConfidence = mcIdx >= 0 ? Number(args[mcIdx + 1]) : 0.6;
let files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--min-confidence');
if (files.length === 0) {
  const dir = 'data/recordings';
  files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => join(dir, f)) : [];
}
if (files.length === 0) {
  console.error('No recordings found. Put files from the recording mode into data/recordings/ or pass them as arguments.');
  process.exit(1);
}

const rows = [];
let currentParams = null;
for (const f of files) {
  const data = JSON.parse(readFileSync(f, 'utf8'));
  if (data.format !== 'tempo-keeper-recording') {
    console.error(`${f}: not a Tempo Keeper recording, skipped`);
    continue;
  }
  rows.push(...data.rows);
  currentParams = data.heuristicParams ?? currentParams;
}

const pct = (v) => `${(v * 100).toFixed(1)}%`;
const fmt = (v) => v.toFixed(3);
const ds = buildDataset(rows, minConfidence);
const speechN = ds.y.filter(Boolean).length;
const musicN = ds.y.length - speechN;

console.log(`\nRecordings: ${files.length} file(s), ${rows.length} rows, ${new Set(ds.groups).size} video(s)`);
console.log(`YAMNet labels (confidence ≥ ${minConfidence}): speech ${ds.counts.speech}, music ${ds.counts.music}, ` +
  `silence ${ds.counts.silence}, unsure ${ds.counts.unsure}, ads skipped ${ds.counts.ads}`);

if (speechN < 2 || musicN < 2) {
  console.error('\nNot enough speech and music rows to fit anything. Record videos that have both talking and playing.');
  process.exit(1);
}
const enough = speechN >= MIN_PER_CLASS && musicN >= MIN_PER_CLASS;
if (!enough) console.warn(`\n⚠ Little data (need ≥ ${MIN_PER_CLASS} rows of each class): the result is unreliable.`);

console.log('\nFeatures per class (mean ± std) — the further apart, the more useful:');
for (const s of classStats(ds.X, ds.y)) {
  console.log(`  ${s.name.padEnd(15)} speech ${fmt(s.speech.mean)} ± ${fmt(s.speech.std)}   music ${fmt(s.music.mean)} ± ${fmt(s.music.std)}`);
}

// Cross-validation: every row is scored by weights fitted without its video (or time block).
const { byVideo, folds, before, after } = crossValidate(ds);

console.log(`\nAgreement with YAMNet on held-out data (${ds.y.length} rows, ` +
  `${byVideo ? `each of ${folds} videos left out in turn` : `${folds} folds of time blocks`}):`);
console.log(`  current weights: accuracy ${pct(before.accuracy)}, balanced ${pct(before.balancedAccuracy)} ` +
  `(speech ${pct(before.speechRecall)}, music ${pct(before.musicRecall)})`);
console.log(`  fitted weights:  accuracy ${pct(after.accuracy)}, balanced ${pct(after.balancedAccuracy)} ` +
  `(speech ${pct(after.speechRecall)}, music ${pct(after.musicRecall)})`);

const sil = silenceAgreement(rows, minConfidence);
console.log(`\nSilence: both say silence ${sil.both}, only YAMNet ${sil.onlyYamnet}, only heuristic ${sil.onlyHeuristic}`);

// Final weights use all data.
const final = fitModel(ds.X, ds.y);
const params = toHeuristicParams(final.norm, final.model);

console.log('\nSuggested HEURISTIC_PARAMS (lib/classifiers/heuristic.ts):');
console.log('  features: {');
for (const [name, f] of Object.entries(params.features)) {
  console.log(`    ${name}: { center: ${f.center}, scale: ${f.scale}, weight: ${f.weight} },`);
}
console.log(`  },\n  bias: ${params.bias},`);

mkdirSync('data', { recursive: true });
writeFileSync(REPORT, JSON.stringify({
  createdAt: new Date().toISOString(), files, minConfidence, counts: ds.counts,
  heldOut: { byVideo, folds, before, after }, silence: sil, currentParams, suggested: params,
}, null, 2));
console.log(`\nReport written to ${REPORT}`);

if (apply) {
  if (!enough && !force) {
    console.error('Not applying: too little data. Record more, or add --force to apply anyway.');
    process.exit(1);
  }
  // Music played at 2x is the costlier mistake, so music recall must not drop either.
  if ((after.balancedAccuracy < before.balancedAccuracy || after.musicRecall < before.musicRecall) && !force) {
    console.error('Not applying: on held-out data the fitted weights are not better than the current ones ' +
      '(balanced accuracy and music recall must both not drop). Add --force to apply anyway.');
    process.exit(1);
  }
  writeFileSync(HEURISTIC_TS, applyParamsToSource(readFileSync(HEURISTIC_TS, 'utf8'), params));
  console.log(`Applied to ${HEURISTIC_TS}. Run npm test and npm run build, then reload the extension.`);
} else {
  console.log('Run again with --apply to write these weights into the heuristic.');
}
