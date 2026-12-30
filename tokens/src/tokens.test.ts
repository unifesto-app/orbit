import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { renderCss, renderJson } from "./css.ts";
import { channels, contrast, font, glass, glassTint, palette, role } from "./index.ts";

const root = new URL("../", import.meta.url);

test("tokens.css and tokens.json match the source (run the build after a change)", () => {
  assert.equal(readFileSync(new URL("tokens.css", root), "utf8"), renderCss());
  assert.equal(readFileSync(new URL("tokens.json", root), "utf8"), renderJson());
});

// The four fonts (owner, 16 Dec 2026, plan F55): Plus Jakarta Sans and Sofachrome are out for good.
test("only the four fonts: Inverter, DM Sans, Resolution, Sacramento", () => {
  const text = readFileSync(new URL("src/index.ts", root), "utf8") + renderCss() + renderJson();
  assert.doesNotMatch(text, /jakarta|sofachrome/i);
  const four = ["Inverter", "DM Sans", "Resolution", "Sacramento"];
  for (const face of [font.num, font.title, font.display, font.text, font.script]) assert.ok(four.includes(face), `${face} is not one of the four`);
});

test("text and accent stay readable on the ground", () => {
  assert.ok(contrast(role.text, role.ground) >= 4.5);
  assert.ok(contrast(role.accent, role.ground) >= 4.5);
  assert.ok(contrast(role.onAccent, role.accent) >= 4.5);
  assert.ok(contrast(role.text, role.fill) >= 4.5);
});

test("Inverter is in tokens/fonts as an OTF with tnum and a WOFF2", () => {
  const otf = readFileSync(new URL("fonts/Inverter-Bold.otf", root));
  assert.equal(otf.subarray(0, 4).toString("latin1"), "OTTO");
  assert.ok(otf.includes("tnum"));
  assert.ok(otf.includes("Inverter-Bold"));
  const woff2 = readFileSync(new URL("fonts/Inverter-Bold.woff2", root));
  assert.equal(woff2.subarray(0, 4).toString("latin1"), "wOF2");
  assert.equal(woff2.subarray(4, 8).toString("latin1"), "OTTO");
  assert.equal(woff2.readUInt32BE(16), otf.length);
});

/** The glyph id the OTF's Windows Unicode cmap (3,1, format 4) gives a BMP code point; 0 when it has none. */
function glyphFor(font: Buffer, code: number): number {
  const table = (tag: string) => {
    for (let i = 0, r = 12; i < font.readUInt16BE(4); i++, r += 16) if (font.toString("latin1", r, r + 4) === tag) return font.readUInt32BE(r + 8);
    throw new Error(`no ${tag} table`);
  };
  const cmap = table("cmap");
  let s = 0;
  for (let i = 0, r = cmap + 4; i < font.readUInt16BE(cmap + 2); i++, r += 8) {
    if (font.readUInt16BE(r) === 3 && font.readUInt16BE(r + 2) === 1) s = cmap + font.readUInt32BE(r + 4);
  }
  assert.ok(s && font.readUInt16BE(s) === 4, "a (3,1) format 4 cmap");
  const n = font.readUInt16BE(s + 6); // segCount × 2
  for (let i = 0; i < n; i += 2) {
    if (font.readUInt16BE(s + 14 + i) < code) continue;
    const start = font.readUInt16BE(s + 16 + n + i);
    if (start > code) return 0;
    const delta = font.readUInt16BE(s + 16 + 2 * n + i);
    const rangeAt = s + 16 + 3 * n + i;
    const range = font.readUInt16BE(rangeAt);
    if (range === 0) return (code + delta) & 0xffff;
    const glyph = font.readUInt16BE(rangeAt + range + 2 * (code - start));
    return glyph && (glyph + delta) & 0xffff;
  }
  return 0;
}

// 1.0.1 (owner, 16 Dec 2026) adds the accents, # @ × − and U+202F that titles need; 1.0 had none of these.
test("Inverter is 1.0.1: accents, @, − and the narrow no-break space", () => {
  const otf = readFileSync(new URL("fonts/Inverter-Bold.otf", root));
  for (const c of ["é", "Ç", "@", "#", "×", "−", " "]) assert.notEqual(glyphFor(otf, c.codePointAt(0)!), 0, `Inverter has ${c}`);
  assert.equal(glyphFor(otf, 0x4e00), 0); // and it can say no
  assert.ok(otf.includes(Buffer.from("Version 1.001", "utf16le").swap16()), "name table reads Version 1.001");
});

/** An `rgba(r, g, b, a)` shade laid over a `#rrggbb` ground, as the `#rrggbb` the eye sees. */
function over(rgba: string, ground: string): string {
  const m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(rgba);
  if (!m) throw new Error(`not an rgba colour: ${rgba}`);
  const a = Number(m[4]);
  const bg = channels(ground);
  return "#" + [m[1], m[2], m[3]].map((c, i) => Math.round(Number(c) * a + bg[i]! * (1 - a)).toString(16).padStart(2, "0")).join("");
}

test("the Take 3 muted words stay readable on their grounds", () => {
  for (const [shade, ground] of [
    [role.pearl2, palette.indigo],
    [role.pearl2, palette.ink],
    [role.ink2, palette.pearl],
    [role.paper2, palette.pearl],
  ] as const) {
    const ratio = contrast(over(shade, ground), ground);
    assert.ok(ratio >= 4.5, `${shade} on ${ground} is ${ratio.toFixed(2)}:1`);
  }
});

test("the navbar's labels stay readable over the brightest and darkest picture", () => {
  const dark = contrast(glass.label, over(glassTint.dark, "#ffffff"));
  assert.ok(dark >= 4.5, `Stone on the dark bar over white is ${dark.toFixed(2)}:1`);
  const light = contrast(palette.ink, over(glassTint.light, "#000000"));
  assert.ok(light >= 4.5, `Ink on the light bar over black is ${light.toFixed(2)}:1`);
});

test("Take 3 leaves the old hairline, text-2 and glass border as they were", () => {
  const css = renderCss();
  for (const line of ["--orbit-hairline: rgba(223, 218, 215, 0.08);", "--orbit-text-2: rgba(223, 218, 215, 0.64);", "--orbit-glass-border: rgba(223, 218, 215, 0.22);"]) assert.ok(css.includes(line), line);
});

test("labels on the accent are Charcoal: Stone on it is too faint", () => {
  assert.ok(contrast(role.text, role.accent) < 3);
});

test("indigo stays a fill: it fails as text on the ground", () => {
  assert.ok(contrast(palette.indigo, role.ground) < 3);
});

test("the ground is #rrggbb, since the app appends hex opacity to it", () => {
  assert.match(role.ground, /^#[0-9a-f]{6}$/i);
});

/** Every file of the given extensions under each folder that exists, as [path from the repo root, text]. */
function* sources(dirs: string[], ext = /\.(css|tsx?)$/): Generator<[string, string]> {
  for (const dir of dirs) {
    const base = new URL(`../../${dir}/`, import.meta.url);
    if (!existsSync(base)) continue;
    for (const file of readdirSync(base, { recursive: true }) as string[]) {
      if (ext.test(file)) yield [`${dir}/${file}`, readFileSync(new URL(file, base), "utf8")];
    }
  }
}

test("every --orbit-* the web, Galaxy and the Console use exists in tokens.css", () => {
  const defined = new Set([...renderCss().matchAll(/--orbit-[a-z0-9-]+(?=:)/g)].map((m) => m[0]));
  for (const [file, text] of sources(["web/src", "galaxy/src", "console/src"])) {
    for (const [name] of text.matchAll(/--orbit-[a-z0-9-]+/g)) {
      assert.ok(defined.has(name), `${file} uses ${name}, which tokens.css doesn't define`);
    }
  }
});

// The greens retired on 15 Dec 2026 (plan F50), by token name, hex or rgb triplet. Their palette keys stay only for
// stored ad colours, which the app maps; test fixtures (a poster's colour) may still use the hexes.
test("no surface or its scripts draws in the retired greens", () => {
  const allowed = new Set(["app/src/orbitAd.tsx"]);
  const names = /\b(palette|P)\.(sage|moss|forest|night)\b|--orbit-(sage|moss|forest|night)\b/;
  const values = /#(869381|1d372a|515f46|081b17)\b|\b(134, *147, *129|29, *55, *42|81, *95, *70|8, *27, *23)\b/i;
  const dirs = ["web", "galaxy", "console", "app", "host", "hq", "mobile"].flatMap((d) => [`${d}/src`, `${d}/scripts`]);
  const hits: string[] = [];
  for (const [file, text] of sources(dirs, /\.(css|tsx?|cjs|mjs|json)$/)) {
    if (allowed.has(file) || file.endsWith(".test.ts")) continue;
    for (const re of [names, values]) {
      const hit = re.exec(text);
      if (hit) hits.push(`${file} uses ${hit[0]}`);
    }
  }
  assert.deepEqual(hits, []);
});
