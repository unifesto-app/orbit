import assert from "node:assert/strict";
import { test } from "node:test";
import { dateParts, festDays, initials, inLanguage, languageOf, priceRange, runtime, timeUp, when } from "./app/format.ts";

test("dates, times and runtimes in India time, as the redesign writes them", () => {
  assert.equal(when("2026-12-13T13:30:00Z"), "Sun 13 Dec, 7 pm");
  assert.equal(when("2026-12-13T14:00:00Z"), "Sun 13 Dec, 7:30 pm");
  assert.equal(when("2026-12-13T18:30:00Z"), "Mon 14 Dec, 12 am");
  assert.deepEqual(["2026-12-13T13:30:00Z", "2026-12-13T14:00:00Z"].map(timeUp), ["7 PM", "7:30 PM"]); // the Event page
  assert.deepEqual(dateParts("2026-12-13T18:30:00Z"), { date: "14", weekday: "Mon" }); // past midnight in India
  const at = "2026-12-14T13:30:00Z";
  const plus = (m: number) => new Date(Date.parse(at) + m * 60_000).toISOString();
  assert.deepEqual([45, 90, 120, 150, 180].map((m) => runtime(at, plus(m))), ["45 min", "90 min", "2 hours", "2.5 hours", "3 hours"]);
  assert.equal(runtime(at, plus(60)), "1 hour");
  assert.equal(festDays("2026-12-12T04:30:00Z", "2026-12-12T17:30:00Z"), "One day, 10 am to 11 pm");
  assert.equal(festDays("2026-12-11T12:30:00Z", "2026-12-13T17:30:00Z"), "3 days, Fri 11 to Sun 13 Dec");
});

test("an event's language line and its codes for search", () => {
  assert.equal(languageOf({ languages: ["telugu", "english"], details: { language: "Hindi" } }), "Telugu and English");
  assert.equal(languageOf({ languages: ["none"], details: {} }), "No words");
  assert.equal(languageOf({ languages: [], details: { language: "Tamil" } }), "Tamil");
  assert.equal(languageOf({ details: {} }), "");
  assert.deepEqual([inLanguage(["telugu", "hindi", "english", "urdu"]), inLanguage(["none"]), inLanguage(undefined)], [["te", "hi", "en", "ur"], undefined, undefined]);
});

test("prices and initials", () => {
  assert.equal(priceRange([{ pricePaise: 29900 }, { pricePaise: 19900 }]), "₹199 to ₹299");
  assert.equal(priceRange([{ pricePaise: 19900 }]), "₹199");
  assert.equal(priceRange([{ pricePaise: 0 }]), "Free");
  assert.equal(initials("Kabir  Mehta Rao"), "KM");
  assert.equal(initials("🎤 Mic Club"), "🎤M");
});
