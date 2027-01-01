import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { EventCard, NextDate, PublicEvent, TierCard } from "@orbit/contract";
import { agendaWords, dayOf, deadEnd, factsOf, letters, moreDates, nextDate, ruler, tick, ticketOf, waitFor, whenLine } from "./app/(new)/_event/rules.ts";

import { priceParts } from "./app/(new)/_event/price.ts";
import { runtime } from "./app/format.ts";

// The Event page's rules (docs/design/website/event/).

const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();

const tier = (x: Partial<TierCard> = {}): TierCard => ({ id: "t", name: "General", pricePaise: 29900, quantity: 100, left: 60, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 10, ...x });
const court = { venue: "The Courtyard", address: "Road No. 36", area: "Jubilee Hills", city: "Hyderabad", lat: null, lng: null };
type More = Partial<PublicEvent> & { dates?: EventCard[] };
const ev = (start: string, end: string, x: More = {}): PublicEvent => {
  const tiers = x.tiers ?? [tier()];
  return {
    id: "e", slug: "e", title: "Friday Night Stand-up", category: "comedy", startsAt: iso(start), endsAt: iso(end), timezone: "Asia/Kolkata",
    publishedAt: iso("2026-11-01T10:00"), status: "published", visibility: "public", place: court, online: false, poster: null, wide: null, wideEdge: null, tone: null,
    pricePaise: tiers.length ? Math.min(...tiers.map((t) => t.pricePaise)) : null, tiers, host: { id: "h", slug: "h", name: "H", kind: "other", city: null, verified: false, logo: null },
    distanceKm: null, inRoom: false, feePlan: "3+2", feeIncluded: false, about: null, agenda: [], faq: [], terms: [], vibes: [], interested: 0, people: [], festItems: [], acts: [],
    details: {}, minAge: null, teams: null, ...x,
  };
};
const night = (x: More = {}) => ev("2027-01-01T20:00", "2027-01-01T22:00", x);
const card = (slug: string, start: string, x: Partial<EventCard> = {}): EventCard => ({ ...ev(start, start.replace(/T\d\d/, "T23"), { place: court }), id: slug, slug, title: slug, ...x });
const date = (slug: string, start: string, x: Partial<NextDate> = {}): NextDate => ({ id: slug, slug, title: slug, startsAt: iso(start), endsAt: iso(start), timezone: "Asia/Kolkata", minAge: null, every: "week", ...x });

const early = tier({ id: "a", name: "Early bird" });
const front = tier({ id: "b", name: "Front row", note: "First two rows", pricePaise: 49900 });
const two = [early, front];
const noon = ist("2027-01-01T12:00");

test("one event at six moments", () => {
  const e = night({ tiers: two });
  const day = (now: string) => dayOf(e, ist(now));
  assert.deepEqual(day("2026-12-18T12:00"), { moment: "ahead", word: "Fri 1 Jan", res: false, time: "8 PM", note: "to 10 PM" });
  assert.deepEqual(day("2026-12-31T19:00"), { moment: "ahead", word: "tomorrow", res: true, time: "8 PM", note: "to 10 PM" });
  assert.deepEqual(day("2027-01-01T19:00"), { moment: "ahead", word: "tonight", res: true, time: "8 PM", note: "to 10 PM, starts in 1 hour" });
  assert.deepEqual(day("2027-01-01T20:30"), { moment: "onNow", word: "On now", res: false, time: "till 10 PM", note: "Since 8 PM" });
  assert.deepEqual(day("2027-01-02T09:00"), { moment: "ended", word: "Ended", res: false, time: "Fri 1 Jan", note: "8 PM to 10 PM" });
  assert.deepEqual(dayOf({ ...e, status: "cancelled" }, ist("2026-12-31T19:00")), { moment: "cancelled", word: "Cancelled", res: false, time: "It was tomorrow", note: "At 8 PM" });
});

test("the words for the day and the clock", () => {
  assert.equal(dayOf(ev("2027-01-01T16:59", "2027-01-01T18:00"), noon).word, "today");
  assert.equal(dayOf(ev("2027-01-01T17:00", "2027-01-01T18:00"), noon).word, "tonight");
  assert.equal(dayOf(night(), ist("2027-01-01T19:20")).note, "to 10 PM, starts in 40 minutes");
  assert.equal(dayOf(night(), ist("2027-01-01T19:20") + 1).note, "to 10 PM, starts in 40 minutes");
  assert.equal(dayOf(night(), ist("2027-01-01T19:59")).note, "to 10 PM, starts in 1 minute");
  assert.equal(dayOf(night(), ist("2027-01-01T18:59")).note, "to 10 PM");
  const to = (end: string) => dayOf(ev("2027-01-02T20:00", end), noon).note;
  assert.equal(to("2027-01-03T00:00"), "to midnight");
  assert.equal(to("2027-01-03T01:00"), "to 1 AM");
  assert.equal(to("2027-01-03T06:00"), "to 6 AM on Sunday");
  assert.equal(to("2027-01-03T21:00"), "to 9 PM on Sunday");
  assert.equal(to("2027-01-04T00:00"), "to midnight on Sunday");
  assert.equal(to("2027-01-25T21:00"), "to Mon 25 Jan");
});

test("on now, ended and cancelled past the first night", () => {
  const till = (start: string, end: string, now: string) => {
    const d = dayOf(ev(start, end), ist(now));
    return [d.time, d.note];
  };
  assert.deepEqual(till("2027-01-01T15:00", "2027-01-02T00:00", "2027-01-01T18:00"), ["till midnight", "Since 3 PM"]);
  assert.deepEqual(till("2027-01-01T20:00", "2027-01-02T02:00", "2027-01-02T01:00"), ["till 2 AM", "Since 8 PM"]);
  assert.deepEqual(till("2027-01-02T09:00", "2027-01-03T21:00", "2027-01-02T12:00"), ["till 9 PM on Sunday", "Since 9 AM"]);
  assert.deepEqual(till("2027-01-23T10:00", "2027-01-25T22:00", "2027-01-23T12:00"), ["till Mon 25 Jan", "Since 10 AM"]);
  assert.deepEqual(till("2027-01-23T10:00", "2027-01-25T22:00", "2027-01-24T12:00"), ["till 10 PM on Monday", "Since Sat 23 Jan"]);
  assert.deepEqual(till("2027-01-23T10:00", "2027-01-25T22:00", "2027-01-26T12:00"), ["Sat 23 to Mon 25 Jan", ""]);
  assert.deepEqual(till("2027-01-01T20:00", "2027-01-02T00:00", "2027-01-03T12:00"), ["Fri 1 Jan", "8 PM to midnight"]);
  const was = (now: string, start = "2027-01-02T20:00") => dayOf(ev(start, "2027-01-02T22:00", { status: "cancelled" }), ist(now)).time;
  assert.equal(was("2027-01-02T09:00"), "It was tonight");
  assert.equal(was("2027-01-02T09:00", "2027-01-02T11:00"), "It was today");
  assert.equal(was("2027-01-09T09:00"), "It was Sat 2 Jan");
});

const fee = "Booking fee shown before you pay";

test("the ticket in each state", () => {
  const ticket = (x: More, now = noon) => {
    const { big, words, note, lead, act, picked } = ticketOf(night(x), now)!;
    return [big, words, note, lead, act.kind === "book" ? act.label : act.kind, picked];
  };
  const cases: [More, unknown[]][] = [
    [{ tiers: two }, ["₹299", false, fee, null, "Book", "a"]],
    [{ tiers: [tier({ pricePaise: 0 })] }, ["Free", false, "Just register", null, "Register", "t"]],
    [{ feeIncluded: true }, ["₹299", false, "Booking fee included", null, "Book", "t"]],
    [{ tiers: [tier({ left: 30 })] }, ["₹299", false, fee, "Filling fast", "Book", "t"]],
    [{ tiers: [tier({ quantity: 12, left: 4 })] }, ["₹299", false, fee, "4 left", "Book", "t"]],
    [{ tiers: [tier({ quantity: 1000, left: 50 })] }, ["₹299", false, fee, "Filling fast", "Book", "t"]],
    [{ publishedAt: iso("2026-12-31T10:00") }, ["₹299", false, fee, "Just announced", "Book", "t"]],
    [{ tiers: [tier({ team: { min: 2, max: 4 }, pricePaise: 20000 })] }, ["₹200 a person", false, fee, null, "Book", "t"]],
    [{ tiers: [tier({ left: 0, pricePaise: 49900 })], waitlist: true }, ["Sold out", true, "₹499 a ticket. Join, and we’ll tell you when a seat frees.", null, "waitlist", null]],
    [{ tiers: [tier({ left: 0, pricePaise: 0 })], waitlist: true }, ["Sold out", true, "Join, and we’ll tell you when a seat frees.", null, "waitlist", null]],
    [{ tiers: [tier({ left: 0 }), tier({ id: "u", left: 0 })] }, ["Sold out", true, "", null, "none", null]],
    [{ tiers: [tier({ salesEndAt: iso("2027-01-01T09:00") })] }, ["Booking closed", true, "It closed today at 9 AM.", null, "none", null]],
    [{ tiers: [tier({ pricePaise: 0, salesEndAt: iso("2026-12-31T18:00") })] }, ["Registration closed", true, "It closed yesterday at 6 PM.", null, "none", null]],
    [{ tiers: [tier({ salesEndAt: iso("2026-12-26T18:00") })] }, ["Booking closed", true, "It closed on Sat 26 Dec at 6 PM.", null, "none", null]],
    [{ tiers: [tier({ pricePaise: 59900, salesStartAt: iso("2027-01-01T18:00") })] }, ["Opens Fri 1 Jan, 6 PM", true, "₹599 a ticket. Save it, and we’ll tell you when booking opens.", null, "opens", null]],
    [{ tiers: two.map((t) => ({ ...t, salesStartAt: iso("2027-01-01T18:30") })) }, ["Opens Fri 1 Jan, 6:30 PM", true, "From ₹299 a ticket. Save it, and we’ll tell you when booking opens.", null, "opens", null]],
    [{ tiers: [tier({ pricePaise: 0, salesStartAt: iso("2027-01-01T18:00") })] }, ["Opens Fri 1 Jan, 6 PM", true, "Save it, and we’ll tell you when registration opens.", null, "opens", null]],
  ];
  for (const [x, want] of cases) assert.deepEqual(ticket(x), want, JSON.stringify(x));
});

test("once it's on, the types still on sale decide", () => {
  const on = ist("2027-01-01T21:00");
  assert.deepEqual(ticketOf(night(), on)!.act, { kind: "book", label: "Book" });
  assert.equal(ticketOf(night({ tiers: [tier({ left: 3 })] }), on)!.lead, null);
  for (const t of [tier({ left: 0 }), tier({ salesEndAt: iso("2027-01-01T20:00") })]) {
    const e = night({ tiers: [t], waitlist: true });
    assert.equal(ticketOf(e, on)!.act.kind, "none");
    assert.ok(deadEnd(e, on));
  }
  assert.equal(ticketOf(night(), ist("2027-01-01T22:00")), null);
  assert.equal(ticketOf(night({ status: "cancelled" }), noon), null);
});

test("types: one says something or nothing, off ones say why, past four sit behind more", () => {
  for (const t of [tier(), tier({ note: "Clay included" }), tier({ name: "Seat, clay included" })]) assert.deepEqual(ticketOf(night({ tiers: [t] }), noon)!.picks, []);
  const off = ticketOf(night({ tiers: [tier({ id: "a", left: 0 }), front, tier({ id: "c", salesStartAt: iso("2027-01-01T18:00") }), tier({ id: "d", salesEndAt: iso("2027-01-01T10:00") })] }), noon)!;
  assert.deepEqual(off.picks.map((p) => [p.note, p.off]), [["Sold out", true], ["First two rows", false], ["Opens Fri 1 Jan, 6 PM", true], ["Closed", true]]);
  assert.equal(off.picked, "b");
  assert.equal(off.big, "₹499");
  assert.equal(off.more, 0);
  const sold = ticketOf(night({ tiers: two.map((t) => ({ ...t, left: 0 })) }), noon)!;
  assert.deepEqual(sold.picks, [
    { id: "a", name: "Early bird", note: null, price: "₹299", off: true },
    { id: "b", name: "Front row", note: "First two rows", price: "₹499", off: true },
  ]);
  // The host's order, dearest first here, and the first on sale is picked though it sits behind "5 more tickets"
  const seven = Array.from({ length: 7 }, (_, i) => tier({ id: `${i}`, pricePaise: (7 - i) * 10000, left: i < 3 ? 0 : 60 }));
  const many = ticketOf(night({ tiers: seven }), noon)!;
  assert.deepEqual(many.picks.map((p) => p.id), ["0", "1", "2", "3", "4", "5", "6"]);
  assert.equal(many.more, 5);
  assert.equal(many.picked, "3");
});

const shown = (e: PublicEvent, now = noon) => {
  const f = factsOf(e, now);
  const line = (x: (typeof f.ticket)[number]) => [x.value, x.label, x.moves ? "moves" : "stays", ...(x.age ? ["age"] : [])].join("|");
  return { ticket: f.ticket.map(line), about: f.about.map(line) };
};

test("facts: over 18, over 21, workshop, and the language and seating", () => {
  assert.deepEqual(shown(night({ minAge: 18, languages: ["telugu", "english"], details: { seating: "First come, first seated" } })), {
    ticket: ["18+ only|Bring a photo ID|stays|age", "Telugu and English|Language|moves"],
    about: ["First come, first seated|Seating|moves"],
  });
  assert.deepEqual(shown(night({ minAge: 21, languages: ["english"], tiers: [tier({ perPersonLimit: 1 })] })), {
    ticket: ["One ticket a person||stays", "21+ only|Bring a photo ID|stays|age"],
    about: ["English|Language|moves"],
  });
  assert.deepEqual(shown(night({ category: "workshops", tiers: [tier({ name: "Seat, clay included" })] })), { ticket: ["Seat, clay included||stays"], about: [] });
  // One ticket each is not said on an 18+ event
  assert.deepEqual(shown(night({ minAge: 18, tiers: [tier({ perPersonLimit: 1 })] })).ticket, ["18+ only|Bring a photo ID|stays|age"]);
  // The age is never pushed off the ticket
  assert.deepEqual(shown(night({ minAge: 21, tiers: [tier({ note: "One drink", perPersonLimit: 1 })] })), {
    ticket: ["General|One drink|stays", "21+ only|Bring a photo ID|stays|age"],
    about: ["One ticket a person||stays"],
  });
  assert.deepEqual(shown(night({ minAge: 21, languages: ["english"], tiers: two })), { ticket: ["21+ only|Bring a photo ID|stays|age"], about: ["English|Language|moves"] });
});

test("facts: a weekly free event, and once it's over", () => {
  const walk = (x: More = {}) => ev("2027-01-02T06:00", "2027-01-02T08:00", { category: "run-clubs", series: { every: "week" }, tiers: [tier({ pricePaise: 0 })], ...x });
  assert.deepEqual(shown(walk({ dates: [card("w2", "2027-01-09T06:00"), card("w3", "2027-01-16T06:00")] })), { ticket: ["Every Saturday|Same place, same time|moves"], about: [] });
  // Only what its dates to come prove
  assert.equal(shown(walk({ dates: [card("w2", "2027-01-09T07:00")] })).ticket[0], "Every Saturday|Same place|moves");
  assert.equal(shown(walk({ dates: [card("w2", "2027-01-09T06:00", { place: null })] })).ticket[0], "Every Saturday|Same time|moves");
  assert.equal(shown(walk({ dates: [card("w2", "2027-01-09T07:00", { place: null })] })).ticket[0], "Every Saturday||moves");
  assert.equal(shown(walk()).ticket[0], "Every Saturday||moves");
  const over = walk({ status: "cancelled", languages: ["english"], minAge: 21, tiers: [tier({ name: "Seat, tea included", perPersonLimit: 1 })] });
  assert.deepEqual(shown(over), { ticket: [], about: ["21+ only||stays|age", "English|Language|moves"] });
});

test("facts: hackathon, jam and fest", () => {
  const hack = ev("2027-01-16T09:00", "2027-01-17T21:00", { category: "hackathons", teams: 76, tiers: [tier({ name: "Team seat", team: { min: 2, max: 4 }, pricePaise: 20000 })] });
  assert.deepEqual(shown(hack), { ticket: ["Team seat|2 to 4 people|stays", "36 hours|Start to finish|moves"], about: ["76 teams|In so far|moves"] });
  assert.equal(shown(hack, ist("2027-01-20T10:00")).about.at(-1), "76 teams|Took part|moves");
  const jam = night({ category: "jams", details: { bring: "Your own instrument", style: "Old Hindi songs", onSite: "A cajon" } });
  assert.deepEqual(shown(jam), { ticket: [], about: ["Bring your own instrument||moves", "Old Hindi songs|What we play|moves", "A cajon|There already|moves"] });
  assert.deepEqual(shown({ ...jam, details: {}, languages: ["none"] }), { ticket: [], about: [] }); // music needs no language
  const fest = night({ category: "fests", languages: ["telugu", "hindi", "english"], details: { festType: "College cultural fest" } });
  assert.deepEqual(shown(fest), { ticket: ["Telugu, Hindi and English|Language|moves"], about: ["College cultural fest|Kind of fest|moves"] });
  assert.deepEqual(shown({ ...fest, tiers: two }).about, ["College cultural fest|Kind of fest|moves", "Telugu, Hindi and English|Language|moves"]);
});

const host = [card("later", "2027-01-09T20:00"), card("soon", "2027-01-05T18:00", { place: { ...court, venue: "The Attic", area: "Banjara Hills" }, minAge: 21 }), card("off", "2027-01-03T20:00", { status: "cancelled" }), card("e", "2027-01-01T20:00"), card("third", "2027-01-15T20:00", { place: { ...court, venue: "The Hub at Kondapur", area: "Kondapur" } }), card("fourth", "2027-01-22T20:00", { place: null, online: true })];

test("a dead end names the next date, and the rows below leave it out", () => {
  const sold = night({ tiers: [tier({ left: 0 })] });
  assert.deepEqual(nextDate(sold, host, noon), { lead: "Their next date is", day: "Tue 5 Jan", slug: "soon", at: ist("2027-01-05T18:00"), minAge: 21 });
  const dead = moreDates(sold, host, noon);
  assert.equal(dead.title, "More dates");
  assert.deepEqual(dead.rows.map((r) => r.slug), ["later", "third", "fourth"]);
  assert.deepEqual(dead.rows.map((r) => r.line), ["8 PM, The Courtyard, Jubilee Hills", "8 PM, The Hub at Kondapur", "8 PM, Online"]);
  const open = moreDates(night(), host, noon);
  assert.deepEqual(open.rows.map((r) => r.slug), ["soon", "later", "third"]);
  assert.deepEqual(open.rows[0], { slug: "soon", title: "soon", day: "Tue 5 Jan", line: "6 PM, The Attic, Banjara Hills", price: "₹299", minAge: 21 });
  assert.equal(nextDate(night(), [], noon), null);
  assert.equal(nextDate(sold, [card("n", "2027-01-01T21:00")], noon)!.day, "tonight");
  assert.equal(nextDate(sold, [card("n", "2027-01-02T21:00")], noon)!.day, "tomorrow");
  // The price is the one its own page opens on: the first type on sale, in the host's order
  assert.equal(moreDates(night(), [card("n", "2027-01-05T20:00", { tiers: [early, tier({ id: "f", pricePaise: 0 })] })], noon).rows[0]!.price, "₹299");
  assert.equal(moreDates(night(), [card("n", "2027-01-05T20:00", { tiers: [tier({ left: 0, pricePaise: 10000 }), front] })], noon).rows[0]!.price, "₹499");
});

test("a series' own dates come first", () => {
  const dates = [card("w2", "2027-01-08T20:00"), card("w3", "2027-01-15T20:00", { place: { ...court, venue: "The Attic" }, tiers: [front] })];
  const e = night({ series: { every: "week" }, dates });
  assert.deepEqual(moreDates(e, host, noon).rows, [
    { slug: "w2", title: "w2", day: "Fri 8 Jan", line: "8 PM, The Courtyard, Jubilee Hills", price: "₹299", minAge: null },
    { slug: "w3", title: "w3", day: "Fri 15 Jan", line: "8 PM, The Attic, Jubilee Hills", price: "₹499", minAge: null }, // its own place and price
  ]);
  const sold = { ...e, tiers: [tier({ left: 0 })] };
  assert.deepEqual(nextDate(sold, host, noon), { lead: "The next one is", day: "Fri 8 Jan", slug: "w2", at: ist("2027-01-08T20:00"), minAge: null });
  assert.deepEqual(moreDates(sold, host, noon).rows.map((r) => r.slug), ["w3"]);
  const ended = night({ series: { every: "week" }, next: date("w2", "2027-01-08T20:00") });
  assert.equal(nextDate(ended, host, ist("2027-01-02T10:00"))!.lead, "The next one is");
  // One the host picked by hand isn't another of these
  assert.equal(nextDate({ ...ended, series: null }, host, ist("2027-01-02T10:00"))!.lead, "Their next date is");
});

test("the rows' heading", () => {
  const title = (e: PublicEvent, now = noon) => moreDates(e, host, now).title;
  assert.equal(title(night()), "Can’t make tonight?");
  assert.equal(title(ev("2027-01-01T15:00", "2027-01-01T16:00")), "Can’t make today?");
  assert.equal(title(ev("2027-01-02T20:00", "2027-01-02T22:00")), "Can’t make tomorrow?");
  assert.equal(title(ev("2027-01-16T20:00", "2027-01-16T22:00")), "Can’t make it?");
  assert.equal(title(ev("2027-01-16T20:00", "2027-01-16T22:00", { tiers: [tier({ salesStartAt: iso("2027-01-04T10:00") })] })), "Can’t make it?");
  assert.equal(title(night({ tiers: [tier({ left: 0 })], waitlist: true })), "Their next dates");
  assert.equal(title(night(), ist("2027-01-01T21:00")), "Their next dates");
  assert.equal(title(night({ tiers: [tier({ salesEndAt: iso("2027-01-01T09:00") })] })), "More dates");
  assert.equal(title(night({ status: "cancelled" })), "More dates");
  assert.equal(title(night(), ist("2027-01-02T10:00")), "More dates");
});

test("tick: each next change, in order", () => {
  const e = night({ tiers: [tier({ salesStartAt: iso("2027-01-01T10:00"), salesEndAt: iso("2027-01-01T21:00") })] });
  const seen: number[] = [];
  for (let now: number | null = ist("2026-12-31T20:00"); now !== null; now = tick(e, now)) seen.push(now);
  const minutes = Array.from({ length: 59 }, (_, i) => ist("2027-01-01T19:01") + i * 60_000);
  assert.deepEqual(seen.slice(1), [ist("2027-01-01T00:00"), ist("2027-01-01T10:00"), ist("2027-01-01T19:00"), ...minutes, ist("2027-01-01T20:00"), ist("2027-01-01T21:00"), ist("2027-01-01T22:00")]);
  assert.equal(tick(e, ist("2027-01-01T19:20") + 500), ist("2027-01-01T19:21"));
  const off = night({ status: "cancelled" });
  assert.equal(tick(off, ist("2026-12-31T12:00")), ist("2027-01-01T00:00"));
  assert.equal(tick(off, noon), ist("2027-01-02T00:00"));
  assert.equal(tick(off, ist("2027-01-02T00:00")), null);
});

/** Each sort call's source, to its closing bracket. */
const sorts = (src: string) =>
  [...src.matchAll(/\.(?:sort|toSorted)\(/g)].map((m) => {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    for (; i < src.length; i++) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")" && !--depth) break;
    }
    return src.slice(m.index, i + 1);
  });

test("nothing on the Event page sorts by price", () => {
  const root = fileURLToPath(new URL("./app/(new)/_event", import.meta.url));
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.includes("rules.ts"));
  for (const f of files) for (const call of sorts(readFileSync(join(root, f), "utf8"))) assert.doesNotMatch(call, /price|paise/i, `${f}: ${call}`);
  assert.deepEqual(sorts("x.sort((a, b) => a.paise - b.paise).map(y)"), [".sort((a, b) => a.paise - b.paise)"]);
});

test("the host's hours on a ruler, or not when they can't be read there", () => {
  const at = (...items: string[]) => items.map((x, i) => ({ at: iso(x), item: String(i) }));
  const five = (x: More) => ruler(ev("2027-01-01T20:00", "2027-01-02T01:00", x));
  const r = five({ agenda: at("2027-01-01T20:00", "2027-01-01T21:15", "2027-01-01T23:30", "2027-01-02T00:15") })!;
  assert.equal(r.ticks.length, 21); // five hours of quarters
  assert.deepEqual(r.ticks.slice(0, 5), ["tall", "small", "small", "small", "tall"]);
  assert.deepEqual(r.marks.map((m) => [m.at, m.from, m.to, m.end]), [[0, 0, 0.25, false], [0.25, 0.25, 0.7, false], [0.7, 0.7, 0.85, false], [0.85, 0.85, 1, false]]);
  // One at the very end has its words on its left, in half of what the one before it had
  const late = five({ agenda: at("2027-01-01T20:00", "2027-01-02T01:00") })!;
  assert.deepEqual(late.marks.map((m) => [m.from, m.to, m.end]), [[0, 0.5, false], [0.5, 1, true]]);
  // The last one's words need room before its mark, not past it
  assert.equal(five({ agenda: at("2027-01-01T20:00", "2027-01-01T23:45", "2027-01-02T00:30") }), null);
  // A quarter of an hour apart is one line down a phone, under another
  assert.equal(ruler(ev("2027-01-01T19:00", "2027-01-01T21:00", { agenda: at("2027-01-01T19:00", "2027-01-01T19:15", "2027-01-01T20:00") })), null);
  assert.ok(ruler(ev("2027-01-01T19:00", "2027-01-01T21:00", { agenda: at("2027-01-01T19:00", "2027-01-01T19:30", "2027-01-01T20:00") })));
  // Doors before the start: the ruler begins with them
  assert.equal(five({ agenda: at("2027-01-01T19:00", "2027-01-01T20:00") })!.ticks.length, 25);
  // Too close for their words, twice the same moment, nothing, and a fest's days
  assert.equal(five({ agenda: at("2027-01-01T20:00", "2027-01-01T20:10") }), null);
  assert.equal(five({ agenda: at("2027-01-01T20:00", "2027-01-01T20:00") }), null);
  assert.equal(five({}), null);
  assert.equal(ruler(ev("2027-01-01T10:00", "2027-01-04T22:00", { agenda: at("2027-01-01T10:00") })), null);
  // A day and a half goes by the hour, six to a tall one
  const long = ruler(ev("2027-01-16T09:00", "2027-01-17T21:00", { agenda: at("2027-01-16T12:00") }))!;
  assert.deepEqual([long.ticks.length, long.ticks.indexOf("tall", 1)], [37, 6]);
});

test("how many to wait for, a name's letters and the bar's line", () => {
  assert.deepEqual(waitFor(night({ tiers: [tier({ perPersonLimit: 4 }), tier({ perPersonLimit: 9, salesEndAt: iso("2027-01-01T09:00") })] }), noon), { least: 1, most: 4 });
  assert.deepEqual(waitFor(night({ tiers: [tier({ team: { min: 2, max: 4 }, perPersonLimit: 4 })] }), noon), { least: 2, most: 4 });
  assert.deepEqual(waitFor(night({ tiers: [] }), noon), { least: 1, most: 1 });
  assert.deepEqual(["The Monsoon Cartel", "Kavya Rao", "The", "Theatre Lab"].map(letters), ["MC", "KR", letters("The"), "TL"]);
  assert.equal(whenLine(dayOf(night(), ist("2026-12-31T19:00"))), "Tomorrow, 8 PM");
  assert.equal(whenLine(dayOf(night(), ist("2027-01-01T21:00"))), "On now, till 10 PM");
});

test("a type whose sales have ended counts for nothing: what's left decides, and its price names nothing", () => {
  const shut = tier({ id: "a", name: "Early bird", salesEndAt: iso("2026-12-26T18:00"), left: 3 });
  const gone = tier({ id: "b", name: "Regular", pricePaise: 49900, left: 0 });
  const wait = ticketOf(night({ tiers: [shut, gone], waitlist: true }), noon)!;
  assert.deepEqual([wait.big, wait.note], ["Sold out", "₹499 a ticket. Join, and we’ll tell you when a seat frees."]);
  assert.equal(ticketOf(night({ tiers: [shut, gone] }), ist("2027-01-01T20:30"))!.big, "Sold out"); // on now, never "Booking closed"
  assert.equal(ticketOf(night({ tiers: [shut] }), noon)!.big, "Booking closed");
  const later = tier({ id: "c", pricePaise: 49900, salesStartAt: iso("2027-01-01T18:00") });
  assert.equal(ticketOf(night({ tiers: [tier({ id: "a", left: 0 }), later] }), noon)!.note, "₹499 a ticket. Save it, and we’ll tell you when booking opens.");
  // Nobody is told once it has started, so that isn't promised
  const late = tier({ pricePaise: 49900, salesStartAt: iso("2027-01-01T21:00") });
  for (const now of [noon, ist("2027-01-01T20:30")]) assert.equal(ticketOf(night({ tiers: [late] }), now)!.note, "₹499 a ticket.");
});

test("one ticket a person is said only where it's true", () => {
  const one = (x: Partial<TierCard>) => tier({ perPersonLimit: 1, ...x });
  const says = (e: PublicEvent) => Object.values(factsOf(e, noon)).flat().some((f) => f.value === "One ticket a person");
  assert.equal(says(night({ tiers: [one({})] })), true);
  assert.equal(says(night({ tiers: [one({ id: "a" }), one({ id: "b" })] })), false); // one of each
  assert.equal(says(night({ tiers: [one({ id: "a" }), one({ id: "b" })], minAge: 21 })), true); // one for the whole event
});

test("ends seen from the small hours, and a hackathon's odd lengths", () => {
  const long = ev("2027-01-01T18:00", "2027-01-03T02:00");
  assert.equal(dayOf(long, ist("2027-01-02T01:00")).time, "till 2 AM on Sunday");
  assert.equal(dayOf(long, ist("2027-01-02T23:00")).time, "till 2 AM");
  assert.equal(dayOf(ev("2027-01-02T01:00", "2027-01-03T02:00"), noon).note, "to 2 AM on Sunday");
  assert.equal(dayOf(ev("2027-01-02T01:00", "2027-01-02T10:00"), noon).note, "to 10 AM");
  const hack = (end: string) => factsOf(ev("2027-01-16T09:00", end, { category: "hackathons" }), noon).ticket[0]!.value;
  assert.equal(hack("2027-01-16T13:30"), runtime(iso("2027-01-16T09:00"), iso("2027-01-16T13:30")));
  assert.equal(hack("2027-01-16T13:00"), "4 hours");
});

test("hours past a day say which day", () => {
  const at = (...xs: string[]) => xs.map((x) => ({ at: iso(x), item: x }));
  const two = ev("2027-01-16T09:00", "2027-01-17T21:00", { agenda: at("2027-01-16T09:00", "2027-01-17T09:00") });
  assert.deepEqual(two.agenda.map((a) => agendaWords(two)(a.at)), ["Sat 9 AM", "Sun 9 AM"]);
  const day = ev("2027-01-16T09:00", "2027-01-17T09:00", { agenda: at("2027-01-16T09:00", "2027-01-17T09:00") }); // round to the same hour
  assert.deepEqual(day.agenda.map((a) => agendaWords(day)(a.at)), ["Sat 9 AM", "Sun 9 AM"]);
  const night = ev("2027-01-16T20:00", "2027-01-17T01:00", { agenda: at("2027-01-17T00:15") });
  assert.equal(agendaWords(night)(night.agenda[0]!.at), "12:15 AM");
});

test("a row says when there's nothing left, and a team's price is a person's", () => {
  const price = (x: Partial<TierCard>) => moreDates(night(), [card("n", "2027-01-05T20:00", { tiers: [tier(x)] })], noon).rows[0]!.price;
  assert.equal(price({ left: 0 }), "Sold out");
  assert.equal(price({ team: { min: 2, max: 4 }, pricePaise: 20000 }), "₹200 a person");
  assert.deepEqual(["₹200 a person", "₹1,499", "Free"].map(priceParts), [["₹200", "a person"], ["₹1,499"], ["Free"]]);
});

test("tick: what a dead end points to, the small hours and the news of it", () => {
  const over = night();
  const now = ist("2027-01-02T10:00");
  assert.equal(tick(over, now), null);
  assert.equal(tick(over, now, ist("2027-01-03T20:00")), ist("2027-01-03T00:00")); // "tomorrow" becomes "tonight"
  assert.equal(tick(over, now, ist("2027-01-02T20:00")), ist("2027-01-02T20:00")); // then it starts, and isn't next
  assert.equal(tick(ev("2027-01-01T20:00", "2027-01-02T12:00"), ist("2027-01-02T02:00")), ist("2027-01-02T06:00")); // "Since 8 PM"
  assert.equal(tick(ev("2027-01-09T20:00", "2027-01-09T22:00", { publishedAt: iso("2026-12-29T15:00") }), noon), ist("2027-01-01T15:00")); // "Just announced"
});

test("a waitlist that turned someone away points on as a sold out event does", () => {
  const e = night({ tiers: [tier({ left: 0 })], waitlist: true });
  const full = moreDates(e, host, noon, true);
  assert.equal(full.title, "More dates");
  assert.ok(!full.rows.some((r) => r.slug === nextDate(e, host, noon)!.slug));
});

test("what a jam asks for reads on, and keeps its capitals", () => {
  const bring = (x: string) => factsOf(night({ category: "jams", details: { bring: x } }), noon).about[0]!.value;
  assert.deepEqual(["Your own instrument", "DJ controller", "Bring a friend", "A yoga mat"].map(bring), ["Bring your own instrument", "Bring DJ controller", "Bring a friend", "Bring a yoga mat"]);
});
