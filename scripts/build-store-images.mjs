// Renders store images from the SVG sources in assets/store into store/.
// These images are uploaded to the store dashboards by hand; they are not part of the extension.
// Text uses system fonts (DejaVu Sans, falling back to Arial/Helvetica), so the output may differ slightly between machines.
// Usage: npm run store-images
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const IMAGES = { 'promo-small.svg': { out: 'chrome-promo-440x280.png', width: 440 } };

mkdirSync('store', { recursive: true });
for (const [file, { out, width }] of Object.entries(IMAGES)) {
  const svg = readFileSync(`assets/store/${file}`);
  const png = new Resvg(svg, {
    fitTo: { mode: 'width', value: width },
    font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans' },
  }).render().asPng();
  writeFileSync(`store/${out}`, png);
  console.log(`store/${out}  ← assets/store/${file}`);
}
