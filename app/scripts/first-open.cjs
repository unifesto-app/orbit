// The art on the first-open screen (src/app/welcome.tsx, board A8 First open), baked at 3x so nothing on it is an SVG
// in the app.
// - star, heart, spark, pearl: the four lit symbols, the board's own shapes and light.
// - mic, jam: the two posters. Their words are Resolution, which never ships as an app font, so here they are only shapes.
// - search.png: Search itself, for the phone in the middle, as it is before any event: it names no event or host, so it
//   never shows a made-up one. To remake it, run Search on react-native-web with an empty API and screenshot it at
//   390 x 844 at 3x (1170 x 2532), with 47 of safe area at the top no status bar and the
//   "Coming up" heading hidden (it lands under the tab bar), then pass that file.
// Run: node app/scripts/first-open.cjs [search-screenshot.png] (from the repo root). Writes app/assets/welcome/.
/* global __dirname, Buffer */
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('fs');
const { tmpdir } = require('os');
const path = require('path');

// The SVG renderer finds fonts through fontconfig, so point it at the tokens' fonts before sharp loads.
const TOKENS = path.join(__dirname, '..', '..', 'tokens');
const tmp = mkdtempSync(path.join(tmpdir(), 'orbit-fonts-'));
writeFileSync(path.join(tmp, 'fonts.conf'), `<?xml version="1.0"?><fontconfig><dir>${path.join(TOKENS, 'fonts')}</dir><cachedir>${tmp}</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = path.join(tmp, 'fonts.conf');
process.env.PANGOCAIRO_BACKEND = 'fontconfig'; // on a Mac it would ask Core Text, which only knows installed fonts
const sharp = require('sharp');
const { palette: P } = require(path.join(TOKENS, 'tokens.json'));

const OUT = path.join(__dirname, '..', 'assets', 'welcome');
const PX = 3 * 1.6; // 3x, and the screen grows the art up to 1.6 times on a tablet

const LIT = `<radialGradient id="lit" cx=".38" cy=".32" r=".8"><stop offset="0" stop-color="${P.pearl}"/><stop offset=".22" stop-color="${P.lilac}"/><stop offset=".5" stop-color="${P.iris}"/><stop offset=".78" stop-color="${P.indigo}"/><stop offset="1" stop-color="${P.ink}"/></radialGradient>`;
const shape = (d) => `<path d="${d}" fill="url(#lit)" stroke="${P.pearl}" stroke-opacity=".35" stroke-width=".6"/>`;
const SYMBOLS = {
  star: [34, shape('M12 2.8l2.75 5.9 6.45.75-4.8 4.4 1.3 6.35L12 17l-5.7 3.2 1.3-6.35-4.8-4.4 6.45-.75Z')],
  heart: [32, shape('M12 20.5S3.5 15.2 3.5 9.2A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.5 2.8c0 6-8.5 11.3-8.5 11.3Z')],
  spark: [34, shape('M12 2.5c.9 5.2 3.3 7.6 9.5 9.5-6.2 1.9-8.6 4.3-9.5 9.5-.9-5.2-3.3-7.6-9.5-9.5 6.2-1.9 8.6-4.3 9.5-9.5Z')],
  pearl: [26, '<circle cx="12" cy="12" r="9" fill="url(#lit)"/>'],
};
// Each poster: its size, word, the word's size, ground and ink. Hosts' art, not brand, so any colours.
const POSTERS = {
  mic: [48, 64, 17, '#2A2342', '#BEB6E8'],
  jam: [54, 72, 19, '#0F5257', '#F7F3E8'],
};

(async () => {
  mkdirSync(OUT, { recursive: true });
  const bake = (svg, name) => sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(path.join(OUT, `${name}.png`));
  for (const [name, [size, art]] of Object.entries(SYMBOLS)) {
    const px = Math.round(size * PX);
    await bake(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 24 24"><defs>${LIT}</defs>${art}</svg>`, name);
  }
  for (const [word, [w, h, most, ground, ink]] of Object.entries(POSTERS)) {
    const pad = Math.max(4, Math.floor(w / 12));
    const size = Math.min(most, Math.round((w - 2 * pad) / (0.8 * word.length))); // Resolution runs about 0.8em a letter
    // The word sits on the padding in a line 0.86 of its size; the font's own ascent is 0.93 and descent 0.29.
    const baseline = h - pad - size * (0.29 + (0.86 - 0.93 - 0.29) / 2);
    // Square corners: the screen rounds them.
    await bake(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * PX)}" height="${Math.round(h * PX)}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${ground}"/><text x="${pad}" y="${baseline}" font-family="Resolution" font-size="${size}" fill="${ink}">${word}</text></svg>`,
      word,
    );
  }
  if (process.argv[2]) await sharp(process.argv[2]).resize(504).removeAlpha().png({ palette: true, quality: 95, effort: 10, compressionLevel: 9 }).toFile(path.join(OUT, 'search.png'));
  rmSync(tmp, { recursive: true });
})();
