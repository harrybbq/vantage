// Draws every icon file that carries the logo, from the same two paths as
// src/components/Logo.jsx. Change the logo there, change it here, run this.
//
//   node scripts/gen-logo-icons.mjs
//   PLAYWRIGHT=/path/to/playwright/index.mjs node scripts/gen-logo-icons.mjs
//
// What it writes:
//   public/icon-192.png, icon-512.png   full square, the mark inside the
//                                       80% circle a maskable icon may crop to
//   public/apple-touch-icon.png         full square (iOS rounds it itself)
//   android/…/mipmap-*/ic_launcher*.png the launcher icon: a foreground for
//                                       the adaptive icon, a rounded tile and
//                                       a circle for older launchers
// The share image (public/og-image.png) is not drawn here.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = await import(process.env.PLAYWRIGHT || 'playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const LOGO = { tile: '#F3EBDD', v: '#123524', step: '#800020' };
const V = 'M8.74 14.07Q8 12 10.2 12L18.8 12Q21 12 21.74 14.07L30.26 37.93Q31 40 31 37.8L31 28.2Q31 26 33.2 26L41.8 26Q44 26 44 28.2L44 37.8Q44 40 41.8 40L38.2 40Q36 40 36 42.2L36 51.8Q36 54 33.8 54L25.2 54Q23 54 22.26 51.93Z';
const STEP = 'M40 14.2Q40 12 42.2 12L50.8 12Q53 12 53 14.2L53 23.8Q53 26 50.8 26L42.2 26Q40 26 40 23.8Z';

// The mark's own box is 8..53 by 12..54, so its middle is (30.5, 33).
const mark = scale => `<g transform="translate(32 32) scale(${scale}) translate(-30.5 -33)"><path d="${V}" fill="${LOGO.v}"/><path d="${STEP}" fill="${LOGO.step}"/></g>`;
const ground = {
  square: `<rect width="64" height="64" fill="${LOGO.tile}"/>`,
  tile: `<rect width="64" height="64" rx="14.4" fill="${LOGO.tile}"/>`,
  circle: `<circle cx="32" cy="32" r="32" fill="${LOGO.tile}"/>`,
  none: '',
};
const svg = (shape, scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${ground[shape]}${mark(scale)}</svg>`;

const DENSITIES = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
const jobs = [
  // A maskable icon may be cropped to a circle 80% of its width: at 0.8
  // the mark's corners sit just inside it.
  ['public/icon-192.png', 192, 'square', 0.8],
  ['public/icon-512.png', 512, 'square', 0.8],
  ['public/apple-touch-icon.png', 180, 'square', 0.9],
  ...Object.entries(DENSITIES).flatMap(([d, px]) => [
    // Adaptive icon: 108 dp drawn, the middle 66 dp always shown.
    [`android/app/src/main/res/mipmap-${d}/ic_launcher_foreground.png`, px, 'none', 0.6],
    [`android/app/src/main/res/mipmap-${d}/ic_launcher.png`, 256, 'tile', 1],
    [`android/app/src/main/res/mipmap-${d}/ic_launcher_round.png`, 256, 'circle', 0.76],
  ]),
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, px, shape, scale] of jobs) {
  await page.setViewportSize({ width: px, height: px });
  await page.setContent(`<body style="margin:0;background:transparent">${svg(shape, scale).replace('<svg ', `<svg width="${px}" height="${px}" style="display:block" `)}</body>`);
  const out = resolve(root, file);
  mkdirSync(dirname(out), { recursive: true });
  await page.screenshot({ path: out, omitBackground: true, clip: { x: 0, y: 0, width: px, height: px } });
  console.log(`${file}  ${px}px  ${shape}`);
}
await browser.close();
