import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicHost, PublicSlots, Week } from "@orbit/contract";
import { cardDay, errorLines, siteLabel } from "./app/(home)/h/[slug]/parts.ts";
import { hostDescription, hostLd, hoursLd } from "./app/(home)/h/[slug]/seo.ts";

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

// What search reads (WEB55).
const club = { kind: "college-club", slug: "attic", name: "The Attic", city: "Hyderabad", logo: "/l", banner: "/b", about: "Plays.\n\nAnd more.", website: "https://attic.in" } as PublicHost;
const turf = { ...club, kind: "venue", slug: "turf", name: "Turf" } as PublicHost;
const week: Week = [null, [6, 22], [6, 24], [11, 26], [0, 24], [6, 30], [23, 24]];
const venue = { address: "Plot 1, Road 2", area: "Gachibowli", lat: 17.4, lng: 78.3, week };
const slots = (x: Partial<PublicSlots> = {}) => ({ day: "2026-12-10", opening: null, venue, stations: [{ name: "Box cricket" }, { name: "Football" }], ...x }) as PublicSlots;

test("hoursLd: closed days out, past midnight the next morning's, midnight and 24 hours a minute early", () => {
  assert.deepEqual(
    hoursLd(week).map((h) => [h.dayOfWeek, h.opens, h.closes]),
    [
      ["Monday", "06:00", "22:00"],
      ["Tuesday", "06:00", "23:59"],
      ["Wednesday", "11:00", "02:00"],
      ["Thursday", "00:00", "23:59"],
      ["Friday", "06:00", "05:59"],
      ["Saturday", "23:00", "23:59"],
    ],
  );
});

test("hostLd: a host that isn't a venue is as it was, byte for byte", () => {
  const was =
    '{"@context":"https://schema.org","@type":"Organization","name":"The Attic","url":"https://heyorbit.in/h/attic","logo":"/l","image":"/b","description":"Plays.\\n\\nAnd more.","address":{"@type":"PostalAddress","addressLocality":"Hyderabad","addressCountry":"IN"},"sameAs":["https://attic.in"]}';
  assert.equal(JSON.stringify(hostLd(club)), was);
  assert.equal(JSON.stringify(hostLd(club, slots())), was);
});

test("hostLd: a venue is a place, with its address, point and hours only when they're sent", () => {
  const ld = hostLd(turf, slots());
  assert.equal(ld["@type"], "LocalBusiness");
  assert.deepEqual(ld.address, { "@type": "PostalAddress", streetAddress: "Plot 1, Road 2", addressLocality: "Hyderabad", addressCountry: "IN" });
  assert.deepEqual(ld.geo, { "@type": "GeoCoordinates", latitude: 17.4, longitude: 78.3 });
  assert.equal(ld.openingHoursSpecification?.length, 6);
  for (const none of [null, slots({ venue: undefined })])
    assert.deepEqual(hostLd(turf, none), { ...hostLd(club), "@type": "LocalBusiness", name: "Turf", url: "https://heyorbit.in/h/turf" });
});

test("hostDescription: a venue's starts with what's there and where; others keep theirs", () => {
  assert.equal(hostDescription(turf, slots()), "Box cricket and Football · Gachibowli. Plays. And more.");
  assert.equal(hostDescription({ ...turf, about: null }, slots({ venue: undefined })), "Box cricket and Football · Hyderabad");
  assert.equal(hostDescription(turf, slots({ stations: [] })), "Plays. And more.");
  assert.equal(hostDescription(turf, null), "Plays. And more.");
  assert.equal(hostDescription({ ...club, about: " " }), "College club · Hyderabad");
  assert.equal(hostDescription({ ...turf, about: "x".repeat(200) }, slots()).length, 160);
});
