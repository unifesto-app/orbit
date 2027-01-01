import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The new site has eight text sizes, and the button's own (docs/design/website/home-plan.md, Corrections and decision f).
const root = fileURLToPath(new URL("./app/(new)", import.meta.url));
const files = (ext: RegExp) => readdirSync(root, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => ext.test(f)).map((f) => [f, readFileSync(join(root, f), "utf8")] as const);
// The Duo's screen is a picture of the app, scaled whole, so its text keeps the app's sizes (S8).
const SCREEN = "_home/ticket.module.css";

/** The text sizes a stylesheet sets that it may not. The `font` shorthand sets one too, so only `inherit` passes. */
function strays(file: string, css: string): string[] {
  const set = [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(?<![\w-])(font|font-size)\s*:\s*([^;}]+)/g)].map(([, prop, value]) => [prop, value!.trim()] as const);
  return set
    .filter(([prop, v]) => (prop === "font" ? v !== "inherit" : !/^var\(--s[1-8]\)$/.test(v) && !(v === "var(--btn)" && file === "_shell/glass.module.css")))
    .map(([prop, v]) => `${prop}: ${v}`);
}

test("the check catches a size of its own, in either form", () => {
  assert.deepEqual(strays("a.css", "a { font-size: var(--s1) } b { font-size:17px; } c { font: 400 1rem/1 x }"), ["font-size: 17px", "font: 400 1rem/1 x"]);
  assert.deepEqual(strays("a.css", "a { font-size: var(--btn); font-family: x; line-height: 2rem }"), ["font-size: var(--btn)"]);
  assert.deepEqual(strays("_shell/glass.module.css", "a { font-size: var(--btn) }"), []);
});

test("every text size on the new site is one of the eight, or the button's", () => {
  const css = files(/\.css$/);
  assert.ok(css.length > 3);
  for (const [f, src] of css) {
    if (f === SCREEN) continue;
    // new.css sets the root's, which every rem is a part of
    assert.deepEqual(strays(f, f === "new.css" ? src.replace(/html \{[^}]*\}/, "") : src), [], f);
  }
  for (const [f, src] of files(/\.tsx$/)) assert.doesNotMatch(src, /fontSize/, f);
});

test("every section of Home says what the navbar is drawn in over it", () => {
  for (const [f, src] of files(/^_home\/.*\.tsx$/)) {
    for (const [tag] of src.matchAll(/<Section\b[^>]*>/g)) assert.match(tag, /\btone=/, f);
  }
});
