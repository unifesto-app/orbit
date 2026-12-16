import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { renderCss, renderJson } from "./css.ts";
import { contrast, palette, role } from "./index.ts";

const root = new URL("../", import.meta.url);

test("tokens.css and tokens.json match the source (run the build after a change)", () => {
  assert.equal(readFileSync(new URL("tokens.css", root), "utf8"), renderCss());
  assert.equal(readFileSync(new URL("tokens.json", root), "utf8"), renderJson());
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
