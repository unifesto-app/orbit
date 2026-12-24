// The two posters on each of Search's Explore cards (src/categories.tsx), tilted off its bottom right corner (owner,
// 23 Dec 2026), baked at 3x: the bottom 160 x 156 of a 160 x 216 card, clear behind them for the card's own fill.
// Their words are Resolution, which never ships as an app font, so here they are only shapes.
// Run: node app/scripts/explore-posters.cjs (from the repo root). Writes app/assets/explore/posters/.
/* global __dirname, Buffer */
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('fs');
const { tmpdir } = require('os');
const path = require('path');

// The SVG renderer finds fonts through fontconfig, so point it at the tokens' fonts before sharp loads.
const tmp = mkdtempSync(path.join(tmpdir(), 'orbit-fonts-'));
writeFileSync(
  path.join(tmp, 'fonts.conf'),
  `<?xml version="1.0"?><fontconfig><dir>${path.join(__dirname, '..', '..', 'tokens', 'fonts')}</dir><cachedir>${tmp}</cachedir></fontconfig>`,
);
process.env.FONTCONFIG_FILE = path.join(tmp, 'fonts.conf');
process.env.PANGOCAIRO_BACKEND = 'fontconfig'; // on a Mac it would ask Core Text, which only knows installed fonts
const sharp = require('sharp');

// Each poster: its word, ground and ink. Hosts' art, not brand, so any colours. The first is behind.
const POSTERS = {
  comedy: [['mic', '#3B1F2B', '#F4C7B8'], ['haha', '#2A2342', '#BEB6E8']],
  jams: [['sing', '#1B1A2E', '#F2B544'], ['jam', '#0F5257', '#F7F3E8']],
  meetups: [['meet', '#0F5257', '#F7F3E8'], ['chai', '#E9DCC9', '#5B3A29']],
  hackathons: [['ship', '#101820', '#FEE715'], ['build', '#0A0F1F', '#C6F432']],
  fests: [['fest', '#3B1F2B', '#F4C7B8'], ['nye', '#1B1A2E', '#F2B544']],
  workshops: [['draw', '#2A2342', '#BEB6E8'], ['clay', '#F1E6D2', '#C2410C']],
  gaming: [['lan', '#0A0F1F', '#C6F432'], ['play', '#3B1F2B', '#F4C7B8']],
  sports: [['goal', '#F1E6D2', '#C2410C'], ['turf', '#0F5257', '#F7F3E8']],
  'run-clubs': [['dawn', '#1B1A2E', '#F2B544'], ['run', '#F1E6D2', '#C2410C']],
  events: [['gig', '#2A2342', '#BEB6E8'], ['film', '#101820', '#FEE715']],
};

const [W, H, TOP] = [160, 216, 60]; // the card, and where the art starts down it
const [PW, PH, PAD] = [80, 107, 6]; // a poster
function poster([word, ground, ink], x, y, tilt) {
  const size = Math.round(Math.min(PW * 0.4, (PW - 2 * PAD) / (0.8 * word.length))); // Resolution runs about 0.8em a letter
  // The word sits on the padding in a line 0.86 of its size; the font's own ascent is 0.93 and descent 0.29.
  const baseline = PH - PAD - size * (0.29 + (0.86 - 0.93 - 0.29) / 2);
  const box = `width="${PW}" height="${PH}" rx="8"`;
  return `<g transform="translate(${x} ${y}) rotate(${tilt} ${PW / 2} ${PH / 2})">
    <rect ${box} y="12" fill="#090811" fill-opacity=".42" filter="url(#far)"/><rect ${box} y="2" fill="#090811" fill-opacity=".3" filter="url(#near)"/>
    <rect ${box} fill="${ground}"/><text x="${PAD}" y="${baseline}" font-family="Resolution" font-size="${size}" fill="${ink}">${word}</text></g>`;
}
const blur = (id, by) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${by}"/></filter>`;

(async () => {
  const out = path.join(__dirname, '..', 'assets', 'explore', 'posters');
  mkdirSync(out, { recursive: true });
  for (const [slug, [back, front]] of Object.entries(POSTERS)) {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 3}" height="${(H - TOP) * 3}" viewBox="0 ${TOP} ${W} ${H - TOP}"><defs>${blur('far', 13)}${blur('near', 3)}</defs>
      ${poster(back, W - PW - 44, H - PH - 22, -9)}${poster(front, W - PW + 4, H - PH + 2, 7)}</svg>`;
    await sharp(Buffer.from(svg)).png({ compressionLevel: 9, effort: 10 }).toFile(path.join(out, `${slug}.png`));
  }
  rmSync(tmp, { recursive: true });
})();
