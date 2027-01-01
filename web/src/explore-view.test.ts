import assert from "node:assert/strict";
import { test } from "node:test";
import type { CategorySlug, EventCard } from "@orbit/contract";
import { daysUnder21, week } from "./app/(new)/_home/rules.ts";
import type { Params } from "./app/(new)/_explore/params.ts";
import { dayHref, drawnTwice, elsewhere, factOf, foundCards, heading, hourOf, hoursOf, kindMenu, pickedDay, stands, weekCards, wides } from "./app/(new)/_explore/view.ts";

// The drawings' own evening (docs/design/website/explore/): Thursday 31 December 2026, 5 PM in India.
const NOW = Date.parse("2026-12-31T17:00:00+05:30");
const at = (day: number, hour: number) => new Date(Date.parse("2026-12-31T00:00:00+05:30") + day * 86_400_000 + hour * 3_600_000).toISOString();
let n = 0;
const ev = (category: string, day: number, hour: number, more: Partial<EventCard> & { hours?: number; rupees?: number; left?: number; of?: number } = {}): EventCard => {
  const { hours = 2, rupees = 200, left = 80, of = 100, ...x } = more;
  const id = `e${++n}`;
  return { id, slug: id, title: id, category, startsAt: at(day, hour), endsAt: at(day, hour + hours), publishedAt: at(-20, 9), status: "published", place: { venue: "The Hub", address: "", area: "Kondapur", city: "Hyderabad", lat: null, lng: null }, online: false, pricePaise: rupees * 100, tiers: [{ id: "t", name: "General", pricePaise: rupees * 100, quantity: of, left, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10 }], minAge: null, languages: [], ...x } as unknown as EventCard;
};
const some = (category: CategorySlug, count: number, day = 0, hour = 19) => Array.from({ length: count }, (_, i) => ev(category, day, hour + i / 10));
const days = (...events: EventCard[]) => week(events.flat(), events.flat().length, NOW);
const TONIGHT = { sports: 9, meetups: 7, comedy: 6, jams: 5, events: 5, workshops: 4, gaming: 2, fests: 1, hackathons: 1, "run-clubs": 1 } as const;
const tonight = () => days(...Object.entries(TONIGHT).flatMap(([k, c]) => some(k as CategorySlug, c)));
const look = (d: ReturnType<typeof days>, p: Params = {}) => weekCards(d, p, NOW);
const run = (s: ReturnType<typeof look>) => s.cards.map((c) => `${c.label}${c.size === "small" ? "" : ` ${c.size}`}`);

test("the page opens on tonight, and on the week once something narrows it", () => {
  assert.equal(pickedDay({}, NOW), "2026-12-31");
  assert.equal(pickedDay({ in: "Pune" }, NOW), "2026-12-31");
  for (const p of [{ category: "comedy" }, { free: true }, { language: "telugu" }, { q: "com" }, { when: "week" }, { when: "weekend" }] as Params[]) assert.equal(pickedDay(p, NOW), null, JSON.stringify(p));
  assert.equal(pickedDay({ when: "today", category: "comedy" }, NOW), "2026-12-31");
  assert.equal(pickedDay({ day: "2027-01-02", q: "com" }, NOW), "2027-01-02");
});

test("a day's link keeps the rest, and tonight is the page's own address", () => {
  assert.equal(dayHref({ day: "2027-01-02" }, "2026-12-31", NOW), "/explore");
  assert.equal(dayHref({ category: "comedy" }, "2026-12-31", NOW), "/explore?when=today&category=comedy");
  assert.equal(dayHref({ category: "comedy", in: "Pune" }, "2027-01-01", NOW), "/explore?day=2027-01-01&category=comedy&in=Pune");
  assert.equal(dayHref({}, null, NOW), "/explore?when=week");
  assert.equal(dayHref({ when: "today", free: true }, null, NOW), "/explore?free=1");
  // Every link opens what it says
  for (const p of [{}, { free: true }, { q: "a", in: "Pune" }] as Params[]) {
    for (const day of ["2026-12-31", "2027-01-03", null]) {
      const q = new URL(dayHref(p, day, NOW), "http://x").searchParams;
      assert.equal(pickedDay({ ...p, when: (q.get("when") ?? undefined) as Params["when"], day: q.get("day") ?? undefined }, NOW), day);
    }
  }
});

test("the heading says what's shown", () => {
  assert.equal(heading({}, NOW), "Explore");
  assert.equal(heading({ day: "2027-01-02" }, NOW), "Explore");
  assert.equal(heading({ category: "comedy" }, NOW), "Comedy");
  assert.equal(heading({ language: "telugu" }, NOW), "In Telugu");
  assert.equal(heading({ free: true }, NOW), "Free this week");
  assert.equal(heading({ free: true, category: "run-clubs", language: "hindi", day: "2027-01-02" }, NOW), "Free run clubs in Hindi on Saturday 2 January");
  assert.equal(heading({ category: "comedy", when: "today" }, NOW), "Comedy tonight");
  assert.equal(heading({ q: "com", free: true }, NOW), "Results for com");
});

test("as many wide cards as fill every row, as each drawing has them", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(wides), [1, 1, 0, 2, 1, 3, 2, 1, 3, 2]);
  for (let k = 1; k <= 10; k++) if (k > 1) assert.equal((k + wides(k)) % 3, 0, `${k}`);
});

test("explore-browse: the kinds tonight, by how many, two of them wide", () => {
  const s = look(tonight());
  assert.equal(s.count, "41 on");
  assert.deepEqual(run(s), ["Sports wide", "Comedy", "Jams", "Meetups wide", "Events", "Workshops", "Gaming", "Fests", "Hackathons", "Run clubs"]);
  // A tablet and a phone: the one with most first, two whole rows on a tablet, and the kinds with one event in pairs
  const inOrder = [...s.cards].sort((a, b) => a.order - b.order);
  assert.deepEqual(inOrder.map((c) => c.label), ["Sports", "Meetups", "Comedy", "Jams", "Events", "Workshops", "Gaming", "Fests", "Hackathons", "Run clubs"]);
  assert.deepEqual(inOrder.filter((c) => c.tablet === "row").map((c) => c.label), ["Sports", "Meetups"]);
  assert.deepEqual(inOrder.filter((c) => c.pair).map((c) => c.label), ["Fests", "Hackathons"]);
  assert.deepEqual(inOrder.filter((c) => c.first).map((c) => c.label), ["Sports"]);
  const [sports] = s.cards;
  assert.deepEqual([sports!.all, sports!.says, sports!.href, sports!.lines.length], ["All 9", "Sports tonight", "/explore?when=today&category=sports", 3]);
  assert.deepEqual([s.cards[6]!.all, s.cards[6]!.lines.length], [null, 2]);
});

test("explore-tomorrow and explore-city: three wide ones, left, right, left", () => {
  const six = look(days(...some("comedy", 7, 1), ...some("sports", 6, 1), ...some("jams", 5, 1), ...some("events", 4, 1), ...some("meetups", 3, 1), ...some("run-clubs", 2, 1)), { day: "2027-01-01" });
  assert.equal(six.count, "27 on");
  assert.deepEqual(run(six), ["Comedy wide", "Events", "Meetups", "Sports wide", "Jams wide", "Run clubs"]);
  assert.equal(six.cards[0]!.says, "Comedy tomorrow");
  assert.equal(six.cards[0]!.href, "/explore?day=2027-01-01&category=comedy");
});

test("someone under 21: the counts, All N and the cards come again without what's 21+", () => {
  const list = [...Object.entries(TONIGHT).flatMap(([k, c]) => some(k as CategorySlug, c))];
  list.find((e) => e.category === "events")!.minAge = 21;
  const s = look(daysUnder21(days(...list)));
  assert.equal(s.count, "40 on");
  assert.equal(s.cards.find((c) => c.label === "Events")!.all, "All 4");
});

test("explore-kind: a kind's days, all in its colour, each in its place in the week", () => {
  const s = look(days(...some("comedy", 6), ...some("comedy", 2, 1), ...some("comedy", 1, 2)), { category: "comedy" });
  assert.equal(s.count, "9 on");
  assert.deepEqual(run(s), ["tonight", "tomorrow", "Sat 2"]);
  assert.deepEqual(s.cards.map((c) => [c.kind, c.word, c.all, c.href, c.pair]), [
    ["comedy", true, "All 6", "/explore?when=today&category=comedy", false],
    ["comedy", true, null, "/explore?day=2027-01-01&category=comedy", false],
    ["comedy", false, null, "/explore?day=2027-01-02&category=comedy", false],
  ]);
  assert.equal(s.cards[2]!.says, "Comedy on Saturday");
});

test("All 6 opens that kind on that day with every one of them, then its other days", () => {
  const s = look(days(...some("comedy", 6), ...some("comedy", 2, 1), ...some("comedy", 1, 2)), { category: "comedy", when: "today" });
  assert.equal(s.count, "6 on tonight, 9 this week");
  assert.deepEqual(run(s), ["tonight row", "tomorrow wide", "Sat 2"]);
  assert.deepEqual([s.cards[0]!.lines.length, s.cards[0]!.all, s.cards[0]!.href, s.cards[0]!.first, s.cards[1]!.first], [6, null, null, true, false]);
  // A later day picked comes first too
  assert.deepEqual(look(days(...some("comedy", 6), ...some("comedy", 1, 2)), { category: "comedy", day: "2027-01-02" }).cards.map((c) => c.label), ["Sat 2", "tonight"]);
});

test("explore-language and explore-quiet-day: too few of two kinds, so cards are days, and each event says its kind", () => {
  const telugu = look(days(ev("comedy", 0, 21), ev("jams", 0, 22), ev("comedy", 1, 20)), { language: "telugu" });
  assert.deepEqual([telugu.count, run(telugu)], ["3 on", ["tonight wide", "tomorrow"]]);
  assert.deepEqual([telugu.cards[0]!.kind, telugu.cards[0]!.lines.map((l) => l.place)], [null, ["Comedy at The Hub, Hyderabad", "Jam at The Hub, Hyderabad"]]);
  assert.equal(telugu.cards[0]!.lines[0]!.fact, "Till 11 PM"); // the language is picked, so never the fact
  const quiet = look(days(ev("meetups", 0, 19), ev("comedy", 0, 21), ev("run-clubs", 1, 6), ev("meetups", 2, 11), ev("workshops", 2, 16)));
  assert.deepEqual([quiet.count, run(quiet)], ["2 on tonight, 5 this week", ["tonight", "tomorrow", "Sat 2"]]);
  const none = look(days(ev("run-clubs", 1, 6), ev("meetups", 2, 11)));
  assert.deepEqual([none.count, run(none)], ["Nothing on tonight, 2 this week", ["tomorrow wide", "Sat 2"]]);
  assert.deepEqual(look(days()), { cards: [], count: null });
});

test("explore-filters: kinds over a week say their day", () => {
  const s = look(days(ev("run-clubs", 0, 23, { rupees: 0, series: { every: "week" } }), ev("run-clubs", 1, 6), ev("run-clubs", 2, 6), ev("meetups", 0, 19), ev("meetups", 2, 11), ev("jams", 3, 18.5), ev("events", 6, 18)), { free: true });
  assert.equal(s.count, "7 on");
  assert.deepEqual(run(s), ["Run clubs wide", "Jams", "Events", "Meetups wide"]);
  assert.deepEqual(s.cards[0]!.lines.map((l) => l.time), ["Tonight 11 PM", "Tomorrow 6 AM", "Sat 6 AM"]);
  assert.deepEqual([s.cards[0]!.lines[0]!.price, s.cards[0]!.lines[0]!.fact], ["Free", "Every Thursday"]);
  assert.equal(s.cards[1]!.lines[0]!.time, "Sun 6:30 PM");
});

test("past what one read holds: 50+, and All with no number", () => {
  const full = week(some("jams", 50), 80, NOW).map((d, i) => (i ? { ...d, count: 0, whole: true } : { ...d, events: [...some("jams", 30), ...some("sports", 20)], count: null }));
  const s = look(full);
  assert.equal(s.count, "50+ on");
  assert.deepEqual(s.cards.map((c) => c.all), ["All", "All"]);
  assert.deepEqual(kindMenu(full[0]!.events, false).slice(0, 2), [{ kind: "jams", n: null }, { kind: "sports", n: null }]);
});

test("typed words: always the kinds, later ones with their date, and no number past the 50", () => {
  const found = foundCards([ev("comedy", 0, 21), ev("comedy", 1, 20), ev("comedy", 16, 20)], true, { q: "com" }, NOW);
  assert.deepEqual([found.count, run(found), found.cards[0]!.lines.map((l) => l.time)], [null, ["Comedy wide"], ["Tonight 9 PM", "Tomorrow 8 PM", "Sat 16 Jan"]]);
  assert.equal(foundCards([ev("comedy", 16, 20)], true, { q: "com" }, NOW).cards[0]!.lines[0]!.time, "Sat 16 Jan, 8 PM");
  const many = foundCards([...some("meetups", 18), ...some("sports", 15), ...some("comedy", 9), ...some("workshops", 8)], false, { q: "a" }, NOW);
  assert.deepEqual([many.count, run(many), many.cards[0]!.all, many.cards[0]!.href], ["50+ on", ["Meetups wide", "Comedy", "Workshops", "Sports wide"], "All", "/explore?q=a&category=meetups"]);
  const whole = foundCards([...some("meetups", 18), ...some("sports", 15)], true, { q: "a" }, NOW);
  assert.deepEqual([whole.count, whole.cards[0]!.all, whole.cards[0]!.says], ["33 on", "All 18", "Meetups for a"]);
  const one = foundCards(some("meetups", 18), true, { q: "a", category: "meetups" }, NOW);
  assert.deepEqual([run(one), one.cards[0]!.lines.length, one.cards[0]!.href], [["Meetups row"], 18, null]);
  assert.deepEqual([one.count, foundCards(some("meetups", 50), false, { q: "a", category: "meetups" }, NOW).count], [null, "50+ on"]);
  assert.deepEqual(foundCards([], true, { q: "polo" }, NOW), { cards: [], count: null });
});

test("nothing to show: the next day with anything, its three kinds with most", () => {
  const e = elsewhere(days(...some("jams", 1, 1), ...some("sports", 3, 1), ...some("comedy", 2, 1), ...some("meetups", 4, 1)), NOW)!;
  assert.deepEqual([e.label, e.word, run(e as never)], ["tomorrow", true, ["Meetups", "Sports", "Comedy"]]);
  assert.equal(e.cards[0]!.href, "/explore?day=2027-01-01&category=meetups");
  assert.equal(elsewhere(days(), NOW), null);
  // In the picked city, its links stay there
  assert.equal(elsewhere(days(...some("jams", 2)), NOW, "Pune")!.cards[0]!.href, "/explore?when=today&category=jams&in=Pune");
});

test("a page with nothing on it is drawn again under 21 for what's under it", () => {
  const [adult, all] = [ev("events", 0, 22, { minAge: 21 }), ev("events", 0, 20)];
  assert.equal(drawnTwice([], [all, adult]), true);
  assert.equal(drawnTwice([adult], []), true);
  assert.equal(drawnTwice([all], [all]), false);
  assert.equal(elsewhere(daysUnder21(days(adult, all)), NOW)!.cards[0]!.lines.length, 1);
});

test("a place names its city, or with a city picked its area", () => {
  const place = (p: Params) => look(days(ev("jams", 0, 22)), { ...p, category: "jams" }).cards[0]!.lines[0]!.place;
  assert.deepEqual([place({}), place({ in: "Hyderabad" })], ["The Hub, Hyderabad", "The Hub, Kondapur"]);
  const online = look(days(ev("jams", 0, 22, { place: null, online: true }))).cards[0]!.lines[0]!.place;
  assert.equal(online, "Jam online");
});

test("the hours' column holds the longest thing in it", () => {
  const of = (...t: string[]) => hoursOf(t.map((time) => ({ time })));
  assert.deepEqual([of("9 PM", "10 PM"), of("9 PM", "10:30 PM"), of("On now"), of("Sat 6 AM", "Tomorrow 8 PM"), of("Tonight 9:30 PM"), of()], ["hour", "half", "half", "day", "day half", "hour"]);
});

test("explore-ten-cards: each kind's one fact", () => {
  const fact = (e: EventCard, language?: "telugu") => factOf(e, e.category as CategorySlug, language);
  assert.equal(fact(ev("comedy", 0, 21, { languages: ["telugu"] })), "In Telugu");
  assert.equal(fact(ev("comedy", 0, 21, { languages: ["telugu", "english"] })), "In Telugu and English");
  assert.equal(fact(ev("comedy", 0, 21, { languages: ["none"] })), "No words");
  assert.equal(fact(ev("comedy", 0, 21, { languages: ["telugu"] }), "telugu"), "Till 11 PM");
  assert.equal(fact(ev("comedy", 0, 21)), "Till 11 PM");
  assert.equal(fact(ev("jams", 0, 22, { hours: 3 })), "Till 1 AM");
  assert.equal(fact(ev("fests", 0, 20, { hours: 52 })), "3 days");
  assert.equal(fact(ev("fests", 0, 20, { hours: 6 })), "Till 2 AM");
  assert.equal(fact(ev("workshops", 0, 18, { hours: 3 })), "3 hours");
  assert.equal(fact(ev("hackathons", 0, 21, { hours: 24 })), "24 hours");
  assert.equal(fact(ev("run-clubs", 0, 23, { series: { every: "week" } })), "Every Thursday");
  assert.equal(fact(ev("run-clubs", 0, 23)), "Till 1 AM");
  assert.equal(fact(ev("events", 0, 10, { hours: 60 })), "Till Sat 2 Jan");
});

test("how an event stands goes under its price, or takes the price's place", () => {
  assert.deepEqual(stands(ev("sports", 0, 20, { left: 3, of: 20 }), NOW), { price: "₹200", note: "3 left", quiet: false });
  assert.deepEqual(stands(ev("sports", 0, 20, { left: 0 }), NOW), { price: "Sold out", note: null, quiet: true });
  assert.deepEqual(stands(ev("sports", 0, 20, { left: 0, waitlist: true }), NOW), { price: "₹200", note: "Waitlist open", quiet: false });
  assert.deepEqual(stands(ev("sports", 0, 16), NOW), { price: "₹200", note: "On now", quiet: false });
  const sale = (x: object) => { const e = ev("sports", 0, 20); return { ...e, tiers: [{ ...e.tiers[0]!, ...x }] }; };
  assert.deepEqual(stands(sale({ salesStartAt: at(2, 10) }), NOW), { price: "₹200", note: "Opens Sat 2 Jan", quiet: false });
  assert.deepEqual(stands(sale({ salesEndAt: at(0, 12) }), NOW), { price: "Booking closed", note: null, quiet: true });
  assert.deepEqual(stands(ev("sports", 0, 20), NOW), { price: "₹200", note: null, quiet: false });
});

test("an event already on: its hour on today's page, unless that was another day's; never said twice", () => {
  assert.equal(hourOf(ev("sports", 0, 16), NOW, true), "4 PM");
  assert.equal(hourOf(ev("fests", -1, 16, { hours: 48 }), NOW, true), "On now");
  const s = look(days(ev("fests", -1, 16, { hours: 48 }), ev("fests", 1, 16)), { category: "fests" });
  assert.deepEqual([s.cards[0]!.lines[0]!.time, s.cards[0]!.lines[0]!.notes], ["On now", []]);
  assert.deepEqual(look(days(ev("sports", 0, 20, { left: 3, of: 20, minAge: 21 }))).cards[0]!.lines[0]!.notes, ["3 left", "21+"]);
});
