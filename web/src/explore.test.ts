import assert from "node:assert/strict";
import { test } from "node:test";
import { exploreHref, heading, readParams, seo } from "./app/(site)/explore/params.ts";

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

test("Explore's category and city views are pages of their own; words, days and Free point to them", () => {
  assert.deepEqual(seo({ q: "jam", when: "weekend", free: true, category: "run-clubs", in: "Pune" }), {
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
  assert.equal(seo({ q: "jam" }).canonical, "/explore");
  assert.equal(seo({}).title, "Explore");
});
