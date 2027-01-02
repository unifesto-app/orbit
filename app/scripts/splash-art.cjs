// The 3D logo (scripts/orbit-logo.svg, approved 9 Dec 2026), its halo in the 300 units round the word, as the sheets and
// Account's foot still draw it (src/sheet.tsx, src/account/foot.tsx). The launch draws its own flat one (src/splash/Mark.tsx).
// Run: node app/scripts/splash-art.cjs (from the repo root). Writes app/assets/splash/logo.png.
/* global __dirname, Buffer */
const { readFileSync } = require('fs');
const path = require('path');
const sharp = require('sharp');

const WIDE = 960; // 3x of the logo's 320pt cap on a tablet
// no `effort`: sharp would cut the gradients to 256 speckled colours
sharp(Buffer.from(readFileSync(path.join(__dirname, 'orbit-logo.svg'), 'utf8')), { density: 72 })
  .resize(WIDE)
  .png({ compressionLevel: 9 })
  .toFile(path.join(__dirname, '..', 'assets', 'splash', 'logo.png'));
