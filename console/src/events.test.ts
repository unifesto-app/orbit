import type { EventRow, HostMoney, HostPayout } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { edited, eventsView, payoutOf, settle, shown, statusOf, stillNeeds } from "./events.ts";

// India time, as an instant: "2026-12-25T19:00" → 7 PM on 25 Dec in India. Now is Wed 23 Dec, noon.
const ist = (s: string) => Date.parse(`${s}:00+05:30`);
const iso = (s: string) => new Date(ist(s)).toISOString();
const NOW = ist("2026-12-23T12:00");

const ev = (o: Partial<EventRow>): EventRow => ({
  id: "e1", slug: "e", status: "published", visibility: "public", title: "Open Mic Night", category: "comedy",
  startsAt: iso("2026-12-26T20:00"), endsAt: iso("2026-12-26T23:00"), timezone: "Asia/Kolkata", area: "Indiranagar", city: "Bengaluru",
  online: false, sold: 4, checkedIn: 0, capacity: 40, refundsOpen: 0, soldDays: [],
  picture: "/media/p.webp", venue: "Blue Door Café", publishedAt: iso("2026-12-10T10:00"), updatedAt: iso("2026-12-10T10:00"),
  pricePaise: 29_900, salesStartAt: null, salesEndAt: null, missing: [], series: null, ...o,
});

const line = (o: Partial<HostMoney["events"][number]>): HostMoney["events"][number] => ({
  eventId: "e1", eventTitle: "Late Night Laughs", hostId: "h1", hostName: "Punchline", salesPaise: 0, commissionPaise: 0, includedPaise: 0,
  refundedPaise: 0, earningsPaise: 1_106_300, paidOutPaise: 0, requestedPaise: 0, availablePaise: 1_106_300, endsAt: iso("2026-12-18T23:00"),
  opensAt: iso("2026-12-21T23:00"), ...o,
});
const paid = (o: Partial<HostPayout>): HostPayout => ({
  id: "o1", eventId: "e1", eventTitle: "Late Night Laughs", amountPaise: 100, status: "paid", utr: "UTR123456", reason: null,
  askedAt: iso("2026-11-28T10:00"), at: iso("2026-12-01T10:00"), heldPaise: 0, heldFor: [], ...o,
});
const money = (o: Partial<HostMoney>): HostMoney => ({
  plan: "standard" as HostMoney["plan"], feeIncluded: false, readyPaise: 0, venue: null, payouts: [],
  account: { kind: "bank", bankName: "HDFC Bank", last4: "4821", holder: "Punchline", state: "verified", reason: null, until: null },
  events: [line({})], ...o,
});

test("eventsView: each tab's rows and counts from one read; Past's 50+ at the API's cap", () => {
  const v = eventsView(
    {
      upcoming: [ev({ id: "u1", sold: 31, startsAt: iso("2026-12-23T20:00"), endsAt: iso("2026-12-23T23:00") }), ev({ id: "u2", venue: null, online: true, capacity: null })],
      drafts: [ev({ id: "d1", status: "draft", venue: null, startsAt: null, endsAt: null, picture: null, missing: ["when", "where", "tickets"], updatedAt: iso("2026-12-23T10:00") })],
      past: [ev({ id: "p1", sold: 37, checkedIn: 34, venue: null, startsAt: iso("2026-12-18T20:00"), endsAt: iso("2026-12-18T23:00") }), ev({ id: "p2", sold: 0 })],
    },
    money({ events: [line({ eventId: "u1", earningsPaise: 926_900 }), line({ eventId: "p1" })] }),
    NOW,
  );
  assert.deepEqual(v.counts, { upcoming: "2", drafts: "1", past: "2" });
  const [u1, u2] = v.rows.upcoming;
  assert.deepEqual([u1.sub, u1.when, u1.c3, u1.pct, u1.c4, u1.picture], ["Blue Door Café", "Today, 8 PM", "31 of 40", 77.5, "₹9,269", "/media/p.webp"]);
  assert.deepEqual([u2.sub, u2.c3, u2.pct, u2.c4], ["Online", "4 sold", null, "₹0"]);
  const [d1] = v.rows.drafts;
  assert.deepEqual([d1.sub, d1.when, d1.c3, d1.c4, d1.status, d1.dot, d1.pct], ["No place yet", "No date yet", "A date, a place and tickets", "2 hours ago", "", null, null]);
  const [p1, p2] = v.rows.past;
  assert.deepEqual([p1.sub, p1.when, p1.c3, p1.c4, p1.status, p1.ask], ["Indiranagar", "Fri 18 Dec, 8 PM", "34 of 37 came", "₹11,063", "Payout ready", 1_106_300]);
  assert.ok(Math.abs(p1.pct! - (34 / 37) * 100) < 1e-9);
  assert.deepEqual([p2.c3, p2.pct, p2.status], ["None sold", null, "Nothing to pay out"]);
  assert.equal(eventsView({ upcoming: [], drafts: [], past: new Array(50).fill(ev({})) }, money({}), NOW).counts.past, "50+");
  assert.equal(eventsView({ upcoming: [], drafts: [], past: new Array(49).fill(ev({})) }, money({}), NOW).counts.past, "49");
});

test("statusOf: the contract's status, opens without its time, each dot", () => {
  const s = (o: Partial<EventRow>) => statusOf(ev(o), NOW);
  assert.deepEqual(s({ sold: 25 }), { status: "Filling fast", dot: "open" });
  assert.deepEqual(s({}), { status: "Booking open", dot: "open" });
  assert.deepEqual(s({ salesStartAt: iso("2026-12-25T10:00") }), { status: "Booking opens Fri 25 Dec", dot: "soon" });
  assert.deepEqual(s({ pricePaise: null, salesStartAt: iso("2026-12-25T10:00") }), { status: "Registration opens Fri 25 Dec", dot: "soon" });
  assert.deepEqual(s({ publishedAt: iso("2026-12-22T10:00") }), { status: "Just announced", dot: "open" });
  assert.deepEqual(s({ pricePaise: 0 }), { status: "Registration open", dot: "open" });
  assert.deepEqual(s({ salesEndAt: iso("2026-12-22T10:00") }), { status: "Booking closed", dot: "closed" });
  assert.deepEqual(s({ sold: 40 }), { status: "Sold out", dot: "closed" });
  assert.deepEqual(s({ status: "cancelled" }), { status: "Cancelled", dot: "closed" });
  assert.deepEqual(s({ startsAt: iso("2026-12-23T11:00"), endsAt: iso("2026-12-23T14:00") }), { status: "On now", dot: "open" });
});

test("stillNeeds: one, two and three, else ready", () => {
  assert.equal(stillNeeds(["poster"]), "A poster");
  assert.equal(stillNeeds(["poster", "tickets"]), "A poster and tickets");
  assert.equal(stillNeeds(["when", "where", "category"]), "A date, a place and a category");
  assert.equal(stillNeeds(["tickets"]), "Tickets");
  assert.equal(stillNeeds([]), "Ready to publish");
});

test("edited: just now, minutes, hours on the same India day, yesterday, then the day", () => {
  const e = (at: number) => edited(new Date(at).toISOString(), NOW);
  assert.equal(e(NOW - 30_000), "Just now");
  assert.equal(e(NOW - 60_000), "1 minute ago");
  assert.equal(e(NOW - 59 * 60_000), "59 minutes ago");
  assert.equal(e(ist("2026-12-23T11:00")), "1 hour ago");
  assert.equal(e(ist("2026-12-23T00:30")), "11 hours ago");
  assert.equal(e(ist("2026-12-22T23:30")), "Yesterday");
  assert.equal(e(ist("2026-12-21T10:00")), "Mon 21 Dec");
});

test("payoutOf: the first that holds, in order; Request only with a verified account", () => {
  const p = (m: Partial<HostMoney>, o: Partial<EventRow> = {}) => payoutOf(ev(o), money(m), NOW);
  // Cancelled beats any money line.
  assert.deepEqual(p({}, { status: "cancelled" }), { status: "Cancelled", dot: "closed", ask: null });
  assert.deepEqual(p({ events: [] }), { status: "Nothing to pay out", dot: "closed", ask: null });
  assert.deepEqual(p({ events: [line({ earningsPaise: 0, availablePaise: 0 })] }).status, "Nothing to pay out");
  assert.deepEqual(p({ events: [line({ requestedPaise: 500 })] }), { status: "Payout requested", dot: "soon", ask: null });
  // Asked, then every ticket refunded: the open ask still shows.
  assert.equal(p({ events: [line({ earningsPaise: 0, availablePaise: 0, requestedPaise: 500 })] }).status, "Payout requested");
  assert.deepEqual(p({ events: [line({ opensAt: iso("2026-12-28T23:00") })] }), { status: "Payout opens Mon 28 Dec", dot: "soon", ask: null });
  assert.deepEqual(p({}), { status: "Payout ready", dot: "open", ask: 1_106_300 });
  const check = { kind: "bank" as const, bankName: "HDFC Bank", last4: "4821", holder: "P", state: "checking" as const, reason: null, until: null };
  assert.deepEqual(p({ account: check }), { status: "Payout ready", dot: "open", ask: null });
  assert.deepEqual(p({ account: null }).ask, null);
  // Paid out: the day of the event's latest paid payout, not another event's or a cancelled one.
  const out = { events: [line({ availablePaise: 0, paidOutPaise: 1_106_300 })] };
  const payouts = [paid({}), paid({ id: "o2", at: iso("2026-12-22T10:00") }), paid({ id: "o3", eventId: "e9", at: iso("2026-12-23T10:00") }), paid({ id: "o4", status: "cancelled", at: iso("2026-12-23T10:00") })];
  assert.deepEqual(p({ ...out, payouts }), { status: "Paid out Tue 22 Dec", dot: "closed", ask: null });
  // Fully refunded after a payout still says it was paid.
  assert.equal(p({ events: [line({ earningsPaise: 0, availablePaise: 0, paidOutPaise: 100 })], payouts: [paid({})] }).status, "Paid out Tue 1 Dec");
});

test("shown: search by title keeps the counts; empty and no-match lines; Past pages at 20", () => {
  const v = eventsView(
    { upcoming: [ev({ id: "a", title: "Open Mic Night" }), ev({ id: "b", title: "Year-end Roast" })], drafts: [], past: Array.from({ length: 24 }, (_, i) => ev({ id: `p${i}`, title: i ? "Roast Battle" : "Late Night Laughs" })) },
    money({}),
    NOW,
  );
  assert.deepEqual(shown(v.rows.upcoming, "upcoming", "  roast ", false).rows.map((r) => r.id), ["b"]);
  assert.equal(v.counts.upcoming, "2");
  assert.deepEqual(shown(v.rows.upcoming, "upcoming", "jazz", false), { rows: [], older: 0, line: "No events match “jazz”." });
  assert.deepEqual(shown(v.rows.drafts, "drafts", "", false), { rows: [], older: 0, line: "No drafts" });
  assert.equal(shown([], "upcoming", " ", false).line, "Nothing coming up yet");
  assert.equal(shown([], "past", "", false).line, "Nothing past yet");
  const past = shown(v.rows.past, "past", "", false);
  assert.deepEqual([past.rows.length, past.older, past.line], [20, 4, null]);
  assert.deepEqual([shown(v.rows.past, "past", "", true).rows.length, shown(v.rows.past, "past", "", true).older], [24, 0]);
  // No paging under a search.
  assert.deepEqual([shown(v.rows.past, "past", "roast", false).rows.length, shown(v.rows.past, "past", "roast", false).older], [23, 0]);
  // Only Past pages.
  assert.equal(shown(v.rows.past, "upcoming", "", false).rows.length, 24);
});

test("settle: a done ask stays done; undefined clears the line before a retry", () => {
  const done = { state: "done", line: "" } as const;
  const failed = { state: "failed", line: "Couldn't request. Try again." } as const;
  const settled = { state: "settled", line: "You've already asked for this event's money." } as const;
  assert.deepEqual(settle({}, "e1", failed), { e1: failed });
  assert.deepEqual(settle({ e1: failed }, "e1", undefined), {});
  assert.deepEqual(settle({ e1: failed }, "e1", done), { e1: done });
  // The second ask's refusal lands after the first's done.
  assert.deepEqual(settle({ e1: done }, "e1", settled), { e1: done });
  assert.deepEqual(settle({ e1: done }, "e2", failed), { e1: done, e2: failed });
});

test("a series row's place says how it repeats, on every tab; a lone row and a dateless draft don't", () => {
  const series = { id: "s1", every: "week" as const, until: null, count: 12, index: 0 };
  const v = eventsView(
    {
      upcoming: [ev({ id: "u1", series }), ev({ id: "u2" })],
      drafts: [ev({ id: "d1", status: "draft", series }), ev({ id: "d2", status: "draft", startsAt: null, endsAt: null, venue: null })],
      past: [ev({ id: "p1", series, startsAt: iso("2026-12-18T20:00"), endsAt: iso("2026-12-18T23:00") })],
    },
    money({ events: [] }),
    NOW,
  );
  assert.deepEqual(v.rows.upcoming.map((r) => r.sub), ["Blue Door Café · Every Saturday", "Blue Door Café"]);
  assert.deepEqual(v.rows.drafts.map((r) => r.sub), ["Blue Door Café · Every Saturday", "No place yet"]);
  assert.deepEqual(v.rows.past.map((r) => r.sub), ["Blue Door Café · Every Friday"]);
  // Search stays by title.
  assert.equal(shown(v.rows.upcoming, "upcoming", "saturday", false).rows.length, 0);
});

test("payoutOf: nothing to request while an Admin asks to be the owner", () => {
  const ready = payoutOf(ev({}), money({}), NOW);
  if (ready.ask !== null) assert.deepEqual(payoutOf(ev({}), money({}), NOW, true), { status: "Payouts on hold", dot: "soon", ask: null });
  else assert.fail("the sample event has nothing ready");
});
