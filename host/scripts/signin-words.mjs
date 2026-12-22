// Sign in's word under the Take 4 logo (Play Partner canvas, page "New look", NewSignIn, approved 23 Dec 2026): the app's
// name in Sacramento 40, in the logo's ramp with the wordmark's 3D (a specular light, a Shade shadow). React Native draws
// neither the filter nor a gradient on text, so this draws the board's own SVG in Chrome, kerning included, at 1x, 2x
// and 3x on a clear ground. Each word sits in the board's 286 by 125 point box, centred, its baseline 99 down.
// Run from the repo root: node host/scripts/signin-words.mjs (needs Google Chrome). Writes host/assets/signin/<word>.png.
// The logo beside it, host/assets/signin/logo.png, is docs/context/artifacts/orbit-wordmark/logo/orbit-logo-take4.png
// scaled to the board's 335.8 by 111.8 points (the letters 285.2 wide, the file's padding round them).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = new URL('../..', import.meta.url).pathname;
const require = createRequire(join(root, 'host', 'package.json'));
const { palette: P, depth } = JSON.parse(readFileSync(join(root, 'tokens', 'tokens.json'), 'utf8'));
const TTF = readFileSync(require.resolve('@expo-google-fonts/sacramento/400Regular/Sacramento_400Regular.ttf')).toString('base64');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 286;
const H = 125;
// The app's word, by its variant's codename (host/variants.ts).
const WORDS = { station: 'play partner', launch: 'event partner', crew: 'crew' };

const page = (word) => `<!doctype html><html><head><style>
@font-face{font-family:'Sacramento';src:url(data:font/ttf;base64,${TTF}) format('truetype');font-display:block}
html,body{margin:0;background:transparent}
</style></head><body>
<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="display:block;overflow:visible">
  <defs>
    <radialGradient id="body" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="${P.pearl}"/><stop offset="0.45" stop-color="#c5bee7"/><stop offset="0.8" stop-color="${P.iris}"/><stop offset="1" stop-color="#453b69"/></radialGradient>
    <filter id="deep" x="-20%" y="-30%" width="140%" height="160%" color-interpolation-filters="sRGB">
      <feGaussianBlur in="SourceAlpha" stdDeviation="1.6" result="height"/>
      <feSpecularLighting in="height" surfaceScale="8" specularConstant="1.2" specularExponent="26" lighting-color="${P.stone}" result="spec"><feDistantLight azimuth="${depth.light.azimuth}" elevation="${depth.light.elevation}"/></feSpecularLighting>
      <feComposite in="spec" in2="SourceAlpha" operator="in" result="gloss"/>
      <feOffset in="SourceAlpha" dy="3" result="drop"/>
      <feGaussianBlur in="drop" stdDeviation="2.5" result="dropBlur"/>
      <feFlood flood-color="${P.shade}" flood-opacity="${depth.shadowOpacity}" result="ink"/>
      <feComposite in="ink" in2="dropBlur" operator="in" result="shadow"/>
      <feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/><feMergeNode in="gloss"/></feMerge>
    </filter>
  </defs>
  <text x="${W / 2}" y="99.1" text-anchor="middle" font-family="Sacramento" font-size="40" fill="url(#body)" stroke="url(#body)" stroke-width="1.5" stroke-linejoin="round" filter="url(#deep)">${word}</text>
</svg></body></html>`;

const dir = mkdtempSync(join(tmpdir(), 'signin-words-'));
try {
  for (const [key, word] of Object.entries(WORDS)) {
    const html = join(dir, `${key}.html`);
    writeFileSync(html, page(word));
    for (const s of [1, 2, 3]) {
      const name = `${key}${s > 1 ? `@${s}x` : ''}.png`;
      const out = join(root, 'host', 'assets', 'signin', name);
      execFileSync(CHROME, ['--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000', `--force-device-scale-factor=${s}`, `--window-size=${W},${H}`, '--virtual-time-budget=3000', `--screenshot=${out}`, `file://${html}`], { stdio: 'ignore' });
      console.log(`ok: ${name}`);
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
