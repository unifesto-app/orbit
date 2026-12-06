// Orbit HQ's icon, a placeholder until the owner's own design: the host apps' glass pill with ORBIT on it
// (host/scripts/app-icon.cjs), with no symbol behind it, since all four belong to other apps. Drawn with the main icon's
// own pieces (app/scripts/app-icon.cjs), so the letters and glass match it exactly.
// Run from the repo root: node hq/scripts/app-icon.cjs [outDir] (outDir defaults to hq/assets), then prebuild and
// rebuild. Writes icon.png (iOS), icon-android.png and icon-android-mono.png (adaptive foreground and themed monochrome;
// the background is Charcoal in app.json).
/* global __dirname */
const path = require('path');
const root = path.join(__dirname, '..', '..');
const { P, word, svg, at, GROUND, GLASS_DEFS, onGlass } = require(path.join(root, 'app', 'scripts', 'app-icon.cjs'));
const sharp = require(require.resolve('sharp', { paths: [path.join(root, 'app')] }));
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'hq', 'assets');

const art = onGlass('');
// Android 13 themed icon: one flat colour the launcher tints. The pill as an outline, ORBIT on it.
const mono = '<rect x="117" y="407" width="790" height="210" rx="105" fill="none" stroke="#ffffff" stroke-width="10"/>' + word(640, '#ffffff');
// Android keeps only a circle of radius 313 (of 1024) safe from every mask; the pill's round ends reach 400 out.
const ANDROID = 300 / 400;

(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const file = (suffix) => path.join(out, `icon${suffix}.png`);
  await sharp(svg(GROUND + art, GLASS_DEFS)).flatten({ background: P.charcoal }).removeAlpha().png().toFile(file('')); // iOS: opaque, full bleed
  await sharp(svg(at(ANDROID, art), GLASS_DEFS)).png().toFile(file('-android'));
  await sharp(svg(at(ANDROID, mono))).png().toFile(file('-android-mono'));
  console.log('ok: icon.png, icon-android.png, icon-android-mono.png');
})();
