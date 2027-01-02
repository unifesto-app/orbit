import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The new site has eight text sizes, and the button's own (docs/design/website/home-plan.md, Corrections and decision f).
const root = fileURLToPath(new URL("./app/(new)", import.meta.url));
const files = (ext: RegExp) => readdirSync(root, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => ext.test(f)).map((f) => [f, readFileSync(join(root, f), "utf8")] as const);
// A phone's screen is a picture of an app, scaled whole, so its text keeps the app's sizes (S8).
const SCREENS = ["_home/ticket.module.css", "_phone/phone.module.css"];

// The Event page's biggest word has sizes of its own where the eighth doesn't fit (the drawings' 100 and 52): on a tablet, and on a phone, where "tomorrow" is as wide as it can be and the narrowest have less of all of them.
const WORD = { file: "_event/hero.module.css", sizes: ["var(--s8)", "min(var(--s8), calc((100vw - 2.5rem) * 0.212))", "min(6.25rem, calc((100vw - 6rem) * 0.149))", "min(3.25rem, calc((100vw - 2.5rem) * 0.148))"] };

/** The text sizes a stylesheet sets that it may not. The `font` shorthand sets one too, so only `inherit` passes; a name
 * of the sheet's own passes when everything it's given there is one of the eight. */
function strays(file: string, css: string): string[] {
  css = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const given = (name: string) => [...css.matchAll(new RegExp(`(?<![\\w-])${name}\\s*:\\s*([^;}]+)`, "g"))].map((m) => m[1]!.trim());
  const one = (v: string): boolean => {
    if (/^var\(--s[1-8]\)$/.test(v)) return true;
    const own = /^var\((--[\w-]+)\)$/.exec(v)?.[1];
    return !!own && given(own).length > 0 && given(own).every((x) => /^var\(--s[1-8]\)$/.test(x));
  };
  const set = [...css.matchAll(/(?<![\w-])(font|font-size)\s*:\s*([^;}]+)/g)].map(([, prop, value]) => [prop, value!.trim()] as const);
  return set
    .filter(([prop, v]) => (prop === "font" ? v !== "inherit" : !one(v) && !(v === "var(--btn)" && file === "_shell/glass.module.css") && !(v === "var(--word)" && file === WORD.file)))
    .map(([prop, v]) => `${prop}: ${v}`);
}

test("the check catches a size of its own, in either form", () => {
  assert.deepEqual(strays("a.css", "a { font-size: var(--s1) } b { font-size:17px; } c { font: 400 1rem/1 x }"), ["font-size: 17px", "font: 400 1rem/1 x"]);
  assert.deepEqual(strays("a.css", "a { font-size: var(--btn); font-family: x; line-height: 2rem }"), ["font-size: var(--btn)"]);
  assert.deepEqual(strays("a.css", "a { --n: var(--s1); font-size: var(--n) } b { --n: var(--s2) } c { font-size: var(--m) }"), ["font-size: var(--m)"]);
  assert.deepEqual(strays("a.css", "a { --n: var(--s1); font-size: var(--n) } b { --n: 9px }"), ["font-size: var(--n)"]);
  assert.deepEqual(strays("_shell/glass.module.css", "a { font-size: var(--btn) }"), []);
});

test("every text size on the new site is one of the eight, or the button's", () => {
  const css = files(/\.css$/);
  assert.ok(css.length > 3);
  for (const [f, src] of css) {
    if (SCREENS.includes(f)) continue;
    // new.css sets the root's, which every rem is a part of
    assert.deepEqual(strays(f, f === "new.css" ? src.replace(/html \{[^}]*\}/, "") : src), [], f);
  }
  for (const [f, src] of files(/\.tsx$/)) assert.doesNotMatch(src, /fontSize/, f);
});

test("the Event page's word is only ever one of its own sizes", () => {
  const css = readFileSync(join(root, WORD.file), "utf8");
  assert.deepEqual([...new Set([...css.matchAll(/--word:\s*([^;]+);/g)].map((m) => m[1]!))].sort(), [...WORD.sizes].sort());
});

// The sizes themselves, in pixels at 1rem = 16: laptop and tablet, then the phone.
test("new.css holds the two scales, and nothing else changes one", () => {
  const scales = (css: string) => [...css.matchAll(/--s([1-8]): (?:max\(14px, )?([\d.]+)rem/g)].map((m) => Number(m[2]) * 16);
  const all = files(/\.css$/);
  assert.deepEqual(scales(all.find(([f]) => f === "new.css")![1]), [15, 17, 21, 26, 36, 52, 72, 128, 14, 16, 18, 21, 26, 30, 40, 64]);
  for (const [f, src] of all) if (f !== "new.css") assert.doesNotMatch(src, /--(?:s[1-8]|btn)\s*:/, f);
});

// A bare <section> would have no navbar over it: Section asks for its tone, by type.
test("every section of Home is a Section", () => {
  for (const [f, src] of files(/^_home\/.*\.tsx$/)) assert.doesNotMatch(src, /<section\b/, f);
});

// new.css grows the root's size with the window, and that stays on after a move to an older page: a rem there would
// change size by the way someone came.
test("no older page sizes anything in rem", () => {
  const app = fileURLToPath(new URL("./app", import.meta.url));
  for (const f of readdirSync(app, { recursive: true, encoding: "utf8" })) {
    if (!/\.css$/.test(f) || f.startsWith("(new)")) continue;
    assert.doesNotMatch(readFileSync(join(app, f), "utf8").replace(/\/\*[\s\S]*?\*\//g, ""), /\d(?:rem|rlh)\b/, f);
  }
});
