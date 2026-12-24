// The launch splash's art (src/splash/Splash.tsx), baked so nothing on it is drawn as an SVG while the app starts.
// - logo.png: the Take 4 logo (scripts/orbit-logo.svg, approved 9 Dec 2026), its halo in the 300 units round the word.
// - logo-lit.png: the same, 1.35 times as bright, crossfaded in as the light gathers.
// - logo-ink.png: the letters alone in Charcoal, for when the light is behind them.
// - bloom-near.png, bloom-far.png: the light, a soft ellipse of the logo's ramp with a feathered edge, scaled up.
// Run: node app/scripts/splash-art.cjs (from the repo root). Writes app/assets/splash/.
/* global __dirname, Buffer */
const { readFileSync } = require('fs');
const path = require('path');
const sharp = require('sharp');
const { palette: P } = require(path.join(__dirname, '..', '..', 'tokens', 'tokens.json'));

const OUT = path.join(__dirname, '..', 'assets', 'splash');
const WIDE = 960; // 3x of the logo's 320pt cap on a tablet
const svg = readFileSync(path.join(__dirname, 'orbit-logo.svg'), 'utf8');
// The letters are drawn twice, in the halo and then lit; the first group's five are the plain word.
const letters = [...svg.split('</g>')[0].matchAll(/<path d="[^"]+"/g)].map((m) => `${m[0]}/>`).join('');
const viewBox = svg.match(/viewBox="([^"]+)"/)[1];
const ink = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}"><g fill="${P.charcoal}">${letters}</g></svg>`;

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
// The approved ramp, as RAMP in Splash.tsx: how far out (1 is its 330 x 440 edge), and the colour there.
const RAMP = [[0, P.pearl], [0.16, '#c5bee7'], [0.24, P.lilac], [0.58, P.iris], [0.84, '#655996'], [1, P.indigo]].map(([at, hex]) => [at, rgb(hex)]);
// The feathered edge: solid for a third of the radius, then falling away to nothing.
const EDGE = [[0.33, [255]], [0.62, [140]], [1, [0]]];
function at(stops, x) {
  if (x <= stops[0][0]) return stops[0][1];
  const i = stops.findIndex(([s]) => s >= x);
  if (i < 0) return stops.at(-1)[1];
  const [[a, from], [b, to]] = [stops[i - 1], stops[i]];
  return from.map((v, k) => v + ((to[k] - v) * (x - a)) / (b - a));
}

// The light as it stands with a radius of `r`, 1.35 times as wide as tall. It keeps the colours it is baked with when
// scaled up, so there are two, one for while it is small and one for when it fills the room (Splash.tsx crossfades).
const [W, H] = [540, 400];
function bloom(r) {
  const buf = Buffer.alloc(W * H * 4);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const [x, y] = [(((px + 0.5) * 2) / W - 1) * r, ((((py + 0.5) * 2) / H - 1) * r) / 1.35];
      const colour = [...at(RAMP, Math.hypot(x / 330, y / 440)), ...at(EDGE, Math.hypot(x, y * 1.35) / r)];
      colour.forEach((v, k) => (buf[(py * W + px) * 4 + k] = Math.round(v)));
    }
  }
  return sharp(buf, { raw: { width: W, height: H, channels: 4 } }).png(png);
}

const png = { compressionLevel: 9 }; // no `effort`: sharp would cut the gradients to 256 speckled colours
const draw = (s) => sharp(Buffer.from(s), { density: 72 }).resize(WIDE);
(async () => {
  await draw(svg).png(png).toFile(path.join(OUT, 'logo.png'));
  await draw(svg).ensureAlpha().linear([1.35, 1.35, 1.35, 1], [0, 0, 0, 0]).png(png).toFile(path.join(OUT, 'logo-lit.png'));
  await draw(ink).png({ ...png, palette: true }).toFile(path.join(OUT, 'logo-ink.png'));
  await bloom(200).toFile(path.join(OUT, 'bloom-near.png'));
  await bloom(700).toFile(path.join(OUT, 'bloom-far.png'));
})();
