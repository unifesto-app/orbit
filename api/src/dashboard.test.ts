import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { testApp } from "./testkit.ts";
import { addNote, upsertTask } from "./pm/board.ts";
import { activity, auditLog, bookings, deliveries, documents, eventRequests, events, follows, hosts, payments, payoutAccounts, payouts, pmTasks, pmTracks, refunds, reports, signatures, staffGrants, staffInvites, supportThreads, teamRoles, ticketTypes, users, visit } from "./db/schema.ts";

let t: Awaited<ReturnType<typeof testApp>>;
const DAY = 86_400_000, HOUR = 3_600_000, IST = 330 * 60_000;
const ist = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
const midnight = (ms: number) => ms - ((ms + IST) % DAY);
// before() ticks to 13:00 IST (never back), so "1 hour ago" is today and rows can sit at known IST days.
before(async () => {
  t = await testApp();
  t.tick(((13 * HOUR - ((t.now() + IST) % DAY)) + DAY) % DAY);
});
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(7_000_000 + ++n * 11).padStart(9, "0")}`;
const e164 = (p: string) => `+91${p}`;
const join = async (p = phone()) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(e164(p)), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { p, ...s.body } as { p: string; access: string; refresh: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const makeOwner = async (u: P) => {
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, u.me.id));
};
const give = async (u: P, ...features: string[]) => {
  for (const feature of features as (keyof typeof t.roles)[])
    await t.db.insert(staffGrants).values({ userId: u.me.id, roleId: t.roles[feature], addedBy: u.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
};
const dash = async (u: P) => (await as(u)("GET", "/galaxy/dashboard")).body;
// A moment on the IST day `k` days ago (0 = today), 30 minutes past that day's midnight.
const onDay = (k: number) => new Date(midnight(t.now()) - k * DAY + 30 * 60_000);
const byDay = (days: { day: string; count: number }[]) => Object.fromEntries(days.map((d) => [d.day, d.count]));
// after - before, per day
const dayDelta = (a: any, b: any) => {
  const x = byDay(a), y = byDay(b);
  return Object.fromEntries(Object.keys(y).map((d) => [d, (y[d] ?? 0) - (x[d] ?? 0)]));
};
const newUser = async (createdAt: Date, deletedAt?: Date) =>
  (await t.db.insert(users).values({ createdAt, deletedAt: deletedAt ?? null }).returning({ id: users.id }))[0]!.id;
// people.active comes from the activity log: one row per person and IST day, `ago` days back (0 = today).
const session = (userId: string, ago: number) => t.db.insert(activity).values({ userId, day: ist(t.now() - ago * DAY), platform: "app" });

// A reader holding people, hosts and staff, used for the delta tests.
let reader: P;
// Active today before the first read: a signed-in request marks it without waiting (activity.ts), so on a slow
// database the reader's own row could land between a test's two reads.
const getReader = async () => (reader ??= await (async () => {
  const u = await join();
  await give(u, "people", "hosts", "staff");
  await t.db.insert(activity).values({ userId: u.me.id, day: ist(t.now()), platform: "app" }).onConflictDoNothing();
  return u;
})());

test("1 gates: 401, 404, and each feature opens only its blocks, each read audited", async () => {
  assert.equal((await t.call("GET", "/galaxy/dashboard")).status, 401);
  const plain = await join();
  assert.equal((await as(plain)("GET", "/galaxy/dashboard")).status, 404);
  const keys = async (u: P) => {
    const r = await as(u)("GET", "/galaxy/dashboard");
    assert.equal(r.status, 200);
    return Object.keys(r.body).sort();
  };
  const withOnly = async (f: string) => { const u = await join(); await give(u, f); return u; };
  const q = await withOnly("queues");
  assert.deepEqual(await keys(q), ["tickets", "waiting"]); // tickets: any staff
  assert.deepEqual(await keys(await withOnly("people")), ["people", "tickets", "waiting", "website"]);
  assert.deepEqual(await keys(await withOnly("hosts")), ["bookings", "events", "hosts", "tickets", "waiting"]);
  assert.deepEqual(await keys(await withOnly("money")), ["bookings", "revenue", "tickets", "waiting"]); // Money's pages hold Bookings
  assert.deepEqual(await keys(await withOnly("staff")), ["staff", "tickets", "waiting"]);
  assert.deepEqual(await keys(await withOnly("platform")), ["sends", "tickets", "waiting"]);
  const o = await join();
  await makeOwner(o);
  assert.deepEqual(await keys(o), ["bookings", "events", "hosts", "people", "revenue", "sends", "staff", "tickets", "waiting", "website"]);
  const mine = (await t.db.select().from(auditLog).where(eq(auditLog.actorId, q.me.id))).filter((a) => a.action === "dashboard.view");
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0]!.data, { blocks: ["tickets", "waiting"], waiting: ["support", "reports", "tickets"] });
  const owns = (await t.db.select().from(auditLog).where(eq(auditLog.actorId, o.me.id))).filter((a) => a.action === "dashboard.view");
  assert.deepEqual((owns[0]!.data as any).blocks.sort(), ["bookings", "events", "hosts", "people", "revenue", "sends", "staff", "tickets", "waiting", "website"]);
});

test("2 people: totals, windows, 30 days and active", async () => {
  const u = await getReader();
  const a = (await dash(u)).people;
  assert.equal(a.days.length, 30);
  assert.equal(a.days[29].day, ist(t.now()));
  assert.equal(a.days[0].day, ist(t.now() - 29 * DAY));
  const ids = [await newUser(onDay(0)), await newUser(onDay(3)), await newUser(onDay(9))];
  await newUser(onDay(1), new Date(t.now() - HOUR)); // deleted: never counts
  const gone = await newUser(onDay(2), new Date(t.now() - HOUR));
  await session(ids[0]!, 0);
  await session(ids[1]!, 3);
  await session(ids[2]!, 20);
  await session(await newUser(onDay(20)), 40);
  await session(gone, 0); // a deleted user's activity
  const b = (await dash(u)).people;
  assert.equal(b.total - a.total, 4); // the three, plus the 40-day-session user
  assert.equal(b.today - a.today, 1);
  assert.equal(b.week - a.week, 2);
  assert.equal(b.prevWeek - a.prevWeek, 1);
  const d = dayDelta(a.days, b.days);
  assert.equal(d[ist(onDay(0).getTime())], 1);
  assert.equal(d[ist(onDay(3).getTime())], 1);
  assert.equal(d[ist(onDay(1).getTime())], 0);
  assert.equal(b.active.day - a.active.day, 1);
  assert.equal(b.active.week - a.active.week, 2);
  assert.equal(b.active.month - a.active.month, 3);
});

test("4 website: visitor-days, views, 7-day limit", async () => {
  const u = await getReader();
  const a = (await dash(u)).website;
  const v = (visitor: string, at: Date) => t.db.insert(visit).values({ id: randomUUID(), at, visitor, path: "/", source: "direct" });
  const w = randomUUID();
  await v(w, new Date(onDay(0).getTime() + 60_000));
  await v(w, new Date(onDay(0).getTime() + 120_000)); // same visitor, same day: one visitor
  await v(w, onDay(2)); // another day: a second visitor-day
  await v(randomUUID(), onDay(8)); // older than 7 days: out
  const b = (await dash(u)).website;
  assert.equal(b.visitors - a.visitors, 2);
  assert.equal(b.views - a.views, 3);
});

test("5 hosts and events", async () => {
  const u = await getReader();
  const a = await dash(u);
  const owner = await newUser(onDay(0));
  const host = async (status: "live" | "archived", verified: boolean, createdAt: Date) =>
    (await t.db.insert(hosts).values({ name: "H", slug: `h-${randomUUID()}`, kind: "venue", city: "Hyderabad", status, ownerId: owner, createdBy: owner, verifiedAt: verified ? new Date(t.now()) : null, createdAt }).returning({ id: hosts.id }))[0]!.id;
  const h1 = await host("live", true, onDay(1));
  const h2 = await host("live", false, onDay(10));
  const h3 = await host("archived", true, onDay(1));
  for (const [uid, h] of [[owner, h1], [owner, h3], [await newUser(onDay(0)), h1], [await newUser(onDay(0)), h2]] as const) await t.db.insert(follows).values({ userId: uid, hostId: h });
  const ev = (status: "draft" | "published" | "cancelled", startsAt: Date | null, publishedAt: Date | null = null) =>
    t.db.insert(events).values({ hostId: h1, slug: `e-${randomUUID()}`, title: "E", status, startsAt, publishedAt, createdBy: owner });
  await ev("published", new Date(t.now() + DAY), onDay(1)); // upcoming, this week
  await ev("published", new Date(t.now() - DAY), onDay(20)); // past: not upcoming, not this week
  await ev("draft", null);
  await ev("cancelled", new Date(t.now() + DAY));
  const b = await dash(u);
  assert.deepEqual(
    [b.hosts.total - a.hosts.total, b.hosts.verified - a.hosts.verified, b.hosts.week - a.hosts.week, b.hosts.follows - a.hosts.follows],
    [2, 1, 1, 3],
  );
  assert.deepEqual(
    [b.events.upcoming - a.events.upcoming, b.events.week - a.events.week, b.events.drafts - a.events.drafts, b.events.cancelled - a.events.cancelled],
    [1, 1, 1, 1],
  );
});

test("6 staff: started and unended grants count once, plus the owner", async () => {
  const u = await getReader();
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  const a = (await dash(u)).staff.active;
  const [p, q, r, s] = [await join(), await join(), await join(), await join()];
  await give(p, "people", "hosts"); // two features, one person
  await give(q, "queues");
  const grant = (user: P, extra: object) => t.db.insert(staffGrants).values({ userId: user.me.id, roleId: t.roles.money, addedBy: user.me.id, addedAt: new Date(t.now() - 3 * DAY), ...extra });
  await grant(r, { startsAt: new Date(t.now() - 2 * DAY), endedAt: new Date(t.now() - DAY) }); // ended
  await grant(s, { startsAt: null }); // not started
  const o = await join();
  await makeOwner(o); // no grant row
  assert.equal((await dash(u)).staff.active - a, 3);
});

test("7 bookings and revenue: this week against the one before, check-in as Analytics counts it", async () => {
  const u = await getReader(); // people, hosts, staff: no Money
  const banker = await join();
  await give(banker, "money");
  assert.equal((await dash(u)).revenue, undefined);
  const a = await dash(u), ar = (await dash(banker)).revenue;
  const owner = await newUser(onDay(0));
  const [h] = await t.db.insert(hosts).values({ name: "H", slug: `h-${randomUUID()}`, kind: "venue", city: "Hyderabad", ownerId: owner, createdBy: owner }).returning({ id: hosts.id });
  const [e] = await t.db.insert(events).values({ hostId: h!.id, slug: `e-${randomUUID()}`, title: "E", status: "published", startsAt: new Date(t.now() - 2 * DAY), createdBy: owner }).returning({ id: events.id });
  const [tt] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", pricePaise: 10_000 }).returning({ id: ticketTypes.id });
  const book = async (k: number, status: "confirmed" | "cancelled" = "confirmed") =>
    (await t.db.insert(bookings).values({ userId: await newUser(onDay(20)), eventId: e!.id, ticketTypeId: tt!.id, quantity: 2, admitted: status === "confirmed" ? 1 : 0, status, qr: randomUUID(), code: randomUUID(), createdAt: onDay(k) }).returning({ id: bookings.id }))[0]!.id;
  const pay = (bookingId: string, k: number, amountPaise: number, status: "paid" | "refunded" | "expired") =>
    t.db.insert(payments).values({ kind: "ticket", userId: owner, hostId: h!.id, eventId: e!.id, ticketTypeId: tt!.id, quantity: 1, unitPricePaise: amountPaise, plan: "5+0", buyerFeeBps: 500, buyerFeePaise: amountPaise / 20, commissionBps: 0, commissionPaise: 0, feeIncluded: false, amountPaise, razorpayOrderId: `order_${randomUUID()}`, status, bookingId, createdAt: onDay(k), updatedAt: onDay(k) });
  await pay(await book(0), 0, 20_000, "paid");
  await pay(await book(6), 6, 40_000, "refunded"); // landed, refunded since: still came in, but no fee kept
  await pay(await book(8), 8, 60_000, "paid"); // the week before
  await pay(await book(2, "cancelled"), 2, 10_000, "expired"); // never landed, and cancelled
  await book(14); // older than both weeks
  const b = await dash(u), br = (await dash(banker)).revenue;
  assert.deepEqual([b.bookings.week - a.bookings.week, b.bookings.prevWeek - a.bookings.prevWeek], [2, 1]);
  assert.deepEqual([br.week - ar.week, br.prevWeek - ar.prevWeek, br.orbitWeek - ar.orbitWeek], [60_000, 60_000, 1_000]);
  const an = (await as(u)("GET", "/galaxy/analytics")).body;
  assert.equal(b.bookings.checkInRate, an.checkIn.rate);
  assert.notEqual(b.bookings.checkInRate, null); // this event's 4 confirmed tickets, 2 in
});


// ---------- series, IST day edges, waiting counts ----------
const banker = async () => (bank ??= await (async () => { const u = await join(); await give(u, "money"); return u; })());
let bank: P | undefined;
let fixture: { owner: string; hostId: string; eventId: string; ttId: string } | undefined;
const fx = async () => (fixture ??= await (async () => {
  const owner = await newUser(onDay(0));
  const [h] = await t.db.insert(hosts).values({ name: "H", slug: `h-${randomUUID()}`, kind: "venue", city: "Hyderabad", ownerId: owner, createdBy: owner }).returning({ id: hosts.id });
  const [e] = await t.db.insert(events).values({ hostId: h!.id, slug: `e-${randomUUID()}`, title: "E", status: "published", startsAt: new Date(t.now() + 5 * DAY), createdBy: owner }).returning({ id: events.id });
  const [tt] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", pricePaise: 10_000 }).returning({ id: ticketTypes.id });
  return { owner, hostId: h!.id, eventId: e!.id, ttId: tt!.id };
})());
const book = async (createdAt: Date, status: "confirmed" | "cancelled" = "confirmed") => {
  const f = await fx();
  await t.db.insert(bookings).values({ userId: await newUser(onDay(20)), eventId: f.eventId, ticketTypeId: f.ttId, quantity: 1, admitted: 0, status, qr: randomUUID(), code: randomUUID(), createdAt });
};
type PayStatus = "created" | "paid" | "refundPending" | "refunded" | "expired" | "failed";
const pay = async (createdAt: Date, amountPaise: number, status: PayStatus = "paid", fee = 0) => {
  const f = await fx();
  return (await t.db.insert(payments).values({ kind: "ticket", userId: f.owner, hostId: f.hostId, eventId: f.eventId, ticketTypeId: f.ttId, quantity: 1, unitPricePaise: amountPaise, plan: "5+0", buyerFeeBps: 500, buyerFeePaise: fee, commissionBps: 0, commissionPaise: 0, feeIncluded: false, amountPaise, razorpayOrderId: `order_${randomUUID()}`, status, createdAt, updatedAt: createdAt }).returning({ id: payments.id }))[0]!.id;
};
const sum = (days: { count: number }[]) => days.reduce((x, d) => x + d.count, 0);
const M = () => midnight(t.now()); // today's IST midnight, as UTC

test("8 each feature opens only its blocks and its waiting counts; tickets for any staff", async () => {
  const only = async (f: string) => { const u = await join(); await give(u, f); return dash(u); };
  const w = async (f: string) => Object.keys((await only(f)).waiting).sort();
  assert.deepEqual(await w("hosts"), ["ownerRequests", "papers", "requests", "tickets", "verifyRequests"]);
  assert.deepEqual(await w("queues"), ["reports", "support", "tickets"]);
  assert.deepEqual(await w("money"), ["payoutAccounts", "payouts", "refundAsks", "refunds", "tickets"]);
  assert.deepEqual(await w("staff"), ["papers", "tickets"]);
  assert.deepEqual(await w("people"), ["tickets"]);
  const people = await only("people");
  assert.ok(people.people.days && people.people.active.days && people.people.active.prevWeek !== undefined);
  assert.equal(people.bookings, undefined);
  assert.equal(people.revenue, undefined);
  const hosts = await only("hosts");
  assert.equal(hosts.bookings.days.length, 30);
  assert.equal(typeof hosts.bookings.today, "number");
  assert.equal(hosts.people, undefined);
  const money = await only("money");
  assert.equal(money.revenue.days.length, 30);
  assert.equal(money.bookings.days.length, 30); // the Bookings page is Money's
  assert.equal(money.people, undefined);
});

test("9 IST day edges: 18:29:59Z and 18:30:00Z fall on different IST days", async () => {
  const u = await getReader(), b = await banker();
  await fx(); // its owner signs up today: before the first read
  const before = await dash(u), beforeR = (await dash(b)).revenue;
  const late = new Date(M() - 1000), mid = new Date(M()); // 18:29:59Z yesterday, IST midnight
  assert.equal(late.toISOString().slice(11, 19), "18:29:59");
  assert.equal(mid.toISOString().slice(11, 19), "18:30:00");
  await book(late);
  await book(mid);
  await pay(late, 1_000);
  await pay(mid, 20_000);
  await newUser(late);
  await newUser(mid);
  const after = await dash(u), afterR = (await dash(b)).revenue;
  const d = (k: "bookings" | "people") => dayDelta(before[k].days, after[k].days);
  const yday = ist(late.getTime()), today = ist(mid.getTime());
  assert.notEqual(yday, today);
  for (const k of ["bookings", "people"] as const) {
    assert.equal(d(k)[yday], 1, k);
    assert.equal(d(k)[today], 1, k);
    assert.equal(after[k].days[28].day, yday);
    assert.equal(after[k].days[29].day, today);
    assert.equal(after[k].today - before[k].today, 1, k); // only the midnight row is today
  }
  const dr = dayDelta(beforeR.days, afterR.days);
  assert.equal(dr[yday], 1_000);
  assert.equal(dr[today], 20_000);
  assert.equal(afterR.today - beforeR.today, 20_000);
});

test("10 series invariants for bookings, revenue and sign-ups over 30 days", async () => {
  const u = await getReader(), b = await banker();
  for (let k = 0; k < 30; k++) {
    for (let i = 0; i <= k % 4; i++) {
      await book(onDay(k));
      await newUser(onDay(k));
    }
    await pay(onDay(k), 1_000 * (k + 1));
  }
  const all = await dash(u), rev = (await dash(b)).revenue;
  const today = ist(t.now());
  for (const s of [all.bookings, all.people, rev]) {
    assert.equal(s.days.length, 30);
    assert.equal(s.days[29].day, today);
    for (let i = 0; i < 30; i++) assert.equal(s.days[i].day, ist(t.now() - (29 - i) * DAY));
    assert.equal(s.today, s.days[29].count);
    assert.equal(s.week, sum(s.days.slice(23)));
    assert.equal(s.prevWeek, sum(s.days.slice(16, 23)));
  }
  assert.ok(all.bookings.week > 0 && rev.prevWeek > 0 && all.people.prevWeek > 0);
  assert.equal(all.people.active.days.length, 30);
  assert.equal(all.people.active.days[29].day, today);
});

test("11 active: prevWeek is IST days -13..-7, days are distinct people a day, deleted and review accounts left out", async () => {
  const u = await getReader();
  const a = (await dash(u)).people.active;
  const p1 = await newUser(onDay(30)), p2 = await newUser(onDay(30)), p3 = await newUser(onDay(30)), p4 = await newUser(onDay(30)), p5 = await newUser(onDay(30));
  await session(p1, 13);
  await session(p1, 7); // the same person twice in the window: one
  await session(p2, 10);
  await t.db.insert(activity).values({ userId: p2, day: ist(t.now() - 10 * DAY), platform: "ios" }); // a second platform, same day: still one
  await session(p3, 6); // this week, not the one before
  await session(p4, 14); // too old
  const gone = await newUser(onDay(30), new Date(t.now() - HOUR));
  await session(gone, 10);
  const taken = new Set((await t.db.select({ r: users.review }).from(users)).map((x) => x.r));
  const free = (["orbit", "launch", "station"] as const).find((r) => !taken.has(r));
  assert.ok(free, "a free review slot");
  const rv = (await t.db.insert(users).values({ createdAt: onDay(30), review: free }).returning({ id: users.id }))[0]!.id;
  await session(rv, 10);
  await session(p5, 10); // a second distinct person on day -10
  const b = (await dash(u)).people.active;
  assert.equal(b.prevWeek! - a.prevWeek!, 3); // p1, p2, p5
  const d = dayDelta(a.days!, b.days!);
  assert.equal(d[ist(t.now() - 10 * DAY)], 2); // p2 (two platforms) and p5
  assert.equal(d[ist(t.now() - 13 * DAY)], 1);
  assert.equal(d[ist(t.now() - 7 * DAY)], 1);
  assert.equal(d[ist(t.now() - 14 * DAY)], 1); // p4 is in the series, not in prevWeek
  assert.equal(b.week - a.week, 1);
});

test("12 revenue: landed payments count, created and failed do not; sums are paise past 2^31", async () => {
  const b = await banker();
  const a = (await dash(b)).revenue;
  const k = 4;
  await pay(onDay(k), 1_500_000_000, "paid", 75_000_000);
  await pay(onDay(k), 1_500_000_000, "refundPending", 75_000_000);
  await pay(onDay(k), 1_500_000_000, "refunded", 75_000_000);
  await pay(onDay(k), 999, "created");
  await pay(onDay(k), 999, "failed");
  await pay(onDay(k), 999, "expired");
  const r = (await dash(b)).revenue;
  assert.equal(r.days[29 - k].count - a.days[29 - k].count, 4_500_000_000);
  assert.equal(r.week - a.week, 4_500_000_000);
  assert.equal(typeof r.week, "number");
  assert.equal(r.orbitWeek - a.orbitWeek, 75_000_000); // fee kept on the paid one only
});

const delta = (a: any, b: any) => Object.fromEntries(Object.keys(b).map((k) => [k, b[k] - a[k]]));
const list = async (u: P, path: string) => (await as(u)("GET", path)).body;

test("13 waiting counts equal their lists", async () => {
  const f = await fx();
  const v = await join();
  await give(v, "queues", "hosts", "money", "staff");
  const sw = async () => (await dash(v)).waiting;
  const a = await sw();
  const user = () => newUser(onDay(20));

  // requests: two open, one declined
  const req = async (status: "open" | "declined") =>
    t.db.insert(eventRequests).values({ userId: await user(), status, host: { name: "H", kind: "venue", city: "Hyderabad", about: null } as any });
  await req("open"); await req("open"); await req("declined");

  // verify asks: one open, one declined, never counted with the requests
  const ask = async (status: "open" | "declined") =>
    t.db.insert(eventRequests).values({ userId: await user(), kind: "verify", hostId: f.hostId, link: "https://a.example.com", status, host: { name: "H", kind: "venue", city: "Hyderabad", about: null } as any });
  await ask("open"); await ask("declined");

  // an Admin's ask to be a host's owner (an offer never counts: hosts/owner.test.ts)
  const to = await user();
  await t.db.insert(eventRequests).values({ userId: to, kind: "owner", hostId: f.hostId, fromUserId: await user(), toUserId: to, why: "left", host: { name: "H", kind: "venue", city: "Hyderabad", about: null } as any });

  // support
  const thread = async (status: "open" | "answered" | "closed") =>
    t.db.insert(supportThreads).values({ userId: await user(), app: "orbit", status, createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });
  await thread("open"); await thread("answered"); await thread("closed");

  // reports: two count; resolved, on a host the viewer is on, and about the viewer don't
  const [mine] = await t.db.insert(hosts).values({ name: "Mine", slug: `h-${randomUUID()}`, kind: "venue", city: "Hyderabad", ownerId: f.owner, createdBy: f.owner }).returning({ id: hosts.id });
  await t.db.insert(teamRoles).values({ hostId: mine!.id, role: "admin", contact: `+91${v.p}`, userId: v.me.id, addedBy: f.owner, addedAt: new Date(t.now() - DAY), acceptedAt: new Date(t.now() - DAY), startedAt: new Date(t.now() - DAY) });
  const rep = async (x: object) => t.db.insert(reports).values({ userId: await user(), reason: "spam", ...x } as any);
  await rep({ hostId: f.hostId });
  await rep({ eventId: f.eventId });
  await rep({ hostId: f.hostId, status: "resolved" });
  await rep({ hostId: mine!.id });
  await rep({ eventId: f.eventId, subjectUserId: v.me.id });
  // a host the viewer is on by their verified phone alone: the seat names no account
  const [byContact] = await t.db.insert(hosts).values({ name: "Contact", slug: `h-${randomUUID()}`, kind: "venue", city: "Hyderabad", ownerId: f.owner, createdBy: f.owner }).returning({ id: hosts.id });
  await t.db.insert(teamRoles).values({ hostId: byContact!.id, role: "admin", contact: `+91${v.p}`, userId: null, addedBy: f.owner, addedAt: new Date(t.now() - DAY), startedAt: new Date(t.now() - DAY) });
  await rep({ hostId: byContact!.id });

  // refunds
  const payId = await pay(onDay(1), 5_000);
  const refund = (status: "requested" | "processed" | "failed") =>
    t.db.insert(refunds).values({ paymentId: payId, razorpayPaymentId: `pay_${randomUUID()}`, amountPaise: 100, reason: "r", kind: "staff", status, createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });
  await refund("failed"); await refund("failed"); await refund("requested"); await refund("processed");

  // payouts and accounts
  const paidOut = (status: "requested" | "paid" | "cancelled", n: number) =>
    t.db.insert(payouts).values({ hostId: f.hostId, amountPaise: 100, status, utr: status === "paid" ? `UTR${randomUUID().slice(0, 10).toUpperCase()}` : null, by: f.owner, at: new Date(t.now()), createdAt: new Date(t.now()) }).then(() => n);
  await paidOut("requested", 1); await paidOut("requested", 2); await paidOut("paid", 0); await paidOut("cancelled", 0);
  const account = async (state: "checking" | "verified") => {
    const [h] = await t.db.insert(hosts).values({ name: "A", slug: `h-${randomUUID()}`, kind: "venue", city: "Hyderabad", ownerId: f.owner, createdBy: f.owner }).returning({ id: hosts.id });
    await t.db.insert(payoutAccounts).values({ hostId: h!.id, kind: "upi", holder: "H", upi: "h@upi", bankName: "UPI", last4: "h@upi".slice(-4), state, createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });
  };
  await account("checking"); await account("checking"); await account("verified");

  // papers: staff and host documents, signed, voided and waiting
  const doc = async (audience: "staff" | "host") =>
    (await t.db.insert(documents).values({ slug: `d-${randomUUID()}`, audience, title: "D", version: 1, body: "b", publishedAt: new Date(t.now()), createdBy: f.owner }).returning({ id: documents.id }))[0]!.id;
  const sig = async (documentId: string, x: object = {}) =>
    t.db.insert(signatures).values({ documentId, userId: await user(), body: "b", bodySha256: "x", requestedBy: f.owner, requestedAt: new Date(t.now()), ...x });
  const signed = { signedAt: new Date(t.now()), typedName: "N", phone: "+910000000000", ip: "1.1.1.1", pdfKey: "k" };
  const sd = await doc("staff"), hd = await doc("host");
  await sig(sd); await sig(sd); await sig(sd, signed); await sig(sd, { voidedAt: new Date(t.now()), voidedBy: f.owner });
  await sig(hd);

  // tickets: mine and not done, against done, parked, dropped and someone else's
  await t.db.insert(pmTracks).values({ key: "TQ", name: "TQ" }).onConflictDoNothing();
  const ticket = (status: "NEXT" | "IN_PROGRESS" | "DONE" | "PARKED" | "DROPPED", assigneeId: string | null) =>
    t.db.insert(pmTasks).values({ key: `TQ${randomUUID().slice(0, 8)}`, trackKey: "TQ", title: "T", status, assigneeId });
  await ticket("NEXT", v.me.id); await ticket("IN_PROGRESS", v.me.id);
  await ticket("DONE", v.me.id); await ticket("PARKED", v.me.id); await ticket("DROPPED", v.me.id); await ticket("NEXT", f.owner);

  const b = await sw();
  const d = delta(a, b);
  assert.deepEqual(d, { requests: 2, verifyRequests: 1, ownerRequests: 1, support: 1, reports: 2, refunds: 2, refundAsks: 0, payouts: 2, payoutAccounts: 2, tickets: 2, papers: 3 });

  // and each against its own list
  assert.equal(b.requests, (await list(v, "/galaxy/event-requests")).total);
  assert.equal(b.verifyRequests, (await list(v, "/galaxy/event-requests?kind=verify")).total);
  assert.equal(b.ownerRequests, (await list(v, "/galaxy/event-requests?kind=owner")).total);
  assert.equal(b.support, (await list(v, "/galaxy/support")).threads.length);
  assert.equal(b.reports, (await list(v, "/galaxy/reports")).reports.length);
  assert.equal(b.refunds, (await list(v, "/galaxy/money/refunds")).failed.length);
  assert.equal(b.payouts, (await list(v, "/galaxy/money/payouts")).payouts.filter((x: any) => x.status === "requested").length);
  assert.equal(b.payoutAccounts, (await list(v, "/galaxy/money/payout-accounts")).filter((x: any) => x.state === "checking").length);
  assert.equal(b.papers, (await list(v, "/galaxy/documents")).documents.reduce((n: number, x: any) => n + x.waiting, 0));
  assert.equal(b.tickets, (await list(v, "/galaxy/pm/board")).tasks.filter((x: any) => x.assignee?.id === v.me.id && !["DONE", "PARKED", "DROPPED"].includes(x.status)).length);

  // a Staff-only viewer's papers are the staff documents alone, as their own list
  const s = await join();
  await give(s, "staff");
  const sp = (await dash(s)).waiting.papers;
  assert.equal(sp, (await list(s, "/galaxy/documents")).documents.reduce((n: number, x: any) => n + x.waiting, 0));
  assert.ok(sp < b.papers);
});

test("14 orbitWeek: paid this week only; week and days keep refunded and refundPending amounts", async () => {
  const b = await banker();
  const a = (await dash(b)).revenue;
  await pay(onDay(1), 10_000, "refunded", 300);
  await pay(onDay(2), 20_000, "refundPending", 200);
  await pay(onDay(3), 40_000, "paid", 100);
  await pay(onDay(8), 80_000, "paid", 500); // the week before
  const r = (await dash(b)).revenue;
  assert.equal(r.orbitWeek - a.orbitWeek, 100);
  assert.equal(r.week - a.week, 70_000);
  assert.equal(r.prevWeek - a.prevWeek, 80_000);
  const d = dayDelta(a.days, r.days);
  assert.equal(d[ist(onDay(1).getTime())], 10_000);
  assert.equal(d[ist(onDay(2).getTime())], 20_000);
});

test("15 people.active.days is Analytics' active a day", async () => {
  const u = await getReader();
  const p = await newUser(onDay(30));
  await session(p, 3);
  await session(p, 12);
  const dd = (await dash(u)).people.active.days;
  const an = (await as(u)("GET", "/galaxy/analytics")).body.days;
  assert.deepEqual(dd, an.map((x: any) => ({ day: x.day, count: x.active })));
});

test("16 papers by audience: a Hosts-only viewer counts host documents alone", async () => {
  const f = await fx();
  const h = await join();
  await give(h, "hosts");
  const a = (await dash(h)).waiting.papers;
  const doc = async (audience: "staff" | "host") =>
    (await t.db.insert(documents).values({ slug: `d-${randomUUID()}`, audience, title: "D", version: 1, body: "b", publishedAt: new Date(t.now()), createdBy: f.owner }).returning({ id: documents.id }))[0]!.id;
  const sig = async (documentId: string) =>
    t.db.insert(signatures).values({ documentId, userId: await newUser(onDay(20)), body: "b", bodySha256: "x", requestedBy: f.owner, requestedAt: new Date(t.now()) });
  await sig(await doc("host"));
  await sig(await doc("staff"));
  await sig(await doc("staff"));
  const b = (await dash(h)).waiting.papers;
  assert.equal(b - a, 1);
  const docs = (await list(h, "/galaxy/documents")).documents;
  assert.ok(docs.every((x: any) => x.audience === "host"));
  assert.equal(b, docs.reduce((n: number, x: any) => n + x.waiting, 0));
});

// ---------- Content and Company: sends, tickets, invites ----------

test("17 sends: platform only; email and push tried by IST day, failed tried but not delivered", async () => {
  const p = await join();
  await give(p, "platform");
  assert.equal((await dash(await getReader())).sends, undefined); // people, hosts, staff: no Platform
  const a = (await dash(p)).sends;
  assert.equal(a.days.length, 30);
  assert.equal(a.days[29].day, ist(t.now()));
  type St = "queued" | "held" | "sending" | "sent" | "delivered" | "failed" | "dropped" | "skipped";
  const send = (createdAt: Date, status: St, channel: "email" | "push" | "inbox" = "email") =>
    t.db.insert(deliveries).values({ kind: "accountLifted", channel, target: channel === "email" ? "x@example.com" : "", dedupeKey: randomUUID(), payload: {}, status, runAt: createdAt, createdAt });
  const late = new Date(M() - 1000), mid = new Date(M()); // 18:29:59Z yesterday, IST midnight
  await send(late, "sent");
  await send(mid, "delivered");
  await send(mid, "failed", "push");
  await send(mid, "sent", "push");
  for (const st of ["queued", "held", "sending", "dropped", "skipped"] as const) await send(mid, st);
  await send(mid, "skipped", "inbox");
  await send(onDay(9), "sent"); // the week before
  await send(onDay(31), "sent"); // older than 30 days
  const b = (await dash(p)).sends;
  const d = dayDelta(a.days, b.days), dd = dayDelta(a.delivered.days, b.delivered.days);
  const yday = ist(late.getTime()), today = ist(mid.getTime());
  assert.deepEqual([d[yday], d[today], dd[yday], dd[today]], [1, 3, 1, 2]);
  assert.deepEqual([b.today - a.today, b.week - a.week, b.prevWeek - a.prevWeek, b.delivered.week - a.delivered.week], [3, 4, 1, 3]);
  assert.equal(sum(b.days.slice(23)), b.week);
  assert.equal(sum(b.delivered.days.slice(23)), b.delivered.week);
  assert.ok(b.days.every((x: any, i: number) => b.delivered.days[i].count <= x.count && b.delivered.days[i].day === x.day));
});

test("18 tickets: any staff; open now, opened and closed a day from the board's own log", async () => {
  const u = await join();
  await give(u, "queues");
  const a = (await dash(u)).tickets;
  assert.deepEqual([a.opened.length, a.closed.length, a.closed[29].day], [30, 30, ist(t.now())]);
  await t.db.insert(pmTracks).values({ key: "TK", name: "TK" }).onConflictDoNothing();
  const actor = { label: "Test", userId: u.me.id };
  const save = (key: string, f: object) => upsertTask(t.db, { key, ...f } as any, actor, t.now());
  const k = () => `TK${randomUUID().slice(0, 8)}`;
  const [x, y, z, w] = [k(), k(), k(), k()];
  await save(x, { track: "TK", title: "X", status: "NEXT" });
  await save(x, { status: "IN_PROGRESS" });
  await save(x, { status: "DONE", priority: "high" }); // a close, with another change logged alongside
  await save(x, { status: "DROPPED" }); // closed to closed: not a close
  await save(x, { status: "NEXT" }); // reopened
  await save(x, { status: "PARKED" }); // closed again: counts again
  await save(y, { track: "TK", title: "Y", status: "DONE" }); // made closed: opened, never closed
  await save(z, { track: "TK", title: "Z", status: "BLOCKED" });
  await save(z, { title: "Z2" }); // not a status change
  await save(w, { track: "TK", title: "W", status: "PLANNED" });
  const b = (await dash(u)).tickets;
  const today = ist(t.now());
  assert.equal(b.open - a.open, 2); // z, w
  assert.equal(dayDelta(a.opened, b.opened)[today], 4);
  assert.equal(dayDelta(a.closed, b.closed)[today], 2);
  // a close at 18:29:59Z yesterday and one at IST midnight land on different days
  const late = new Date(M() - 1000), mid = new Date(M());
  const c = (await dash(u)).tickets;
  await upsertTask(t.db, { key: z, status: "DONE" } as any, actor, late.getTime());
  await upsertTask(t.db, { key: w, status: "DROPPED" } as any, actor, mid.getTime());
  const e = (await dash(u)).tickets;
  const dc = dayDelta(c.closed, e.closed);
  assert.deepEqual([dc[ist(late.getTime())], dc[ist(mid.getTime())]], [1, 1]);
  assert.equal(e.open - c.open, -2);
  // opened at the same edge
  const [o1, o2] = [k(), k()];
  await upsertTask(t.db, { key: o1, track: "TK", title: "O1", status: "NEXT" } as any, actor, late.getTime());
  await upsertTask(t.db, { key: o2, track: "TK", title: "O2", status: "NEXT" } as any, actor, mid.getTime());
  const f = (await dash(u)).tickets;
  const dop = dayDelta(e.opened, f.opened);
  assert.deepEqual([dop[ist(late.getTime())], dop[ist(mid.getTime())]], [1, 1]);
  // The known gap (ponytail in dashboard.ts): a note worded as a close counts as one.
  await addNote(t.db, actor, "NEXT → DONE", o1, t.now());
  await addNote(t.db, actor, "looks done to me", o1, t.now());
  assert.equal(dayDelta(f.closed, (await dash(u)).tickets.closed)[today], 1);
});

test("19 staff.invites: Staff only; open as the invite list has it, lapsed, ended and signed left out", async () => {
  const s = await join();
  await give(s, "staff");
  assert.equal((await dash(await withFeature("people"))).staff, undefined);
  const a = (await dash(s)).staff.invites;
  const inv = (invitedAt: number, extra: object = {}) =>
    t.db.insert(staffInvites).values({ contact: `${randomUUID()}@example.com`, roleIds: [t.roles.people], papers: [], reason: "r", invitedBy: s.me.id, invitedAt: new Date(invitedAt), ...extra });
  await inv(t.now() - DAY); // open
  await inv(t.now() - 14 * DAY + 1000, { acceptedAt: new Date(t.now() - HOUR) }); // accepted, a second from lapsing: open
  await inv(t.now() - 14 * DAY); // lapsed
  await inv(t.now() - DAY, { endedAt: new Date(t.now()), endedBy: s.me.id, endReason: "withdrawn" });
  await inv(t.now() - DAY, { userId: s.me.id, acceptedAt: new Date(t.now() - HOUR), signedAt: new Date(t.now()) });
  assert.equal((await dash(s)).staff.invites - a, 2);
});
const withFeature = async (f: string) => { const u = await join(); await give(u, f); return u; };

test("20 the 30-day window starts at IST midnight 29 days back, for sends and tickets", async () => {
  const u = await join();
  await give(u, "platform");
  const start = M() - 29 * DAY, before = new Date(start - 1000), first = new Date(start);
  const a = await dash(u);
  const send = (createdAt: Date) =>
    t.db.insert(deliveries).values({ kind: "accountLifted", channel: "email", target: "x@example.com", dedupeKey: randomUUID(), payload: {}, status: "sent", runAt: createdAt, createdAt });
  await send(before);
  await send(first);
  await t.db.insert(pmTracks).values({ key: "TW", name: "TW" }).onConflictDoNothing();
  const actor = { label: "Test", userId: u.me.id };
  for (const [i, at] of [before, first].entries()) {
    const key = `TW${randomUUID().slice(0, 8)}`;
    await upsertTask(t.db, { key, track: "TW", title: `W${i}`, status: "NEXT" } as any, actor, at.getTime());
    await upsertTask(t.db, { key, status: "DONE" } as any, actor, at.getTime());
  }
  const b = await dash(u);
  assert.equal(b.sends.days[0].day, ist(start));
  for (const [x, y] of [[a.sends.days, b.sends.days], [a.tickets.opened, b.tickets.opened], [a.tickets.closed, b.tickets.closed]]) {
    assert.equal(y[0].count - x[0].count, 1); // the row at 00:00 IST, not the one a second before
    assert.equal(sum(y) - sum(x), 1);
  }
});
