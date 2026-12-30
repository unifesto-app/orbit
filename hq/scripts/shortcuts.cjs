// The icon menu's pictures on Android (src/widgetPlan.ts menuFor): the boards' line drawings in Charcoal, sized for an
// adaptive icon, on the Stone disc app.json gives them. iPhone uses Apple's own symbols.
// Run: node hq/scripts/shortcuts.cjs (from the repo root). Writes hq/assets/shortcuts/.
/* global __dirname, Buffer */
const { mkdirSync } = require('fs');
const path = require('path');
const sharp = require(require.resolve('sharp', { paths: [path.join(__dirname, '..', '..', 'app')] }));
const { palette } = require(path.join(__dirname, '..', '..', 'tokens', 'tokens.json'));

const OUT = path.join(__dirname, '..', 'assets', 'shortcuts');
const ICONS = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  tickets: '<rect x="5" y="4.5" width="14" height="16" rx="2.5"/><path d="M9 4.5v-1h6v1M8.5 12.5l2.5 2.5 4.5-5"/>',
  support: '<path d="M5 5.5h14v10H11L7 19v-3.5H5Z"/>',
  requests: '<path d="M4 13 6.5 5h11L20 13v6H4Z"/><path d="M4 13h4.5l1.5 2.5h4l1.5-2.5H20"/>',
  login: '<circle cx="10" cy="8" r="3.5"/><path d="M3.5 19.5a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6"/>',
};
const PX = 432; // 108 dp at 4x
const GLYPH = 176; // 44 of them, inside the 66 a phone never cuts

mkdirSync(OUT, { recursive: true });
Promise.all(
  Object.entries(ICONS).map(([name, d]) =>
    sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PX}" height="${PX}"><svg x="${(PX - GLYPH) / 2}" y="${(PX - GLYPH) / 2}" width="${GLYPH}" height="${GLYPH}" viewBox="0 0 24 24" fill="none" stroke="${palette.charcoal}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg></svg>`))
      .png()
      .toFile(path.join(OUT, `${name}.png`)),
  ),
);
