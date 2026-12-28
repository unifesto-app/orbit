// The posters of the demo events Orbit's App Review account sees (api/src/auth/review-events.ts), 3:4 and 4:3, a word
// in Resolution on a flat ground as Search's Explore cards have them (app/scripts/explore-posters.cjs).
// Run: node web/scripts/demo-posters.cjs (from the repo root). Writes web/public/demo/.
/* eslint-disable @typescript-eslint/no-require-imports */
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("fs");
const { tmpdir } = require("os");
const path = require("path");

// The SVG renderer finds fonts through fontconfig, so point it at the tokens' fonts before sharp loads.
const tmp = mkdtempSync(path.join(tmpdir(), "orbit-fonts-"));
writeFileSync(
  path.join(tmp, "fonts.conf"),
  `<?xml version="1.0"?><fontconfig><dir>${path.join(__dirname, "..", "..", "tokens", "fonts")}</dir><cachedir>${tmp}</cachedir></fontconfig>`,
);
process.env.FONTCONFIG_FILE = path.join(tmp, "fonts.conf");
process.env.PANGOCAIRO_BACKEND = "fontconfig";
const sharp = require("sharp");

const ART = {
  mic: ["#3b1f2b", "#f4c7b8"], haha: ["#2a2342", "#beb6e8"], build: ["#0a0f1f", "#c6f432"], fest: ["#3b1f2b", "#f4c7b8"],
  draw: ["#2a2342", "#beb6e8"], jam: ["#0f5257", "#f7f3e8"], meet: ["#0f5257", "#f7f3e8"], run: ["#f1e6d2", "#c2410c"],
};

(async () => {
  const out = path.join(__dirname, "..", "public", "demo");
  mkdirSync(out, { recursive: true });
  for (const [word, [ground, ink]] of Object.entries(ART))
    for (const [name, w, h] of [[word, 900, 1200], [`${word}-wide`, 1200, 900]]) {
      const pad = 72;
      const size = Math.round(Math.min(w * 0.42, (w - 2 * pad) / (0.8 * word.length))); // Resolution runs about 0.8em a letter
      // Two rings behind the word, so each reads as a poster and not a swatch.
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${ground}"/>
        <g fill="none" stroke="${ink}" stroke-opacity=".28" stroke-width="3"><ellipse cx="${w * 0.66}" cy="${h * 0.36}" rx="${w * 0.5}" ry="${w * 0.2}" transform="rotate(-24 ${w * 0.66} ${h * 0.36})"/><ellipse cx="${w * 0.66}" cy="${h * 0.36}" rx="${w * 0.34}" ry="${w * 0.13}" transform="rotate(-24 ${w * 0.66} ${h * 0.36})"/></g>
        <circle cx="${w * 0.66}" cy="${h * 0.36}" r="${w * 0.07}" fill="${ink}"/>
        <text x="${pad}" y="${h - pad - size * 0.12}" font-family="Resolution" font-size="${size}" fill="${ink}">${word}</text></svg>`;
      await sharp(Buffer.from(svg)).webp({ quality: 88 }).toFile(path.join(out, `${name}.webp`));
    }
  rmSync(tmp, { recursive: true, force: true });
})();
