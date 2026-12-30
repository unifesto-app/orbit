// The icon menu's pictures on Android (src/widgets/plan.ts menuFor): the boards' line drawings in Charcoal, sized for an
// adaptive icon, on the Stone disc app.json gives them. iPhone uses Apple's own symbols.
// Run: node app/scripts/shortcuts.cjs (from the repo root). Writes app/assets/shortcuts/.
/* global __dirname, Buffer */
const { mkdirSync } = require('fs');
const path = require('path');
const sharp = require('sharp');
const { palette } = require(path.join(__dirname, '..', '..', 'tokens', 'tokens.json'));

const OUT = path.join(__dirname, '..', 'assets', 'shortcuts');
const ICONS = {
  ticket: '<path d="M4 7h16v3.5a1.5 1.5 0 0 0 0 3V17H4v-3.5a1.5 1.5 0 0 0 0-3Z"/><path d="M14 7v10" stroke-dasharray="2 2.2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/>',
  saved: '<path d="M12 2.8l2.75 5.9 6.45.75-4.8 4.4 1.3 6.35L12 17l-5.7 3.2 1.3-6.35-4.8-4.4 6.45-.75Z"/>',
  chat: '<path d="M5 5.5h14v10H11L7 19v-3.5H5Z"/>',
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
