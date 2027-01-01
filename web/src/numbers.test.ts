import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { figureParts } from "./app/(home)/figures-re.ts";

// Every number, price, date and time is Inverter with tabular figures (.num), never Resolution (owner, 16 Dec 2026; plan
// F54). Resolution stays for Home's words (hero lines, section heads, the kinds line, "laughs") and the monogram
// initials. The detail pages and (flow) name neither its font nor a `res` class at all; the one exception is detail's
// monogram (Mono), whose initials are Resolution (plan F52). The rest of (home) may use Resolution, on words only.
const PLACES = ["./app/(home)/event", "./app/(home)/h", "./app/(home)/p", "./app/(home)/account", "./app/(flow)", "./app/(flow)/event", "./app/(home)/detail.tsx", "./app/(home)/detail-cards.tsx", "./app/(home)/detail.module.css"];
// --font-res; a module's res class (s.res, w["res"]) or the CSS rule (.res); "res" as a class name in markup.
const MONO = /\.mono > span \{[^}]*--font-res[^}]*\}/;
const RES = /--font-res|\.res\b|\[\s*["'`]res["'`]\s*\]|className=["'`{]*res\b/;

const at = (place: string) => fileURLToPath(new URL(place, import.meta.url));
const filesIn = (place: string, ext = /\.(tsx?|css)$/) => {
  const path = at(place);
  return statSync(path).isDirectory()
    ? readdirSync(path, { recursive: true, encoding: "utf8" }).filter((f) => ext.test(f)).map((f) => join(path, f))
    : [path];
};

test("the Resolution check catches each way of using it", () => {
  for (const bad of ["var(--font-res)", "s.res", "w.res}", '.res {', 'w["res"]', 'className="res"', "className={`res big`}"]) assert.match(bad, RES, bad);
  for (const ok of ["const res = await get()", "res?.ok", "await res.json()", "w.result", "x.resolve()"]) assert.doesNotMatch(ok, RES, ok);
});

test("no amount or time on the detail pages is in Resolution", () => {
  for (const place of PLACES) {
    const files = filesIn(place);
    assert.ok(files.length > 0, place);
    for (const file of files) {
      let text = readFileSync(file, "utf8");
      if (file.endsWith("detail.module.css")) {
        assert.match(text, MONO, "the monogram's initials are in Resolution");
        text = text.replace(MONO, "");
      }
      assert.doesNotMatch(text, RES, `${file} uses Resolution; use .num`);
    }
  }
  // The host page draws its cards through Cards only.
  assert.doesNotMatch(readFileSync(at("./app/(home)/h/[slug]/page.tsx"), "utf8"), /<Card\b/);
});

// A JSX tag, its attributes' braces up to three deep (so `=>` and `>` inside them don't end it).
const B = String.raw`\{(?:[^{}]|\{(?:[^{}]|\{[^{}]*\})*\})*\}`;
const TAG = new RegExp(String.raw`<(/?)([A-Za-z][\w.]*)((?:\s+[^\s=>{}/]+(?:=(?:"[^"]*"|${B}))?|\s+${B})*)\s*(/?)>`, "g");
// The last: res among other classes, now it's a global one on the new pages ("title res", `${s.h} res`).
const RES_CLASS = /\b\w+\.res\b|\[\s*["'`]res["'`]\s*\]|className=["'`{]*res\b|className=[^>]*?(?<![\w.-])res(?![\w.-])/;

/** What each element with a Resolution class holds: its children's source, tags (and their attributes) taken out. */
function resolutionContents(src: string): string[] {
  const out: string[] = [];
  for (const open of src.matchAll(TAG)) {
    const [whole, close, name, attrs, self] = open;
    if (close || self || !RES_CLASS.test(attrs)) continue;
    const start = open.index + whole.length;
    let depth = 1;
    let end = src.length;
    for (const t of src.slice(start).matchAll(TAG)) {
      if (t[2] !== name || t[4]) continue;
      depth += t[1] ? -1 : 1;
      if (!depth) {
        end = start + t.index;
        break;
      }
    }
    out.push(src.slice(start, end).replace(TAG, " "));
  }
  return out;
}

/** Why a Resolution element's contents print a number, or null: only words, initials() and labels may be in it. */
function printsNumber(content: string): string | null {
  // The innermost {…} of the children: each must print words. ponytail: a component inside (<List />) isn't followed.
  for (const [, raw] of content.matchAll(/\{([^{}]*)\}/g)) {
    // A guard around children (`i > 0 && (✦)`) prints its children, which are literal text here
    const leaf = raw.trim().replace(/^[^()]*&&\s*\(([\s\S]*)\)$/, "$1").trim();
    if (raw.trim() !== leaf) {
      if (/\d/.test(leaf)) return leaf;
      continue;
    }
    if (/^\/\*[\s\S]*\*\/$/.test(leaf) || /^(?:initials|letters)\([\w.]*\)$/.test(leaf) || /^\w+\.label$/.test(leaf) || /^"[^"\d]*"$/.test(leaf)) continue;
    return leaf;
  }
  const words = content.replace(/\{[^{}]*\}/g, " ").replace(/[{}]/g, " ");
  return /[\d₹%]/.test(words) ? words.trim() : null;
}

test("the Home words check tells words from numbers", () => {
  const ok = ["laughs", "{initials(l.name)}", "{shown.kinds.map((c) => ( {c.label} ))}", "{categories.map((c, i) => ( { i > 0 && ( ✦ ) } {c.label} ))}"];
  for (const c of ok) assert.equal(printsNumber(c), null, c);
  for (const c of ["48h", "Sat 20", "{time(e.startsAt)}", "{d.n}", "{formatPrice(p)}", "{dateParts(e.startsAt).date}", "{f.headline}", "{xs.map((x) => ( {time(x)} ))}"])
    assert.notEqual(printsNumber(c), null, c);
  assert.deepEqual(resolutionContents('<span className={`${s.res} ${s.n}`}>{d.n}</span><b className={s.x}>1</b>'), ["{d.n}"]);
  for (const c of ['"title res"', "{`${s.h} res`}", '{[s.a, "res"].join(" ")}']) assert.deepEqual(resolutionContents(`<b className=${c}>₹99</b>`), ["₹99"], c);
  assert.deepEqual(resolutionContents("<b className={s.rest}>1</b>"), []);
  assert.deepEqual(resolutionContents("<div className={s.res}><Link href={x({ a: 1 })} onClick={() => go()}>{c.label}</Link></div>").map((c) => c.trim()), ["{c.label}"]);
});

test("Home, today's and the new one, sets only words in Resolution; its numbers and prices are .num", () => {
  const files = ["./app/(home)", "./app/(new)"].flatMap((d) => filesIn(d, /\.(tsx|css)$/));
  for (const file of files.filter((f) => f.endsWith(".tsx"))) {
    for (const c of resolutionContents(readFileSync(file, "utf8"))) {
      const n = printsNumber(c);
      assert.equal(n, null, `${file}: Resolution holds "${n}"; numbers, prices and dates are .num`);
    }
  }
  // A CSS rule may set Resolution only on a res class, or on these words: a venue's named tile, the kinds line's and the
  // hero pictures' ⏸ ▶, and the monogram's initials.
  const WORDS = new Set([".res", ".named > span", ".pause.pause", ".show .pause", ".mono > span"]);
  for (const file of files.filter((f) => f.endsWith(".css"))) {
    for (const [, selector] of readFileSync(file, "utf8").matchAll(/([^{};/]+)\{[^}]*--font-res/g)) {
      assert.ok(WORDS.has(selector.replace(/\/\*[\s\S]*?\*\//g, "").trim()), `${file}: "${selector.trim()}" is in Resolution`);
    }
  }
  // Card's time (and its price) is always .num: on Home, Explore, the Event page and the host page.
  const week = readFileSync(at("./app/(home)/week.tsx"), "utf8");
  const card = week.slice(week.indexOf("export function Card"));
  for (const what of ["{time(e.startsAt)}", "{formatPrice(e.pricePaise ?? 0)}"]) {
    const span = card.match(new RegExp(String.raw`<span className=\{?[^>]*>${what.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</span>`));
    assert.ok(span, `Card shows ${what}`);
    assert.match(span[0], /\bnum\b/, `Card's ${what} is .num`);
    assert.doesNotMatch(span[0], RES, `Card's ${what} is not Resolution`);
  }
});

// The hero, its live parts and the ticket are drawn from literal text: a digit there is in a .num element (plan call
// 10: in a mixed line only the date, time, count or price). Titles are I12's, so "48-hour" stays in the title's face
// for now.
test("the hero's literal digits are .num", () => {
  for (const place of ["./app/(home)/hero.tsx", "./app/(home)/live.tsx", "./app/(home)/ticket.tsx"]) {
    const src = readFileSync(at(place), "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "");
    for (const m of src.matchAll(/<(\w+)((?:[^<>{}]|\{[^{}]*\})*)>([^<>{}]*\d[^<>{}]*)</g)) {
      const [, , attrs, text] = m;
      if (/48-hour hackathon/.test(text)) continue;
      assert.match(attrs, /\bnum\b/, `${place}: "${text.trim()}" is not .num`);
    }
  }
});

// The new Home's rows mix words and figures in one line, so each time and price there says it's .num itself.
test("every time and price drawn on the new Home is .num", () => {
  let seen = 0;
  for (const file of filesIn("./app/(new)/_home", /\.tsx$/)) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/<span([^>]*(?:\$\{[^}]*\}[^>]*)*)>\s*\{(?:timeUp|formatPrice|whenShort)\(/g)) {
      seen++;
      assert.match(m[1]!, /\bnum\b/, `${file}: ${m[0].slice(0, 80)}`);
    }
  }
  assert.ok(seen >= 5, `${seen} found`);
});

test("Figures puts a date, a time or a figure in one run, never part of a word", () => {
  const runs = (s: string) => figureParts(s).filter((_, i) => i % 2);
  assert.deepEqual(runs("Sat 20"), ["Sat 20"]);
  assert.deepEqual(runs("20 Dec"), ["20 Dec"]);
  assert.deepEqual(runs("Booking opens Sat 20 Dec, 7:30 PM"), ["Sat 20 Dec", "7:30 PM"]);
  assert.deepEqual(runs("Doors 7 pm"), ["7 pm"]);
  assert.deepEqual(runs("₹1,200 + 3% · 18+ only"), ["₹1,200", "3%", "18+"]);
  assert.deepEqual(runs("Sat 20,"), ["Sat 20"]);
  for (const word of ["B2B", "5GHz", "PS5"]) assert.deepEqual(runs(word), [], word);
  for (const s of ["Opens Sat 20 Dec, 7 pm", "3% from the buyer, 2% from you", "© 2027 Unusual Studios", "B2B at 7."]) assert.equal(figureParts(s).join(""), s);
});
