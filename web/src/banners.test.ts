import assert from "node:assert/strict";
import { test } from "node:test";
import { categories, type EventCard, type TierCard } from "@orbit/contract";
import { citySays, cityYoungSays, followedNext, followSays, inCity, kindSays } from "./app/(new)/_home/banners.ts";
import { daysUnder21, week } from "./app/(new)/_home/rules.ts";

// Home's banners for someone with no ticket today (docs/design/website/home/home-banner-*.html).
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const now = ist("2026-12-31T19:00"); // a Thursday
const tier = (rupees: number, x: Partial<TierCard> = {}): TierCard => ({ id: "t", name: "Seat", pricePaise: rupees * 100, quantity: 100, left: 60, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, ...x });
const punch = { id: "h1", slug: "punch", name: "Punchline Collective", kind: "other", city: "Hyderabad", verified: true, logo: null };
const ev = (title: string, start: string, x: Partial<EventCard> & { city?: string } = {}): EventCard => {
  const tiers = x.tiers ?? [tier(299)];
  const { city = "Hyderabad", ...rest } = x;
  return {
    id: title, slug: title.toLowerCase().replaceAll(" ", "-"), title, category: "comedy", startsAt: new Date(ist(start)).toISOString(), endsAt: new Date(ist(start) + 2 * 3_600_000).toISOString(),
    timezone: "Asia/Kolkata", publishedAt: new Date(ist("2026-11-01T10:00")).toISOString(), status: "published", visibility: "public", place: { venue: "V", address: "A", area: "B", city, lat: null, lng: null },
    online: false, poster: "p.webp", wide: null, wideEdge: null, tone: null, pricePaise: tiers.length ? Math.min(...tiers.map((t) => t.pricePaise)) : null, tiers, host: punch, distanceKm: null, inRoom: false, minAge: null, ...rest,
  };
};
const days = (...events: EventCard[]) => week(events, events.length, now);

test("a host they follow: who's on soonest with something to book", () => {
  const friday = ev("Stand-up", "2027-01-01T20:00", { wide: "w.webp" });
  const other = ev("Jam", "2026-12-31T21:00", { host: { ...punch, id: "h2" } });
  const full = ev("Full", "2026-12-31T20:00", { tiers: [tier(299, { left: 0 })] });
  const started = ev("On now", "2026-12-31T18:00");
  assert.equal(followedNext([punch], [started, full, other, friday], now), friday);
  assert.equal(followedNext([], [friday], now), null);
  assert.equal(followedNext([punch], [full, other, { ...friday, status: "cancelled" }], now), null);
});

test("a host they follow: as it's drawn, and only what's known", () => {
  const friday = ev("Stand-up", "2027-01-02T20:00", { wide: "w.webp" });
  const two = [friday, ev("Crowd Work", "2027-01-09T20:00", { tiers: [tier(399)] })];
  assert.deepEqual(followSays(friday, two, now), { title: "Punchline Collective is back on Saturday", line: "You follow them. Two dates left, from ₹299.", button: "Pick a night", href: "/h/punch", pic: "w.webp" });
  const title = (start: string) => followSays(ev("x", start), null, now).title;
  assert.deepEqual([title("2026-12-31T21:00"), title("2027-01-01T20:00")], ["Punchline Collective is back tonight", "Punchline Collective is back tomorrow"]);
  // One date, or the rest couldn't be read: the event itself
  for (const dates of [[friday], null]) assert.deepEqual(followSays(friday, dates, now), { title: "Punchline Collective is back on Saturday", line: "You follow them. Stand-up, ₹299.", button: "See it", href: "/event/stand-up", pic: "w.webp" });
  // Sold out and cancelled dates aren't left
  assert.match(followSays(friday, [friday, ev("Gone", "2027-01-09T20:00", { tiers: [tier(1, { left: 0 })] }), { ...two[1]!, status: "cancelled" }], now).line, /Stand-up/);
  // A series' list has only its next date, so how many are left is never said
  const weekly = ev("Weekly", "2027-01-02T20:00", { series: { every: "week" } });
  assert.deepEqual(followSays(weekly, [weekly, ev("One-off", "2027-01-03T20:00", { tiers: [tier(99)] })], now), { title: "Punchline Collective is back on Saturday", line: "You follow them. Every Saturday, ₹299.", button: "Pick a night", href: "/event/weekly", pic: "p.webp" });
  // Two on one night are not two dates, and a morning isn't a night
  const both = followSays(friday, [friday, ev("Late one", "2027-01-02T22:00")], now);
  assert.deepEqual([both.line, both.button], ["You follow them. Two comedy shows left, ₹299.", "Pick one"]);
  assert.equal(followSays(friday, [friday, ev("Morning", "2027-01-03T07:00")], now).button, "Pick a day");
  assert.equal(followSays(friday, [friday, { ...two[1]!, series: { every: "week" } }], now).line, "You follow them. From ₹299.");
  assert.equal(followSays(ev("F", "2027-01-02T20:00", { tiers: [tier(0)] }), null, now).line, "You follow them. F, free.");
});

test("a kind they picked: as it's drawn, the one with most on, before Sunday when there is some", () => {
  const jam = (title: string, start: string, x: Partial<EventCard> = {}) => ev(title, start, { category: "jams", ...x });
  const three = [jam("The Midnight Jam", "2026-12-31T22:00"), jam("B", "2027-01-01T20:00"), ev("Comic", "2027-01-01T21:00"), jam("C", "2027-01-02T20:00")];
  assert.deepEqual(kindSays(["comedy", "jams"], days(...three), now), { title: "Three jams before Sunday", line: "You picked Jams. The Midnight Jam is first, tonight at 10.", button: "See the jams", href: "/explore?when=week&category=jams", pic: "p.webp" });
  assert.equal(kindSays(["comedy"], days(...three), now)!.title, "One comedy show before Sunday");
  assert.deepEqual([kindSays(["comedy"], days(...three), now)!.line, kindSays(["comedy"], days(...three), now)!.href], ["You picked Comedy. Comic, tomorrow at 9 PM.", "/event/comic"]);
  const later = days(jam("Late", "2027-01-04T18:30"), jam("Later", "2027-01-05T20:00"));
  assert.deepEqual([kindSays(["jams"], later, now)!.title, kindSays(["jams"], later, now)!.line], ["Two jams this week", "You picked Jams. Late is first, on Monday at 6:30 PM."]);
  // One that's sold out counts as on, and is never called the first to go to
  const gone = days(jam("Gone", "2026-12-31T21:00", { tiers: [tier(1, { left: 0 })] }), jam("Next", "2027-01-01T20:00"));
  assert.deepEqual([kindSays(["jams"], gone, now)!.title, kindSays(["jams"], gone, now)!.line], ["Two jams before Sunday", "You picked Jams. Next, tomorrow at 8 PM."]);
  // A week read only in part: no number
  const cut = week(three, 400, now);
  assert.equal(kindSays(["jams"], cut, now)!.title, "Jams before Sunday");
  for (const none of [kindSays([], days(...three), now), kindSays(["fests"], days(...three), now), kindSays(["jams"], [], now)]) assert.equal(none, null);
});

test("every kind has its words", () => {
  for (const { slug } of categories) assert.match(kindSays([slug], days(ev("A", "2026-12-31T21:00", { category: slug }), ev("B", "2027-01-01T21:00", { category: slug })), now)!.title, /^Two [a-z ]+ before Sunday$/, slug);
});

test("their city: what's on tonight, else tomorrow, else this week, and never a city with nothing", () => {
  const all = days(ev("A", "2026-12-31T20:00", { tiers: [tier(150), tier(900)] }), ev("B", "2026-12-31T21:00"), ev("P", "2027-01-01T20:00", { city: "Pune" }), ev("M", "2027-01-05T20:00", { city: "Mumbai", tiers: [tier(0)] }), ev("O", "2026-12-31T20:00", { place: null }));
  const says = citySays(all, now);
  assert.deepEqual(says.Hyderabad, { title: "Hyderabad tonight", line: "2 things on, from ₹150", button: "See tonight", href: "/explore?when=today&in=Hyderabad" });
  assert.deepEqual(says.Pune, { title: "Pune tomorrow", line: "1 thing on, ₹299", button: "See tomorrow", href: "/explore?day=2027-01-01&in=Pune" });
  assert.deepEqual(says.Mumbai, { title: "Mumbai this week", line: "1 thing on, free", button: "See the week", href: "/explore?when=week&in=Mumbai" });
  assert.deepEqual(Object.keys(says).sort(), ["Hyderabad", "Mumbai", "Pune"]);
  assert.equal(citySays(week([], 0, now), now).Hyderabad, undefined);
  assert.deepEqual(citySays([], now), {});
  // By day it's today
  const noon = ist("2026-12-31T12:00");
  assert.equal(citySays(week([ev("A", "2026-12-31T20:00")], 1, noon), noon).Hyderabad!.title, "Hyderabad today");
  // The read stopped in tonight: no number
  assert.equal(citySays(week([ev("A", "2026-12-31T20:00")], 90, now), now).Hyderabad!.line, "See what’s on, ₹299");
  // Nothing left to buy: no price. Some free
  assert.equal(citySays(days(ev("A", "2026-12-31T20:00", { tiers: [tier(1, { left: 0 })] })), now).Hyderabad!.line, "1 thing on");
  assert.equal(citySays(days(ev("A", "2026-12-31T20:00", { tiers: [tier(0)] }), ev("B", "2026-12-31T20:00")), now).Hyderabad!.line, "2 things on, some free");
  // Someone under 21 isn't told of a 21+ one, in the count or the price
  const aged = days(ev("A", "2026-12-31T20:00"), ev("Dark", "2026-12-31T21:00", { minAge: 21, tiers: [tier(100)] }));
  assert.deepEqual([citySays(aged, now).Hyderabad!.line, citySays(daysUnder21(aged), now).Hyderabad!.line], ["2 things on, from ₹100", "1 thing on, ₹299"]);
});

test("a city's banner for someone under 21: only where it's another, and none where all of it is 21+", () => {
  const all = days(ev("Late", "2026-12-31T21:00", { minAge: 21 }), ev("Early", "2026-12-31T20:00"), ev("Bar", "2026-12-31T20:00", { minAge: 21, city: "Pune" }), ev("Park", "2026-12-31T20:00", { city: "Goa" }));
  const young = cityYoungSays(citySays(all, now), daysUnder21(all), now);
  assert.deepEqual([young.Hyderabad!.line, young.Pune, "Goa" in young], ["1 thing on, ₹299", null, false]);
});

test("with a city chosen, only what's there or online is theirs", () => {
  const jam = (title: string, city: string, x: Partial<EventCard> = {}) => ev(title, "2026-12-31T21:00", { category: "jams", city, ...x });
  const all = days(jam("A", "Mumbai"), jam("B", "Hyderabad"), jam("C", "Hyderabad", { place: null, online: true }));
  const here = kindSays(["jams"], inCity(all, "Hyderabad"), now, "Hyderabad")!;
  assert.deepEqual([here.title, here.line, here.href], ["Two jams before Sunday", "You picked Jams. B is first, tonight at 9.", "/explore?when=week&category=jams&in=Hyderabad"]);
  assert.equal(kindSays(["jams"], inCity(all, null), now)!.title, "Three jams before Sunday");
  assert.equal(followedNext([punch], inCity(days(jam("A", "Mumbai")), "Hyderabad").flatMap((d) => d.events), now), null);
});
