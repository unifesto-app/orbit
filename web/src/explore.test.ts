import assert from "node:assert/strict";
import { test } from "node:test";
import { exploreHref, heading, readParams } from "./app/(site)/explore/params.ts";

test("Explore keeps only valid params, and a city in its own spelling", () => {
  assert.deepEqual(readParams({ q: "  jam ", when: "weekend", free: "1", category: "comedy", in: "hyderabad" }), {
    q: "jam",
    when: "weekend",
    free: true,
    category: "comedy",
    in: "Hyderabad",
  });
  assert.deepEqual(readParams({ q: " ", when: "never", free: "yes", category: "nope", in: "Atlantis" }), {});
  assert.deepEqual(readParams({ q: ["a", "b"] }), { q: "a" });
  assert.equal(readParams({ q: "x".repeat(150) }).q?.length, 100);
});

test("Explore's links change one part and keep the rest", () => {
  const p = readParams({ when: "today", in: "Pune" });
  assert.equal(exploreHref(p, { when: "weekend" }), "/explore?when=weekend&in=Pune");
  assert.equal(exploreHref(p, { when: undefined }), "/explore?in=Pune");
  assert.equal(exploreHref({}, {}), "/explore");
});

test("Explore's heading says what's shown", () => {
  assert.equal(heading({ category: "comedy", when: "weekend" }), "Comedy, this weekend");
  assert.equal(heading({ free: true, when: "week" }), "Free, next 7 days");
  assert.equal(heading({ q: "jam" }), "Results");
});
