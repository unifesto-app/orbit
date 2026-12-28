import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { from21, under21 } from "./app/(home)/age.ts";

// 21+ events (APP17): what's marked for globals.css to hide from someone signed in and under 21.
test("only 21+ events are marked, and a list only when every event in it is", () => {
  const [a, b, c] = [{ minAge: 21 as const }, { minAge: 18 as const }, {}];
  assert.deepEqual(from21(a), { "data-21": "" });
  assert.deepEqual(from21(a, a), { "data-21": "" });
  for (const none of [[], [b], [c], [{ minAge: null }], [a, b]]) assert.deepEqual(from21(...none), {});
  assert.deepEqual(under21([a, b, c]), [b, c]);
});

test("globals.css takes them off the page, and out of the Tab order", () => {
  const css = readFileSync(new URL("./app/globals.css", import.meta.url), "utf8");
  assert.match(css, /html\[data-young\] \[data-21\],\s*html:not\(\[data-young\]\) \[data-under21\] \{\s*display: none !important;/);
});
