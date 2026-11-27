// Renders extension icons from the SVG sources in assets/icon into public/icon/<size>.png.
// Small sizes use the simplified drawing, large sizes the detailed one.
// Usage: npm run icons
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const SIZES = { 16: 'icon-small.svg', 32: 'icon-small.svg', 48: 'icon-large.svg', 128: 'icon-large.svg' };

mkdirSync('public/icon', { recursive: true });
for (const [size, file] of Object.entries(SIZES)) {
  const svg = readFileSync(`assets/icon/${file}`);
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: Number(size) } }).render().asPng();
  writeFileSync(`public/icon/${size}.png`, png);
  console.log(`public/icon/${size}.png  ← ${file}`);
}
