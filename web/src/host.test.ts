import assert from "node:assert/strict";
import { test } from "node:test";
import { cardDay, errorLines, siteLabel } from "./app/(home)/h/[slug]/parts.ts";

// A host's page (/h/<slug>, plan F52 W34): the website's pill, Follow's error in two lines, and a card's day.
test("siteLabel drops https:// and www, and draws only https", () => {
  assert.equal(siteLabel("https://www.theatticcollective.in/"), "theatticcollective.in");
  assert.equal(siteLabel("HTTPS://attic.in/shows"), "attic.in/shows");
  assert.equal(siteLabel("https://attic.in/shows/"), "attic.in/shows");
  assert.equal(siteLabel("https://attic.in//"), "attic.in");
  assert.equal(siteLabel("https://attic.in/a//b//"), "attic.in/a//b");
  assert.equal(siteLabel("https://attic.in/shows?utm=x#top"), "attic.in/shows");
  assert.equal(siteLabel("https://attic.in/#top"), "attic.in");
  assert.equal(siteLabel("https://user:pw@www.attic.in/"), "attic.in");
  for (const bad of [null, "", "http://attic.in", "javascript:alert(1)", "https://", "https://www.", "https://www./", "//attic.in"]) assert.equal(siteLabel(bad), null, String(bad));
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
  // `now` just past India's midnight at a month's end: it is 1 Dec there, so 1 Dec has no month and 30 Nov has one.
  const dec1 = Date.parse("2026-11-30T19:00:00Z");
  assert.equal(cardDay("2026-12-01T14:30:00Z", dec1), "Tue 1");
  assert.equal(cardDay("2026-11-30T14:30:00Z", dec1), "Mon 30 Nov");
});
