import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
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

test("indigo stays a fill: it fails as text on the ground", () => {
  assert.ok(contrast(palette.indigo, role.ground) < 3);
});

test("the ground is #rrggbb, since the app appends hex opacity to it", () => {
  assert.match(role.ground, /^#[0-9a-f]{6}$/i);
});

/** Every .css/.ts/.tsx file under a package's src, as [path from the repo root, text]. */
function* sources(dirs: string[]): Generator<[string, string]> {
  for (const dir of dirs) {
    const base = new URL(`../../${dir}/`, import.meta.url);
    for (const file of readdirSync(base, { recursive: true }) as string[]) {
      if (/\.(css|tsx?)$/.test(file)) yield [`${dir}/${file}`, readFileSync(new URL(file, base), "utf8")];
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

// The greens retired on 15 Dec 2026 (plan F50). Their palette keys stay only for stored ad colours, which the app maps.
test("no surface draws in the retired greens", () => {
  const allowed = new Set(["app/src/orbitAd.tsx"]);
  const dirs = ["web", "galaxy", "console", "app", "host", "hq", "mobile"].map((d) => `${d}/src`);
  for (const [file, text] of sources(dirs)) {
    if (allowed.has(file)) continue;
    const hit = /palette\.(sage|moss|forest|night)\b|--orbit-(sage|moss|forest|night)\b/.exec(text);
    assert.equal(hit, null, `${file} uses ${hit?.[0]}`);
  }
});
