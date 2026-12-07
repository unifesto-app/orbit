// Orbit HQ's splash lockup (docs/context/artifacts/hq-canvas/Main.dc.html, Take 1): ORBIT at 30% with "hq" in Sacramento
// 76 written over the middle of the word, centred by its ink, in the wordmark's 3D (its ramp, the specular light from
// @orbit/tokens, a Night shadow; a stroke thickens the thin script so the 3D reads). The native splash (app.json),
// src/splash.tsx and Sign in all show this one image. "hq" is drawn from Sacramento's own outlines (the TTF that
// @expo-google-fonts/sacramento ships to app/), so no font is needed to render it.
// Run from the repo root: node hq/scripts/splash.cjs, then prebuild and rebuild for the native splash.
// Writes hq/assets/splash/lockup.png, @2x and @3x, 300 by 120 points.
/* global __dirname, Buffer */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', '..');
const { P, word, DEFS } = require(path.join(root, 'app', 'scripts', 'app-icon.cjs'));
const { depth } = require(path.join(root, 'tokens', 'tokens.json'));
const sharp = require(require.resolve('sharp', { paths: [path.join(root, 'app')] }));
const TTF = require.resolve('@expo-google-fonts/sacramento/400Regular/Sacramento_400Regular.ttf', { paths: [path.join(root, 'app')] });
const out = path.join(root, 'hq', 'assets', 'splash');

// The lockup in points: ORBIT 260 wide (the mockup's, on a 390 wide phone) centred, with room for the script and the
// shadows. Its centre is ORBIT's, so the native splash centres the word on the screen.
const W = 300;
const H = 120;
const WORD = 260;
const SIZE = 76;

// Just enough of a TrueType font to draw a few glyphs: cmap (format 4), loca, glyf (simple glyphs) and hmtx.
// ponytail: no kerning (GPOS) and no composite glyphs; neither matters for "hq", whose two glyphs are drawn one after
// the other. opentype.js would cover both if the script ever draws more text.
function font(buf) {
  const tables = {};
  for (let i = 0; i < buf.readUInt16BE(4); i++) tables[buf.toString('latin1', 12 + i * 16, 16 + i * 16)] = buf.readUInt32BE(20 + i * 16);
  const unitsPerEm = buf.readUInt16BE(tables.head + 18);
  const longLoca = buf.readInt16BE(tables.head + 50) === 1;
  const metrics = buf.readUInt16BE(tables.hhea + 34);
  // The Unicode BMP subtable (platform 3, encoding 1), format 4.
  let sub = -1;
  for (let i = 0; i < buf.readUInt16BE(tables.cmap + 2); i++) {
    const at = tables.cmap + 4 + i * 8;
    if (buf.readUInt16BE(at) === 3 && buf.readUInt16BE(at + 2) === 1) sub = tables.cmap + buf.readUInt32BE(at + 4);
  }
  if (sub < 0 || buf.readUInt16BE(sub) !== 4) throw new Error('no format 4 cmap');
  const glyphOf = (code) => {
    const n = buf.readUInt16BE(sub + 6) / 2;
    const ends = sub + 14;
    const starts = ends + n * 2 + 2;
    const deltas = starts + n * 2;
    const ranges = deltas + n * 2;
    for (let i = 0; i < n; i++) {
      if (code > buf.readUInt16BE(ends + i * 2) || code < buf.readUInt16BE(starts + i * 2)) continue;
      const range = buf.readUInt16BE(ranges + i * 2);
      const g = range ? buf.readUInt16BE(ranges + i * 2 + range + (code - buf.readUInt16BE(starts + i * 2)) * 2) : code;
      return g && (g + buf.readInt16BE(deltas + i * 2)) & 0xffff;
    }
    return 0;
  };
  const advance = (g) => buf.readUInt16BE(tables.hmtx + Math.min(g, metrics - 1) * 4);
  // A glyph's outline as SVG path data, y down, at `scale` from (x, y).
  function outline(g, x, y, scale) {
    const loca = (i) => (longLoca ? buf.readUInt32BE(tables.loca + i * 4) : buf.readUInt16BE(tables.loca + i * 2) * 2);
    let at = tables.glyf + loca(g);
    if (loca(g + 1) === loca(g)) return '';
    const contours = buf.readInt16BE(at);
    if (contours < 0) throw new Error(`glyph ${g} is composite`);
    at += 10;
    const ends = [];
    for (let i = 0; i < contours; i++, at += 2) ends.push(buf.readUInt16BE(at));
    at += 2 + buf.readUInt16BE(at); // the instructions
    const count = ends[ends.length - 1] + 1;
    const flags = [];
    while (flags.length < count) {
      const f = buf[at++];
      flags.push(f);
      if (f & 8) for (let r = buf[at++]; r > 0; r--) flags.push(f);
    }
    const coords = (short, same) => {
      let v = 0;
      return flags.map((f) => {
        if (f & short) v += f & same ? buf[at++] : -buf[at++];
        else if (!(f & same)) (v += buf.readInt16BE(at)), (at += 2);
        return v;
      });
    };
    const xs = coords(2, 16);
    const ys = coords(4, 32);
    const pt = (i) => ({ x: x + xs[i] * scale, y: y - ys[i] * scale, on: (flags[i] & 1) === 1 });
    const f = (n) => +n.toFixed(2);
    let d = '';
    for (let c = 0, first = 0; c < contours; first = ends[c] + 1, c++) {
      const pts = [];
      for (let i = first; i <= ends[c]; i++) pts.push(pt(i));
      // Start on an on-curve point (Sacramento's contours all have one).
      const s = pts.findIndex((p) => p.on);
      if (s < 0) throw new Error(`glyph ${g} has a contour with no on-curve point`);
      const ring = [...pts.slice(s), ...pts.slice(0, s)];
      const start = ring[0];
      d += `M${f(start.x)} ${f(start.y)}`;
      let ctrl = null;
      for (const p of [...ring.slice(1), start]) {
        if (p.on || p === start) {
          d += ctrl ? `Q${f(ctrl.x)} ${f(ctrl.y)} ${f(p.x)} ${f(p.y)}` : `L${f(p.x)} ${f(p.y)}`;
          ctrl = null;
        } else if (ctrl) {
          const mid = { x: (ctrl.x + p.x) / 2, y: (ctrl.y + p.y) / 2 };
          d += `Q${f(ctrl.x)} ${f(ctrl.y)} ${f(mid.x)} ${f(mid.y)}`;
          ctrl = p;
        } else ctrl = p;
      }
      d += 'Z';
    }
    return { d, xs: xs.map((v) => x + v * scale), ys: ys.map((v) => y - v * scale) };
  }
  // `text` at `size` with its baseline starting at (x, y): its path data and its ink's box.
  return (text, size, x = 0, y = 0) => {
    const scale = size / unitsPerEm;
    let d = '';
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const ch of text) {
      const g = glyphOf(ch.codePointAt(0));
      if (!g) throw new Error(`no glyph for "${ch}"`); // it would draw .notdef
      const o = outline(g, x, y, scale);
      if (o) {
        d += o.d;
        box.x0 = Math.min(box.x0, ...o.xs);
        box.x1 = Math.max(box.x1, ...o.xs);
        box.y0 = Math.min(box.y0, ...o.ys);
        box.y1 = Math.max(box.y1, ...o.ys);
      }
      x += advance(g) * scale;
    }
    if (![box.x0, box.y0, box.x1, box.y1].every(Number.isFinite)) throw new Error(`no ink in "${text}"`);
    return { d, box };
  };
}

// "hq", centred by its ink (the box of its points, which holds the curves) on ORBIT's middle.
const draw = font(fs.readFileSync(TTF));
const { box } = draw('hq', SIZE);
const hq = draw('hq', SIZE, W / 2 - (box.x0 + box.x1) / 2, H / 2 - (box.y0 + box.y1) / 2);

const stops = depth.wordmark.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('');
const HQ_DEFS = `<radialGradient id="hqBody" cx="0.36" cy="0.3" r="0.85">${stops}</radialGradient>
  <filter id="hq3d" x="-20%" y="-30%" width="140%" height="160%" color-interpolation-filters="sRGB">
    <feGaussianBlur in="SourceAlpha" stdDeviation="1.6" result="height"/>
    <feSpecularLighting in="height" surfaceScale="8" specularConstant="1.2" specularExponent="26" lighting-color="${P.stone}" result="spec">
      <feDistantLight azimuth="${depth.light.azimuth}" elevation="${depth.light.elevation}"/>
    </feSpecularLighting>
    <feComposite in="spec" in2="SourceAlpha" operator="in" result="gloss"/>
    <feOffset in="SourceAlpha" dy="3" result="drop"/>
    <feGaussianBlur in="drop" stdDeviation="2.5" result="dropBlur"/>
    <feFlood flood-color="${P.night}" flood-opacity="${depth.shadowOpacity}" result="ink"/>
    <feComposite in="ink" in2="dropBlur" operator="in" result="shadow"/>
    <feMerge><feMergeNode in="shadow"/><feMergeNode in="SourceGraphic"/><feMergeNode in="gloss"/></feMerge>
  </filter>`;
const body =
  `<g opacity="0.3">${word(WORD, undefined, W / 2, H / 2)}</g>` +
  `<path d="${hq.d}" fill="url(#hqBody)" stroke="url(#hqBody)" stroke-width="2.4" stroke-linejoin="round" filter="url(#hq3d)"/>`;
const svg = (s) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W * s}" height="${H * s}" viewBox="0 0 ${W} ${H}"><defs>${DEFS}${HQ_DEFS}</defs>${body}</svg>`);

// HQ's app icon (hq/scripts/app-icon.cjs) draws the same "hq", bigger.
module.exports = { W, H, HQ_DEFS, hq };
if (require.main === module) (async () => {
  fs.mkdirSync(out, { recursive: true });
  for (const s of [1, 2, 3]) {
    const name = `lockup${s > 1 ? `@${s}x` : ''}.png`;
    await sharp(svg(s)).png().toFile(path.join(out, name));
    console.log(`ok: ${name}`);
  }
})();
