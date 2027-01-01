import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { EventCard } from "@orbit/contract";
import { test } from "node:test";
import { exploreHref, narrowed, onDay, query, readParams, searching, seo } from "./app/(new)/_explore/params.ts";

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
  // The day and the city are where it looks, not what it narrows to
  assert.equal(narrowed({ day: "2027-01-02", when: "today", in: "Pune" }), false);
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

test("Explore's day: only a real date, and it wins over When", () => {
  assert.deepEqual(readParams({ day: "2027-01-02", when: "today" }), { day: "2027-01-02" });
  for (const day of ["2027-02-30", "2027-1-2", "saturday", ""]) assert.deepEqual(readParams({ day, when: "today" }), { when: "today" });
  assert.equal(query({ when: "today", day: "2027-01-02", in: "Pune" }), "day=2027-01-02&in=Pune");
  assert.equal(exploreHref({ day: "2027-01-02", free: true }, { when: "weekend", day: undefined }), "/explore?when=weekend&free=1");
  assert.equal(seo({ day: "2027-01-02" }).canonical, "/explore");
});

const ist = (s: string) => Date.parse(`${s}+05:30`);
const at = (id: string, from: string, to: string, more: object = {}) => ({ id, startsAt: new Date(ist(from)).toISOString(), endsAt: new Date(ist(to)).toISOString(), series: null, ...more }) as EventCard;
const NOW = ist("2027-01-01T18:00:00"); // a Friday evening
const overnight = at("overnight", "2027-01-01T22:00:00", "2027-01-02T04:00:00");
const saturday = at("saturday", "2027-01-02T20:00:00", "2027-01-02T22:00:00");
const sunday = at("sunday", "2027-01-03T10:00:00", "2027-01-03T12:00:00");
const ids = (r: { events: EventCard[] } | null) => r?.events.map((e) => e.id);
const many = (e: EventCard, n: number) => Array.from({ length: n }, (_, i) => ({ ...e, id: `${e.id}${i}` }));

test("Explore keeps a day's own events from an API that ignores day", () => {
  const all = { events: [overnight, saturday, sunday], total: 3 };
  const sat = onDay(all, { day: "2027-01-02" }, NOW);
  assert.deepEqual([ids(sat), sat?.total], [["saturday"], undefined]); // the old total counted every day
  // Today: still running from yesterday counts; a day gone by has nothing.
  assert.deepEqual(ids(onDay(all, { day: "2027-01-02" }, ist("2027-01-02T01:00:00"))), ["overnight", "saturday"]);
  assert.deepEqual(ids(onDay(all, { day: "2027-01-01" }, ist("2027-01-02T01:00:00"))), []);
  // No day: as it came.
  assert.equal(onDay(all, { q: "jam" }, NOW), all);
});

test("Explore never counts or denies a day's list that may be short", () => {
  const p = { day: "2027-01-02" };
  // An old API's first 50 of 200, ending on Saturday: Saturday's 10 may not be all of them.
  const cut = { events: [...many(overnight, 40), ...many(saturday, 10)], total: 200 };
  assert.equal(onDay(cut, p, NOW)?.events.length, 10); // under the date, with no number
  assert.equal(onDay(cut, { ...p, q: "jam" }, NOW), null); // its heading would count them
  // Cut before Saturday: not "nothing matches".
  assert.equal(onDay({ events: many(overnight, 50), total: 200 }, p, NOW), null);
  // The 50 reach past Saturday, so its list is whole.
  const whole = { events: [...many(saturday, 10), ...many(sunday, 40)], total: 200 };
  assert.equal(onDay(whole, { ...p, q: "jam" }, NOW)?.events.length, 10);
  // Exactly 50 in all: nothing behind them.
  assert.equal(onDay({ events: cut.events, total: 50 }, { ...p, q: "jam" }, NOW)?.events.length, 10);
  assert.deepEqual(ids(onDay({ events: many(overnight, 50), total: 50 }, p, NOW)), []);
  // A new API at the cap.
  assert.equal(onDay({ events: many(saturday, 50), total: 63 }, { ...p, q: "jam" }, NOW)?.events.length, 50);
  // An old API shows a series' next date only, so a Friday date hides Saturday's.
  const daily = at("daily", "2027-01-01T20:00:00", "2027-01-01T21:00:00", { series: { every: "week" } });
  assert.deepEqual(ids(onDay({ events: [daily, saturday], total: 2 }, p, NOW)), ["saturday"]);
  assert.equal(onDay({ events: [daily, saturday], total: 2 }, { ...p, q: "jam" }, NOW), null);
});

test("every venue is listed until the next pick", () => {
  const p = readParams({ venues: "all", in: "Pune" });
  assert.equal(query(p), "in=Pune&venues=all");
  assert.equal(exploreHref(p, { free: true }), "/explore?free=1&in=Pune");
  assert.deepEqual(readParams({ venues: "1" }), {});
});

test("new words look at everything coming up; words changed on a day's results stay on it", () => {
  assert.equal(query(searching({ when: "today", category: "comedy", in: "Pune" })), "category=comedy&in=Pune");
  assert.equal(query(searching({ day: "2027-01-02", free: true })), "free=1");
  assert.equal(query(searching({ q: "jam", day: "2027-01-02", language: "telugu" })), "day=2027-01-02&language=telugu");
});

// find.tsx and actions.ts can't run on Node (JSX, the server), so their text is read: a part one of them forgets is
// dropped by Enter, or suggested across every kind.
test("a search from the field keeps every part of the view it should", () => {
  const read = (f: string) => readFileSync(new URL(`./app/(new)/_explore/${f}`, import.meta.url), "utf8");
  const [field, action] = [read("find.tsx"), read("actions.ts")];
  const asked = field.match(/ask\.run\(w, \{(.*)\}\)/)![1]!;
  for (const k of ["when", "day", "free", "category", "language", "in"]) {
    assert.ok(field.includes(`name="${k}"`), `the form drops ${k}`);
    assert.ok(asked.includes(`${k}: `), `the suggestions don't send ${k}`);
    assert.ok(action.includes(`${k}: str("${k}")`), `the action drops ${k}`);
  }
});

// page.tsx and data.ts can't run on Node either.
test("a day's view and words stay out of the index, and a day's list is only ever that day's", () => {
  const read = (f: string) => readFileSync(new URL(`./app/(new)/${f}`, import.meta.url), "utf8");
  const [page, reads] = [read("explore/page.tsx"), read("_explore/data.ts")];
  assert.match(page, /const thin = !!p\.q \|\| !!p\.day \|\| empty;/);
  assert.match(page, /robots: \{ index: false, follow: !p\.day \}/);
  assert.match(reads, /const on = r && onDay\(r, p, Date\.now\(\)\);/);
  assert.match(reads, /wholeDay\(empty, r\.events \?\? \[\], now\)/);
});
