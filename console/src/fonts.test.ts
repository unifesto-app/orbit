import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { test } from "node:test";

// The four fonts (owner, 16 Dec 2026, plan F55): Plus Jakarta Sans is out of the Console for good.
test("no file in console/src names Jakarta", () => {
  const src = new URL("./", import.meta.url);
  for (const file of readdirSync(src, { recursive: true, encoding: "utf8" })) {
    const url = new URL(file, src);
    if (file === "fonts.test.ts" || statSync(url).isDirectory()) continue;
    assert.doesNotMatch(readFileSync(url, "utf8"), /jakarta/i, `console/src/${file} names Jakarta`);
  }
});
