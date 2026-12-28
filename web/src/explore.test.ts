import assert from "node:assert/strict";
import { test } from "node:test";
import { exploreHref, heading, narrowed, query, readParams, seo } from "./app/(home)/explore/params.ts";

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

test("Explore's language: one of the four, a link that changes it alone, and it narrows the list", () => {
  assert.deepEqual(readParams({ language: "telugu" }), { language: "telugu" });
  for (const language of ["none", "Telugu", "tamil", ""]) assert.deepEqual(readParams({ language }), {});
  assert.equal(query(readParams({ in: "Pune", language: "urdu", category: "comedy", free: "1" })), "free=1&category=comedy&language=urdu&in=Pune");
  assert.equal(exploreHref({ when: "today", language: "urdu" }, { language: undefined }), "/explore?when=today");
  assert.equal(narrowed({ language: "hindi" }), true);
});

test("Explore's heading says what's shown", () => {
  assert.equal(heading({ category: "comedy", language: "telugu", when: "weekend" }), "Comedy, in Telugu, this weekend");
  assert.equal(heading({ language: "urdu" }), "In Urdu");
  assert.equal(heading({ category: "comedy", when: "weekend" }), "Comedy, this weekend");
  assert.equal(heading({ free: true, when: "week" }), "Free, next 7 days");
  assert.equal(heading({ q: "jam" }), "Results");
});

test("Explore's category and city views are pages of their own; words, days, Free and languages point to them", () => {
  assert.deepEqual(seo({ q: "jam", when: "weekend", free: true, category: "run-clubs", language: "hindi", in: "Pune" }), {
    canonical: "/explore?category=run-clubs&in=Pune",
    title: "Run clubs in Pune",
    description: "Dates, places and ticket prices for run clubs in Pune, on Orbit.",
  });
  assert.deepEqual(seo({ category: "comedy" }), {
    canonical: "/explore?category=comedy",
    title: "Comedy",
    description: "Dates, places and ticket prices for comedy, on Orbit.",
  });
  assert.deepEqual(seo({ in: "Hyderabad", when: "today" }), {
    canonical: "/explore?in=Hyderabad",
    title: "What’s on in Hyderabad",
    description: "Dates, places and ticket prices for events in Hyderabad, on Orbit.",
  });
  assert.equal(seo({ q: "jam", language: "telugu" }).canonical, "/explore");
  assert.equal(seo({}).title, "Explore");
});
