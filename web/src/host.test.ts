import assert from "node:assert/strict";
import { test } from "node:test";
import { cardDay, errorLines, siteLabel } from "./app/(home)/h/[slug]/parts.ts";

// A host's page (/h/<slug>, plan F52 W34): the website's pill, Follow's error in two lines, and a card's day.
test("siteLabel drops https:// and www, and draws only https", () => {
  assert.equal(siteLabel("https://www.theatticcollective.in/"), "theatticcollective.in");
  assert.equal(siteLabel("HTTPS://attic.in/shows"), "attic.in/shows");
  for (const bad of [null, "", "http://attic.in", "javascript:alert(1)", "https://", "//attic.in"]) assert.equal(siteLabel(bad), null, String(bad));
});

test("errorLines cuts at the first full stop; one sentence stays one line", () => {
  assert.deepEqual(errorLines("Can’t reach Orbit right now. Try again in a minute."), ["Can’t reach Orbit right now.", "Try again in a minute."]);
  assert.deepEqual(errorLines("Can't reach Orbit right now. Try again in a minute."), ["Can't reach Orbit right now.", "Try again in a minute."]);
  assert.deepEqual(errorLines("That host isn’t taking followers."), ["That host isn’t taking followers."]);
});

test("cardDay adds the month outside this one, in India's time", () => {
  const now = Date.parse("2026-12-16T10:00:00Z");
  assert.equal(cardDay("2026-12-19T14:30:00Z", now), "Sat 19");
  assert.equal(cardDay("2027-02-13T14:30:00Z", now), "Sat 13 Feb");
  assert.equal(cardDay("2027-12-18T14:30:00Z", now), "Sat 18 Dec"); // next year's December
  assert.equal(cardDay("2026-12-31T19:00:00Z", now), "Fri 1 Jan"); // already January in India
});
