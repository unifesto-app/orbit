import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { type EventStats, type HostStats, LOVE_TAGS, type LoveTag } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { announcements, bookings, eventLoves, events, follows, hosts, payments, refunds, saves, stationClaims, stations, teamRoles, ticketTypes, users, venues } from "../db/schema.ts";
import { earningsOf } from "../payments/galaxy.ts";

// GET /hosts/:id/stats and GET /events/:id/stats (events/stats.ts), and EventRow's capacity and checkedIn.

let t: Awaited<ReturnType<typeof testApp>>;
const HOUR = 3600_000, DAY = 24 * HOUR, IST = 330 * 60_000;
const midnight = (ms: number) => ms - ((ms + IST) % DAY);
const key = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
// before() ticks to 13:00 IST, so a day's rows can sit at known India days.
before(async () => {
  t = await testApp();
  t.tick(((13 * HOUR - ((t.now() + IST) % DAY)) + DAY) % DAY);
});
after(() => t.close());
const M = () => midnight(t.now()); // today's India midnight
const onDay = (k: number) => new Date(M() - k * DAY + 2 * HOUR); // 02:00 IST, k India days ago

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(9_100_000 + ++n * 11).padStart(9, "0")}`;
const join = async (p = phone()) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string) => t.call(m, path, undefined, u.access);
const user = async (set: Partial<typeof users.$inferInsert> = {}) => (await t.db.insert(users).values(set).returning({ id: users.id }))[0]!.id;

// A host the person owns (its Admin), an event on it, ticket types, and sales seeded as rows.
const start = async (u: P) => (await t.call("POST", "/hosts", { name: "Punchline", kind: "comedy-group", city: "Hyderabad" }, u.access)).body.id as string;
const event = async (u: P, hostId: string, set: Partial<typeof events.$inferInsert> = {}) =>
  (await t.db.insert(events).values({ hostId, slug: `e-${randomUUID()}`, title: "Open Mic", status: "published", publishedAt: onDay(40), startsAt: new Date(t.now() + 10 * DAY), createdBy: u.me.id, ...set }).returning())[0]!;
const type = async (eventId: string, quantity: number | null = null, sortOrder = 0, name = "General") =>
  (await t.db.insert(ticketTypes).values({ eventId, name, pricePaise: 10_000, quantity, sortOrder }).returning({ id: ticketTypes.id }))[0]!.id;
const book = async (eventId: string, typeId: string, createdAt: Date, set: Partial<typeof bookings.$inferInsert> = {}) =>
  (await t.db.insert(bookings).values({ userId: await user(), eventId, ticketTypeId: typeId, quantity: 2, qr: randomUUID(), code: randomUUID(), createdAt, ...set }).returning({ id: bookings.id }))[0]!.id;
// A paid ticket sale of 2 x ₹100: 3+2 (₹3 a ticket on top, ₹2 commission) or 5+0 with the fee included.
const sale = async (e: { id: string; hostId: string }, typeId: string, at: Date, plan: "3+2" | "5+0" = "3+2") => {
  const bookingId = await book(e.id, typeId, at);
  const terms = plan === "3+2"
    ? { buyerFeeBps: 300, buyerFeePaise: 600, commissionBps: 200, commissionPaise: 400, feeIncluded: false, amountPaise: 20_600 }
    : { buyerFeeBps: 500, buyerFeePaise: 1_000, commissionBps: 0, commissionPaise: 0, feeIncluded: true, amountPaise: 20_000 };
  const [p] = await t.db
    .insert(payments)
    .values({ kind: "ticket", userId: await user(), hostId: e.hostId, eventId: e.id, ticketTypeId: typeId, quantity: 2, unitPricePaise: 10_000, plan, ...terms, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: `pay_${randomUUID()}`, status: "paid", bookingId, createdAt: at, updatedAt: at })
    .returning();
  return p!;
};
const refund = (p: { id: string; razorpayPaymentId: string | null }, amountPaise: number, at = new Date(t.now())) =>
  t.db.insert(refunds).values({ paymentId: p.id, razorpayPaymentId: p.razorpayPaymentId!, amountPaise, reason: "r", kind: "staff", createdAt: at, updatedAt: at });
const hostStats = async (u: P, h: string) => {
  const r = await as(u)("GET", `/hosts/${h}/stats`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as HostStats;
};
const eventStats = async (u: P, id: string) => {
  const r = await as(u)("GET", `/events/${id}/stats`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as EventStats;
};
const dayOf = (s: HostStats, k: number) => s.days.find((d) => d.day === key(M() - k * DAY))!;
const total = (xs: { earningsPaise: number }[]) => xs.reduce((x, d) => x + d.earningsPaise, 0);
const tickets = (xs: { tickets: number }[]) => xs.reduce((x, d) => x + d.tickets, 0);

test("Admins only: crew, strangers and bad ids get 404", async () => {
  const a = await join(), crew = await join(), out = await join();
  const h = await start(a);
  const e = await event(a, h);
  await t.db.insert(teamRoles).values({ hostId: h, role: "crew", contact: `+91${crew.p}`, userId: crew.me.id, addedBy: a.me.id, addedAt: onDay(1), acceptedAt: onDay(1), startedAt: onDay(1) });
  for (const u of [crew, out]) {
    assert.equal((await as(u)("GET", `/hosts/${h}/stats`)).status, 404);
    assert.equal((await as(u)("GET", `/events/${e.id}/stats`)).status, 404);
  }
  assert.equal((await as(a)("GET", "/hosts/nope/stats")).status, 404);
  assert.equal((await as(a)("GET", "/events/nope/stats")).status, 404);
  assert.equal((await as(a)("GET", `/events/${randomUUID()}/stats`)).status, 404);
  assert.equal((await t.call("GET", `/hosts/${h}/stats`)).status, 401);
  assert.equal((await as(a)("GET", `/hosts/${h}/stats`)).status, 200);
  assert.equal((await as(a)("GET", `/events/${e.id}/stats`)).status, 200);
});

test("the days sum to the totals, and the earnings to earningsOf", async () => {
  const a = await join();
  const h = await start(a);
  const e1 = await event(a, h), e2 = await event(a, h);
  const t1 = await type(e1.id), t2 = await type(e2.id);
  const ks = [0, 3, 6, 7, 13, 20, 29, 30, 45, 59, 60, 83];
  for (const [i, k] of ks.entries()) await sale(i % 2 ? e2 : e1, i % 2 ? t2 : t1, onDay(k), i % 3 ? "3+2" : "5+0");
  await book(e1.id, t1, onDay(2), { quantity: 3 }); // free (no payment): tickets only
  await book(e1.id, t1, onDay(2), { status: "cancelled" }); // cancelled since: never counts
  const s = await hostStats(a, h);
  const each = (k: number) => (ks.includes(k) ? 1 : 0);
  const earnOn = (k: number) => (ks.includes(k) ? (ks.indexOf(k) % 3 ? 19_600 : 19_000) : 0);

  assert.equal(s.days.length, 30);
  assert.equal(s.days[29]!.day, key(M()));
  assert.equal(s.days[0]!.day, key(M() - 29 * DAY));
  for (let k = 0; k < 30; k++) {
    assert.equal(dayOf(s, k).earningsPaise, earnOn(k), `day ${k}`);
    assert.equal(dayOf(s, k).tickets, 2 * each(k) + (k === 2 ? 3 : 0), `day ${k}`);
  }
  const range = (i: number, j: number) => Array.from({ length: j - i }, (_, x) => i + x);
  const sumOf = (ks2: number[]) => ({ tickets: ks2.reduce((x, k) => x + 2 * each(k), 0), earningsPaise: ks2.reduce((x, k) => x + earnOn(k), 0) });
  assert.deepEqual(s.week, { tickets: tickets(s.days.slice(23)), earningsPaise: total(s.days.slice(23)) });
  assert.deepEqual(s.lastWeek, { tickets: tickets(s.days.slice(16, 23)), earningsPaise: total(s.days.slice(16, 23)) });
  assert.deepEqual(s.lastDays, sumOf(range(30, 60)));

  assert.equal(s.weeks.length, 12);
  assert.equal(s.weeks[11]!.from, key(M() - 6 * DAY));
  assert.equal(s.weeks[0]!.from, key(M() - 83 * DAY));
  assert.equal(s.weeks[11]!.earningsPaise, s.week.earningsPaise);
  assert.equal(s.weeks[10]!.earningsPaise, s.lastWeek.earningsPaise);
  for (const [w, x] of s.weeks.entries()) assert.equal(x.earningsPaise, sumOf(range(7 * (11 - w), 7 * (11 - w) + 7)).earningsPaise);
  const all = (await earningsOf(t.db, { eventIds: [e1.id, e2.id] }, new Date(t.now()))).reduce((x, e) => x + e.earningsPaise, 0);
  assert.equal(total(s.weeks), all);
  assert.equal(all, ks.reduce((x, k) => x + earnOn(k), 0));

  // A sale 84 days back is out of every window.
  await sale(e1, await type(e1.id, null, 1), onDay(84));
  assert.equal(total((await hostStats(a, h)).weeks), all);
});

test("a refund lowers the day it was sold on, in proportion, never the day refunded", async () => {
  const a = await join();
  const h = await start(a);
  const e = await event(a, h);
  const t1 = await type(e.id), t2 = await type(e.id, null, 1);
  const p32 = await sale(e, t1, onDay(5), "3+2"), p50 = await sale(e, t2, onDay(5), "5+0");
  const before = await hostStats(a, h);
  assert.equal(dayOf(before, 5).earningsPaise, 19_600 + 19_000);
  // A paid-twice refund on another Razorpay payment is the buyer's own money: it doesn't count.
  await t.db.insert(refunds).values({ paymentId: p32.id, razorpayPaymentId: "pay_twice", amountPaise: 20_600, reason: "Paid twice", kind: "auto", createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });
  await refund(p32, 5_000);
  await refund(p50, 5_000);
  const s = await hostStats(a, h);
  // 3+2: 5,000 of 20,000 back, so a quarter of the 400 commission: 20,000 - 300 - 5,000. 5+0 included: a quarter of the
  // 1,000 fee back to the buyer: 20,000 - 750 - 5,000.
  assert.equal(dayOf(s, 5).earningsPaise, 14_700 + 14_250);
  assert.equal(dayOf(s, 5).tickets, 4);
  assert.deepEqual(dayOf(s, 0), dayOf(before, 0));
  assert.equal(s.week.earningsPaise, before.week.earningsPaise - 4_900 - 4_750);
  const all = (await earningsOf(t.db, { eventIds: [e.id] }, new Date(t.now())))[0]!.earningsPaise;
  assert.equal(total(s.weeks), all);

  // What a cancel would send back now: each payment less what's asked back on it, the refund off the price first.
  // 3+2: 15,600 back = 15,000 of price + the 600 fee; 5+0 included: 15,000 back, all price.
  const st = await eventStats(a, e.id);
  // B50: the host bears what Orbit still had on each: 3+2 the 600 fee and the 300 of commission the part refund left;
  // 5+0 the 750 of the included fee it left. Its earnings fall by all that goes back: 28,950 - 30,600.
  assert.deepEqual(st.paid, { tickets: 4, pricesPaise: 30_000, buyerFeesPaise: 600, backPaise: 30_600, earningsPaise: 28_950, chargePaise: 1_650, earningsAfterPaise: -1_650 });
  assert.deepEqual(st.types.map((x) => [x.id, x.sold]), [[t1, 2], [t2, 2]]);
  // A refund past the price eats into the fee on top: 20,300 of 20,600 leaves 300, all fee.
  const t3 = await type(e.id, null, 2), t4 = await type(e.id, null, 3), t5 = await type(e.id, null, 4);
  await refund(await sale(e, t3, onDay(4)), 20_300);
  // Gone back, or going: not paid any more, so left out. So is another event's sale.
  for (const [tt, status] of [[t4, "refundPending"], [t5, "refunded"]] as const) {
    const p = await sale(e, tt, onDay(4));
    await t.db.update(payments).set({ status }).where(eq(payments.id, p.id));
  }
  const other = await event(a, h);
  await sale(other, await type(other.id), onDay(4));
  const st2 = await eventStats(a, e.id);
  // + the 300 of fee left; earnings count the seeded refundPending and refunded sales too (no refund rows: 19,600 each).
  assert.deepEqual(st2.paid, { tickets: 6, pricesPaise: 30_000, buyerFeesPaise: 900, backPaise: 30_900, earningsPaise: 68_150, chargePaise: 1_950, earningsAfterPaise: 37_250 });
});

test("the host's earnings leave out slot money and other hosts' sales", async () => {
  const a = await join(), b = await join();
  const h = await start(a), other = await start(b);
  const e = await event(a, h), o = await event(b, other);
  await sale(e, await type(e.id), onDay(1));
  await sale(o, await type(o.id), onDay(1));
  // The same host as a Venue, with a slot paid for on the same day.
  await t.db.insert(venues).values({ hostId: h, address: "1 Road", area: "X", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week: [null, null, null, null, null, null, null] });
  const [st] = await t.db.insert(stations).values({ hostId: h, name: "PC", unit: "PC", tile: "gaming", count: 4, whole: false, step: 60, pricePaise: 10_000 }).returning({ id: stations.id });
  const [cl] = await t.db.insert(stationClaims).values({ stationId: st!.id, kind: "booking", status: "paid", count: 1, startsAt: onDay(1), endsAt: new Date(onDay(1).getTime() + HOUR), userId: b.me.id }).returning({ id: stationClaims.id });
  await t.db.insert(payments).values({ kind: "slot", userId: b.me.id, hostId: h, claimId: cl!.id, slotBooked: true, quantity: 1, unitPricePaise: 10_000, plan: "3+2", buyerFeeBps: 300, buyerFeePaise: 300, commissionBps: 200, commissionPaise: 200, feeIncluded: false, amountPaise: 10_300, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: `pay_${randomUUID()}`, status: "paid", createdAt: onDay(1), updatedAt: onDay(1) });
  const s = await hostStats(a, h);
  assert.deepEqual([dayOf(s, 1).tickets, dayOf(s, 1).earningsPaise], [2, 19_600]);
  assert.equal(total(s.weeks), 19_600);
});

test("the India day turns at 18:30 UTC, the week window likewise; followers and saves in the week", async () => {
  const a = await join();
  const h = await start(a);
  const e = await event(a, h);
  const tt = await type(e.id);
  const m = M();
  assert.ok(new Date(m).toISOString().endsWith("T18:30:00.000Z"));
  await sale(e, tt, new Date(m - 1)); // 23:59:59.999 IST yesterday
  await sale(e, tt, new Date(m)); // 00:00 IST today
  const weekStart = m - 6 * DAY;
  await book(e.id, tt, new Date(weekStart - 1), { quantity: 1 }); // last week
  await book(e.id, tt, new Date(weekStart), { quantity: 1 }); // this week
  const s = await hostStats(a, h);
  assert.deepEqual([dayOf(s, 1).tickets, dayOf(s, 1).earningsPaise], [2, 19_600]);
  assert.deepEqual([dayOf(s, 0).tickets, dayOf(s, 0).earningsPaise], [2, 19_600]);
  assert.deepEqual([dayOf(s, 6).tickets, dayOf(s, 7).tickets], [1, 1]);
  assert.deepEqual(s.week, { tickets: 5, earningsPaise: 39_200 });
  assert.deepEqual(s.lastWeek, { tickets: 1, earningsPaise: 0 });

  for (const at of [weekStart - 1, weekStart]) await t.db.insert(follows).values({ userId: await user(), hostId: h, createdAt: new Date(at) });
  for (const at of [weekStart - 1, weekStart]) await t.db.insert(saves).values({ userId: await user(), eventId: e.id, savedAt: new Date(at) });
  await t.db.insert(saves).values({ userId: await user({ suspendedAt: new Date(t.now() - DAY) }), eventId: e.id, savedAt: new Date(t.now()) }); // suspended: not counted
  await t.db.insert(saves).values({ userId: await user({ deletedAt: new Date(t.now() - DAY) }), eventId: e.id, savedAt: new Date(t.now()) }); // deleted: not counted
  await t.db.insert(saves).values({ userId: await user({ suspendedAt: onDay(9), suspendedUntil: onDay(8) }), eventId: e.id, savedAt: new Date(t.now()) }); // suspension over: counts
  const f = await hostStats(a, h);
  assert.deepEqual([f.followers, f.newFollowers, f.saves, f.newSaves], [2, 1, 3, 2]);

  // An event's days end on the India day of its end once it has ended.
  const ended = await event(a, h, { publishedAt: new Date(m - 4 * DAY - 1), startsAt: onDay(3), endsAt: new Date(m - 2 * DAY) });
  assert.deepEqual((await eventStats(a, ended.id)).days.map((d) => d.day), [5, 4, 3, 2].map((k) => key(m - k * DAY)));
});

test("hours: the last 28 India days' tickets by weekday, Monday first, and India hour", async () => {
  const a = await join();
  const h = await start(a);
  const e = await event(a, h);
  const tt = await type(e.id);
  const m = M(), row = (k: number) => (new Date(m - k * DAY + IST).getUTCDay() + 6) % 7;
  await book(e.id, tt, new Date(m), { quantity: 3 }); // 00:00 IST today, still yesterday in UTC
  await book(e.id, tt, new Date(m - 7 * DAY + 30 * 60_000)); // 00:30 IST, the same weekday
  await book(e.id, tt, new Date(m - 1), { quantity: 1 }); // 23:59 IST yesterday
  await book(e.id, tt, new Date(m - 27 * DAY)); // the window's first instant
  await book(e.id, tt, new Date(m - 27 * DAY - 1)); // out
  await book(e.id, tt, new Date(m), { status: "cancelled" });
  const s = await hostStats(a, h);
  const want = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  want[row(0)]![0] = 5;
  want[row(1)]![23] = 1;
  want[row(27)]![0]! += 2;
  assert.deepEqual(s.hours, want);
  assert.equal(s.hours!.flat().reduce((x, n) => x + n, 0), tickets(s.days.slice(-28)));
});

test("nothing sold: zeros everywhere; a draft has no days; the list's capacity and checkedIn", async () => {
  const a = await join();
  const h = await start(a);
  const s = await hostStats(a, h);
  assert.equal(s.days.length, 30);
  assert.equal(s.weeks.length, 12);
  assert.ok(s.days.every((d) => d.tickets === 0 && d.earningsPaise === 0));
  assert.ok(s.weeks.every((w) => w.earningsPaise === 0));
  assert.deepEqual([s.week, s.lastWeek, s.lastDays], [{ tickets: 0, earningsPaise: 0 }, { tickets: 0, earningsPaise: 0 }, { tickets: 0, earningsPaise: 0 }]);
  assert.deepEqual([s.followers, s.newFollowers, s.saves, s.newSaves], [0, 0, 0, 0]);

  const e = await event(a, h, { publishedAt: onDay(2) });
  const vip = await type(e.id, 30, 1, "VIP"), gen = await type(e.id, 50, 0, "General");
  const st = await eventStats(a, e.id);
  assert.deepEqual(st.days, [2, 1, 0].map((k) => ({ day: key(M() - k * DAY), tickets: 0 })));
  assert.deepEqual(st.types, [{ id: gen, name: "General", sold: 0, quantity: 50 }, { id: vip, name: "VIP", sold: 0, quantity: 30 }]);
  assert.deepEqual(st.paid, { tickets: 0, pricesPaise: 0, buyerFeesPaise: 0, backPaise: 0, earningsPaise: 0, chargePaise: 0, earningsAfterPaise: 0 });
  const d = await event(a, h, { status: "draft", publishedAt: null });
  assert.deepEqual((await eventStats(a, d.id)).days, []);

  // GET /hosts/:id/events: capacity sums the types (null with an unlimited one, or none); checkedIn sums admits.
  const open = await event(a, h);
  await type(open.id, 40);
  await type(open.id, null, 1);
  await book(e.id, gen, onDay(1), { admitted: 1 });
  await book(e.id, vip, onDay(0), { quantity: 1, admitted: 1 });
  await book(e.id, gen, onDay(0), { status: "cancelled" });
  const list = (await as(a)("GET", `/hosts/${h}/events`)).body;
  const rowOf = (id: string) => [...list.drafts, ...list.upcoming, ...list.past].find((r: { id: string }) => r.id === id);
  assert.deepEqual([rowOf(e.id).capacity, rowOf(e.id).sold, rowOf(e.id).checkedIn], [80, 3, 2]);
  assert.deepEqual([rowOf(open.id).capacity, rowOf(open.id).checkedIn], [null, 0]);
  assert.equal(rowOf(d.id).capacity, null);
});

test("an event's moments: its announcements without their words, ticket types whose sales have ended; its lead sees them", async () => {
  const a = await join(), lead = await join();
  const h = await start(a);
  const e = await event(a, h, { publishedAt: onDay(9) }), other = await event(a, h);
  assert.deepEqual((await eventStats(a, e.id)).moments, []);
  const early = await type(e.id, null, 0, "Early bird"), later = await type(e.id, null, 1);
  await t.db.update(ticketTypes).set({ salesEndAt: onDay(2) }).where(eq(ticketTypes.id, early));
  await t.db.update(ticketTypes).set({ salesEndAt: new Date(t.now() + DAY) }).where(eq(ticketTypes.id, later)); // still on sale
  const say = (eventId: string, k: number) => t.db.insert(announcements).values({ eventId, authorId: a.me.id, text: "Doors at 7", audience: "everyone", createdAt: onDay(k) });
  await say(e.id, 1);
  await say(e.id, 4);
  await say(other.id, 3);
  await t.db.insert(teamRoles).values({ hostId: h, eventId: e.id, role: "lead", contact: `+91${lead.p}`, userId: lead.me.id, addedBy: a.me.id, addedAt: onDay(1), acceptedAt: onDay(1), startedAt: onDay(1) });
  for (const u of [a, lead])
    assert.deepEqual((await eventStats(u, e.id)).moments, [
      { at: onDay(4).toISOString(), kind: "update" },
      { at: onDay(2).toISOString(), kind: "ended", name: "Early bird" },
      { at: onDay(1).toISOString(), kind: "update" },
    ]);
});

test("the list's soldDays: the last 10 India days, today last; cancels drop out; a draft gets zeros", async () => {
  const a = await join();
  const h = await start(a);
  const e = await event(a, h, { publishedAt: onDay(20) });
  const gen = await type(e.id);
  await book(e.id, gen, onDay(10)); // before the window
  await book(e.id, gen, new Date(M() - 9 * DAY - 1)); // the last instant before the window: out
  await book(e.id, gen, new Date(M() - 9 * DAY)); // the window's first instant: index 0
  await book(e.id, gen, onDay(9)); // the oldest day
  await book(e.id, gen, onDay(3), { quantity: 1 });
  await book(e.id, gen, new Date(M() - 30 * 60_000)); // 23:30 IST yesterday: index 8
  await book(e.id, gen, new Date(M() + 10 * 60_000)); // 00:10 IST today: index 9
  await book(e.id, gen, onDay(0));
  await book(e.id, gen, onDay(0), { status: "cancelled" });
  await book(e.id, gen, onDay(1), { status: "cancelledByHost" });
  const f = await event(a, h);
  await book(f.id, await type(f.id), onDay(5), { quantity: 1 }); // another event's sales stay on its own row
  const d = await event(a, h, { status: "draft", publishedAt: null });
  const list = (await as(a)("GET", `/hosts/${h}/events`)).body;
  const rowOf = (id: string) => [...list.drafts, ...list.upcoming, ...list.past].find((r: { id: string }) => r.id === id);
  assert.deepEqual(rowOf(e.id).soldDays, [4, 0, 0, 0, 0, 0, 1, 0, 2, 4]);
  assert.deepEqual(rowOf(f.id).soldDays, [0, 0, 0, 0, 1, 0, 0, 0, 0, 0]);
  assert.deepEqual(rowOf(d.id).soldDays, new Array(10).fill(0));
});

test("loved: null until the door closes and 10 love it, then how many of those checked in did and what they picked, totals only", async () => {
  const a = await join();
  const h = await start(a);
  const past = { startsAt: onDay(2), endsAt: onDay(1) };
  const e = await event(a, h, past);
  const tt = await type(e.id);
  // Someone let in, and their love if they gave one.
  const went = async (ev: string, ty: string, tags?: LoveTag[], who: Partial<typeof users.$inferInsert> = {}, b: Partial<typeof bookings.$inferInsert> = {}) => {
    const userId = await user(who);
    await book(ev, ty, onDay(3), { userId, admitted: 1, ...b });
    if (tags) await t.db.insert(eventLoves).values({ userId, eventId: ev, tags });
    return userId;
  };
  const loved = async (u = a, id = e.id) => (await eventStats(u, id)).loved;
  const none = Object.fromEntries(LOVE_TAGS.map((x) => [x.id, 0]));

  assert.equal(await loved(), null);
  const twice = await went(e.id, tt, ["crowd", "run"]);
  await book(e.id, await type(e.id, null, 1), onDay(3), { userId: twice, admitted: 2 }); // a second admitted booking: still one account, its tags once
  for (let i = 0; i < 8; i++) await went(e.id, tt, i < 3 ? ["crowd"] : []);
  await went(e.id, tt, undefined, {}, { quantity: 4, admitted: 4 }); // four came on one booking: one account, no love
  // None of these count, in either number.
  await went(e.id, tt, ["value"], { suspendedAt: onDay(1) });
  await went(e.id, tt, ["value"], { deletedAt: onDay(1) });
  await went(e.id, tt, ["value"], { review: "guest5" });
  await went(e.id, tt, ["value"], {}, { status: "cancelled" });
  await went(e.id, tt, ["value"], {}, { admitted: 0 });
  const staff = await went(e.id, tt, ["value"]);
  await t.db.insert(teamRoles).values({ hostId: h, role: "crew", contact: `+91${phone()}`, userId: staff, addedBy: a.me.id, addedAt: onDay(5), acceptedAt: onDay(5), startedAt: onDay(5) });
  assert.equal(await loved(), null); // 9 count

  // The tenth: a suspension that has run out counts, and a tag no longer in the list is passed over.
  await went(e.id, tt, ["again", "parking" as LoveTag], { suspendedAt: onDay(9), suspendedUntil: onDay(8) });
  const want = { people: 10, of: 11, tags: { ...none, crowd: 4, run: 1, again: 1 } };
  assert.deepEqual(await loved(), want);
  // Off the team since: back in both numbers.
  await t.db.update(teamRoles).set({ endedAt: onDay(0) }).where(eq(teamRoles.userId, staff));
  assert.deepEqual(await loved(), { people: 11, of: 12, tags: { ...want.tags, value: 1 } });

  // Another event the same person went to and loved leaves this one's numbers alone.
  const other = await event(a, h, past);
  await book(other.id, await type(other.id), onDay(3), { userId: twice, admitted: 1 });
  await t.db.insert(eventLoves).values({ userId: twice, eventId: other.id, tags: ["place"] });
  assert.deepEqual(await loved(), { people: 11, of: 12, tags: { ...want.tags, value: 1 } });
  assert.equal(await loved(a, other.id), null);

  // Link-only, on a private host, counts here too.
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, e.id));
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, h));
  assert.equal((await loved())?.people, 11);

  // Over, but its door is still open: an undone check-in would show that one person's answer, so null until it closes.
  const ends = (ago: number) => t.db.update(events).set({ endsAt: new Date(t.now() - ago) }).where(eq(events.id, e.id));
  await ends(0);
  assert.equal(await loved(), null);
  await ends(3 * HOUR);
  assert.equal(await loved(), null);
  await ends(3 * HOUR + 1);
  assert.equal((await loved())?.people, 11);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, e.id));
  assert.equal(await loved(), null);
});
