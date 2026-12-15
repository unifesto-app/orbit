// Orbit HQ's Play feature graphic (canvas https://claude.ai/artifact/S1y9TDqC2VzYEv6bW86tBZ, Take 1, approved 7 Dec
// 2026): 1024 by 500 on Charcoal, an Iris wash over the top 260 (as Home's header), the splash lockup 600 by 240 and
// "For Orbit's own staff" in DM Sans Medium 26, Stone, centred as one block with 8 between.
// The canvas's own HTML is rendered by headless Chrome (sharp's text goes through CoreText on macOS, which can't load a
// font file), then sharp drops the alpha Play refuses.
// Run from the repo root after node hq/scripts/splash.cjs: node hq/scripts/feature-graphic.cjs. From a worktree with no
// node_modules, ORBIT_MODULES=<a checkout that has them> borrows sharp and the font. CHROME=<path> if Chrome is elsewhere.
// Writes hq/store/feature-graphic.png (24-bit, no alpha).
/* global __dirname */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const root = path.join(__dirname, '..', '..');
const mods = process.env.ORBIT_MODULES || root;
const sharp = require(require.resolve('sharp', { paths: [path.join(mods, 'app')] }));
const font = require.resolve('@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf', { paths: [path.join(mods, 'hq')] });
const chrome = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const { palette } = require(path.join(root, 'tokens', 'tokens.json'));

const b64 = (file) => fs.readFileSync(file).toString('base64');
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:'DM Sans';font-weight:500;src:url(data:font/ttf;base64,${b64(font)})}
html,body{margin:0;background:${palette.charcoal}}
</style>
<div style="position:relative;width:1024px;height:500px;overflow:hidden;background:${palette.charcoal};font-family:'DM Sans';display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px">
<div style="position:absolute;left:0;top:0;width:1024px;height:260px;background:linear-gradient(180deg,rgba(142,126,207,0.22) 0%,rgba(142,126,207,0.08) 55%,rgba(142,126,207,0) 100%)"></div>
<img src="data:image/png;base64,${b64(path.join(root, 'hq', 'assets', 'splash', 'lockup@3x.png'))}" style="position:relative;width:600px;height:240px;object-fit:contain">
<p style="position:relative;margin:0;font-size:26px;font-weight:500;letter-spacing:0.2px;color:${palette.stone}">For Orbit’s own staff</p>
</div>`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hq-fg-'));
fs.writeFileSync(path.join(dir, 'fg.html'), html);
const shot = path.join(dir, 'fg.png');
execFileSync(chrome, ['--headless', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', `--user-data-dir=${path.join(dir, 'profile')}`, '--window-size=1024,500', '--virtual-time-budget=2000', `--screenshot=${shot}`, `file://${path.join(dir, 'fg.html')}`], { stdio: 'ignore' });

sharp(shot)
  .removeAlpha()
  .png()
  .toFile(path.join(root, 'hq', 'store', 'feature-graphic.png'))
  .then(() => fs.rmSync(dir, { recursive: true, force: true }))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
