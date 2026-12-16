import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Amounts, times and step numbers are never in Resolution (owner, 15 Dec 2026: its digits can be misread), so the
// detail pages name neither its font nor week.module.css's `res` class: they use .num (plan F51).
const FOLDERS = ["./app/(home)/event"];
// --font-res; a module's res class (s.res, w["res"]) or the CSS rule (.res); "res" as a class name in markup.
const RES = /--font-res|\.res\b|\[\s*["'`]res["'`]\s*\]|className=["'`{]*res\b/;

test("the Resolution check catches each way of using it", () => {
  for (const bad of ["var(--font-res)", "s.res", "w.res}", '.res {', 'w["res"]', 'className="res"', "className={`res big`}"]) assert.match(bad, RES, bad);
  for (const ok of ["const res = await get()", "res?.ok", "await res.json()", "w.result", "x.resolve()"]) assert.doesNotMatch(ok, RES, ok);
});

test("no amount or time on the detail pages is in Resolution", () => {
  for (const folder of FOLDERS) {
    const dir = fileURLToPath(new URL(folder, import.meta.url));
    const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx?|css)$/.test(f));
    assert.ok(files.length > 0, folder);
    for (const file of files) assert.doesNotMatch(readFileSync(join(dir, file), "utf8"), RES, `${folder}/${file} uses Resolution; use .num`);
  }
});
