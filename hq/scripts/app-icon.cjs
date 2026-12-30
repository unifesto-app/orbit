// 10 Dec 2026: replaced; since 30 Dec 2026 the icon is drawn by docs/context/artifacts/orbit-brand-set/export.py (owner's Mac,
// untracked). Running this puts the old green icon back.
// Orbit HQ's icon (owner approved Take 2, 7 Dec 2026, canvas https://claude.ai/artifact/T2qBLjsid6K8BrXwVQRef6): the
// splash lockup (hq/scripts/splash.cjs) made to read as an icon. "hq" in Sacramento, in the wordmark's 3D, 6.6 times its
// splash size and a little thicker so it holds at 60 px, over ORBIT at 30% running 900 wide, so O R and I T show either
// side of it. No symbol: all four belong to other apps. Drawn with the main icon's own pieces
// (app/scripts/app-icon.cjs), so the letters and 3D match it exactly.
// Run from the repo root: node hq/scripts/app-icon.cjs [outDir] (outDir defaults to hq/assets), then prebuild and
// rebuild. Writes icon.png (iOS), icon-android.png and icon-android-mono.png (adaptive foreground and themed monochrome;
// the background is Charcoal in app.json), and store/play-icon-512.png for the Play listing.
/* global __dirname */
const path = require('path');
const root = path.join(__dirname, '..', '..');
const { P, word, svg, at, GROUND } = require(path.join(root, 'app', 'scripts', 'app-icon.cjs'));
const { W, H, HQ_DEFS, hq } = require(path.join(__dirname, 'splash.cjs'));
const sharp = require(require.resolve('sharp', { paths: [path.join(root, 'app')] }));
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'hq', 'assets');

// "hq" `k` times its splash size, its ink centred on the icon (the splash centres it on W/2, H/2). The 3D filter's
// numbers scale with it. `stroke` thickens the script, in splash points (the splash's own is 2.4).
const HQ = { k: 6.6, stroke: 3.6 };
const script = (paint) =>
  `<g transform="translate(${512 - (W / 2) * HQ.k} ${512 - (H / 2) * HQ.k}) scale(${HQ.k})"><path d="${hq.d}" ${paint} stroke-width="${HQ.stroke}" stroke-linejoin="round"/></g>`;
const art = `<g opacity="0.3">${word(900)}</g>` + script('fill="url(#hqBody)" stroke="url(#hqBody)" filter="url(#hq3d)"');
// Android 13 themed icon: one flat colour the launcher tints; ORBIT keeps its 30%.
const mono = `<g opacity="0.3">${word(900, '#ffffff')}</g>` + script('fill="#ffffff" stroke="#ffffff"');
// Android keeps only a circle of radius 313 (of 1024) safe from every mask; ORBIT's far corners reach 454 out, so this
// brings them to 299 (owner, Take 1: "make the bg orbit fit in circle").
const ANDROID = 0.66;

(async () => {
  require('fs').mkdirSync(path.join(out, 'store'), { recursive: true });
  const file = (suffix) => path.join(out, `icon${suffix}.png`);
  const ios = await sharp(svg(GROUND + art, HQ_DEFS)).flatten({ background: P.charcoal }).removeAlpha().png().toBuffer(); // opaque, full bleed
  await sharp(ios).toFile(file(''));
  await sharp(ios).resize(512).png().toFile(path.join(out, 'store', 'play-icon-512.png')); // Play rounds the corners itself
  await sharp(svg(at(ANDROID, art), HQ_DEFS)).png().toFile(file('-android'));
  await sharp(svg(at(ANDROID, mono))).png().toFile(file('-android-mono'));
  console.log('ok: icon.png, icon-android.png, icon-android-mono.png, store/play-icon-512.png');
})();
