import assert from "node:assert/strict";
import { test } from "node:test";

import { categories, categoriesFor, movedCategory } from "./categories.ts";

test("the ten Discover tiles, in the doc's order", () => {
  assert.deepEqual(
    categories.map((c) => c.slug),
    ["comedy", "jams", "meetups", "hackathons", "fests", "workshops", "gaming", "sports", "run-clubs", "events"],
  );
});

test("every old category moves onto one of the ten, and none of the old ones is still a tile", () => {
  const slugs = new Set<string>(categories.map((c) => c.slug));
  assert.deepEqual(movedCategory, { music: "jams", film: "events", startups: "events" });
  for (const [old, now] of Object.entries(movedCategory)) {
    assert.ok(slugs.has(now), `${old} moves to ${now}, a tile`);
    assert.ok(!slugs.has(old), `${old} isn't a tile any more`);
  }
});

test("categoriesFor finds categories by label or search words, one direction only (F37)", () => {
  assert.deepEqual(categoriesFor("garba"), ["fests"]);
  assert.ok(categoriesFor("open").includes("comedy"));
  assert.ok(categoriesFor("mic").includes("comedy"));
  assert.ok(categoriesFor("Jams").includes("jams"));
  assert.ok(!categoriesFor("plan").includes("gaming"), "the word inside the query doesn't count");
  assert.deepEqual(categoriesFor("sports"), ["sports"]); // not Gaming through "esports"
  for (const w of ["stand-up", "stand", "up"]) assert.ok(categoriesFor(w).includes("comedy"), w);
  assert.ok(!categoriesFor("work").includes("meetups"), "not through networking");
  for (const c of categories) {
    assert.ok(c.words.length > 0, c.slug);
    for (const w of c.words) assert.equal(w, w.toLowerCase());
  }
});
