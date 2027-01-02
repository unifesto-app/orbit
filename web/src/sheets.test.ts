import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// The build puts stylesheets in an order of its own, which next dev doesn't show. So where one element has a class from
// each of two sheets and both set a property, the later sheet wins, whichever that is: Home's Book button had pale words
// on a pale ground that way (2 Jan 2027). A page's own class is written twice (.book.book), or the shared one is in :where.
// This sees two classes in one className, and a class that composes another. It doesn't see a class handed to another
// component (the Event page's Word), nor what stands inside one (.head h2): those are for whoever writes them.
const root = fileURLToPath(new URL("./app/(new)", import.meta.url));
const TINTS = ["clear", "dark", "iris", "ink", "bright", "light", "pale"];

type Sheet = Map<string, [prop: string, value: string][]>;
/** What each class sets when it stands alone in a selector, so at the weight of one class; with ::before, as its own. */
function alone(css: string): Sheet {
  const sheet: Sheet = new Map();
  // What's in :where has no weight, and a comma in it parts nothing
  for (const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/:where\([^()]*\)/g, ":where").matchAll(/([^{};]+)\{([^{}]*)\}/g))
    for (const s of selectors!.split(",").map((x) => x.trim())) {
      if (!/^\.[\w-]+(::[\w-]+)?$/.test(s)) continue;
      const set = [...body!.matchAll(/(?<![\w-])([\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1]!, m[2]!.trim()] as [string, string]);
      sheet.set(s.slice(1), [...(sheet.get(s.slice(1)) ?? []), ...set]);
    }
  return sheet;
}

const PARTS: Record<string, string[]> = { gap: ["row-gap", "column-gap"], inset: ["top", "right", "bottom", "left"] };
const over = (a: string, b: string) => a === b || !!PARTS[a]?.includes(b) || (b.startsWith(`${a}-`) && !/^(border-radius|flex-(direction|wrap|flow))$/.test(b));
/** The properties two classes of different sheets both set, and not alike. */
function ties(a: Sheet, x: string, b: Sheet, y: string): string[] {
  return ["", "::before", "::after"].flatMap((pe) =>
    (a.get(x + pe) ?? []).flatMap(([p, v]) => (b.get(y + pe) ?? []).filter(([q, w]) => (over(p, q) || over(q, p)) && !(p === q && v === w)).map(([q]) => `.${x}${pe} ${p}, .${y}${pe} ${q}`)),
  );
}

test("the check catches one property set by two sheets at one weight", () => {
  const glass = alone(".btn, .paint { color: red; padding: 1px 2px; border: 0; gap: 1px } .btn::before { inset: 0 } :where(.a, .btn, .b) { display: flex }");
  const at = (css: string) => ties(glass, "btn", alone(css), "book");
  assert.deepEqual(at(".book { color: blue }"), [".btn color, .book color"]);
  assert.deepEqual(at("@media (width < 700px) { .a, .book { padding-right: 0 } }"), [".btn padding, .book padding-right"]);
  assert.deepEqual(at(".book { column-gap: 0 } .book::before { top: 1px }"), [".btn gap, .book column-gap", ".btn::before inset, .book::before top"]);
  assert.deepEqual(at(".book { color: red; display: grid; border-radius: 0 } .book.book { color: blue } .pass .book { color: blue }"), []);
});

test("no two sheets' classes on one element set a property at one weight", () => {
  const read = (f: string) => alone(readFileSync(f, "utf8"));
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => !f.startsWith("_shell/"));
  const found: string[] = [];
  let pairs = 0;
  for (const f of files.filter((x) => x.endsWith(".tsx"))) {
    const src = readFileSync(join(root, f), "utf8");
    const from = new Map([...src.matchAll(/^import (\w+) from "(\.[^"]+\.module\.css)";/gm)].map((m) => [m[1]!, join(root, dirname(f), m[2]!)]));
    for (const [words] of src.matchAll(/`[^`]*`/g)) {
      const on = [...words.matchAll(/(?<![\w.])(\w+)(?:\.(\w+)|\[\w+\])/g)].filter((m) => from.has(m[1]!)).flatMap((m) => (m[2] ? [m[2]] : TINTS).map((c) => [from.get(m[1]!)!, c] as const));
      for (const [i, [a, x]] of on.entries())
        for (const [b, y] of on.slice(i + 1)) {
          if (a === b) continue;
          pairs++;
          found.push(...ties(read(a), x, read(b), y).map((t) => `${f}: ${t}`));
        }
    }
  }
  assert.ok(pairs > 10);
  // A class that composes another sheet's is two classes too
  for (const f of files.filter((x) => x.endsWith(".css")))
    for (const [, x, y, sheet] of readFileSync(join(root, f), "utf8").matchAll(/\.([\w-]+) \{\s*composes: ([\w-]+) from "([^"]+)"/g))
      found.push(...ties(read(join(root, f)), x!, read(join(root, dirname(f), sheet!)), y!).map((t) => `${f}: ${t}`));
  assert.deepEqual([...new Set(found)], []);
});
