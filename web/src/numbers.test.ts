import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Amounts, times and step numbers are never in Resolution (owner, 15 Dec 2026: its digits can be misread), so the
// detail pages name neither its font nor week.module.css's `res` class: they use .num (plan F51). The one exception is
// detail's monogram (Mono): its initials are Resolution, and it holds no number (plan F52).
const PLACES = ["./app/(home)/event", "./app/(home)/h", "./app/(home)/p", "./app/(home)/account", "./app/(flow)", "./app/(flow)/event", "./app/(home)/detail.tsx", "./app/(home)/detail-cards.tsx", "./app/(home)/detail.module.css"];
// --font-res; a module's res class (s.res, w["res"]) or the CSS rule (.res); "res" as a class name in markup.
const MONO = /\.mono > span \{[^}]*--font-res[^}]*\}/;
const RES = /--font-res|\.res\b|\[\s*["'`]res["'`]\s*\]|className=["'`{]*res\b/;

test("the Resolution check catches each way of using it", () => {
  for (const bad of ["var(--font-res)", "s.res", "w.res}", '.res {', 'w["res"]', 'className="res"', "className={`res big`}"]) assert.match(bad, RES, bad);
  for (const ok of ["const res = await get()", "res?.ok", "await res.json()", "w.result", "x.resolve()"]) assert.doesNotMatch(ok, RES, ok);
});

test("no amount or time on the detail pages is in Resolution", () => {
  for (const place of PLACES) {
    const path = fileURLToPath(new URL(place, import.meta.url));
    const files = statSync(path).isDirectory()
      ? readdirSync(path, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f)).map((f) => join(path, f))
      : [path];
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
  // Home's Card sets its time in Resolution unless told `num`: every Card on the Event page and in detail's Cards (the
  // host's Coming up) passes it.
  for (const place of ["./app/(home)/event/[slug]/page.tsx", "./app/(home)/detail-cards.tsx"]) {
    const page = readFileSync(fileURLToPath(new URL(place, import.meta.url)), "utf8");
    const cards = page.match(/<Card\b[^>]*>/g) ?? [];
    assert.ok(cards.length > 0, `${place} uses Card`);
    for (const c of cards) assert.match(c, /\bnum\b/, `${c} needs num`);
  }
  // The host page draws its cards through Cards only.
  assert.doesNotMatch(readFileSync(fileURLToPath(new URL("./app/(home)/h/[slug]/page.tsx", import.meta.url)), "utf8"), /<Card\b/);
});
