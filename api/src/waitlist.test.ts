import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { MAX_WAITLISTS, type MyWaitlist, NO_REACH, WAITLIST_CAP } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { testApp } from "./testkit.ts";
import { bookings, deliveries, emailSuppressions, events, eventWaitlist, hosts, inboxItems, payments, staffGrants, ticketTypes, users } from "./db/schema.ts";
import type { Notify } from "./http.ts";
import { razorpay, type RzRefund } from "./payments/razorpay.ts";
import { sweepWaitlist } from "./waitlist.ts";

// The waitlist for full events (plan NB26): joining, leaving, the refusals and caps, how the alert would reach you, and
// account deletion (WL1); the sweep's alert, once per freeing and once a day, for every way a seat frees (WL2).
// Razorpay is a fake fetch that takes refunds, for the paid ways (as in payments/refund-requests.test.ts).

const refunded: RzRefund[] = [];
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  let m = path.match(/^\/payments\/([^/]+)\/refunds$/);
  if (m) return json({ items: refunded.filter((r) => r.payment_id === m![1]) });
  m = path.match(/^\/payments\/([^/]+)\/refund$/);
  if (m && init?.method === "POST") {
    const r: RzRefund = { id: `rfnd_${refunded.length + 1}`, payment_id: m[1]!, amount: body.amount, status: "pending", receipt: body.receipt, notes: body.notes };
    refunded.push(r);
    return json(r);
  }
  return json({ error: { code: "NOT_FOUND" } }, 404);
}) as typeof fetch;

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: razorpay({ keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests", fetch: fakeFetch }) })));
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(7_300_000 + ++n * 19).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);

let hn = 0;
const hostOf = new Map<string, string>();
// A published event on a host `u` runs (each gets one: a person can only start so many), straight in the tables: one
// free ticket type of `quantity` seats, starting in `startIn`, two hours long. A paused host takes its own (`own`).
const event = async (u: P, o: { quantity?: number | null; startIn?: number; set?: Partial<typeof events.$inferInsert>; tier?: Partial<typeof ticketTypes.$inferInsert>; own?: boolean } = {}) => {
  let hostId = o.own ? undefined : hostOf.get(u.me.id);
  if (!hostId) {
    const h = await as(u)("POST", "/hosts", { name: `Wait Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" });
    assert.equal(h.status, 201, JSON.stringify(h.body));
    hostId = h.body.id as string;
    if (!o.own) hostOf.set(u.me.id, hostId);
  }
  const start = t.now() + (o.startIn ?? 10 * DAY);
  const [e] = await t.db
    .insert(events)
    .values({ hostId, slug: `wait-${randomUUID()}`, title: "Open Mic Night", status: "published", publishedAt: new Date(t.now() - DAY), startsAt: new Date(start), endsAt: new Date(start + 2 * HOUR), createdBy: u.me.id, ...o.set })
    .returning();
  const [tier] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", quantity: o.quantity === undefined ? 2 : o.quantity, ...o.tier }).returning();
  return { id: e!.id, slug: e!.slug, hostId, tier: tier!.id };
};
type E = Awaited<ReturnType<typeof event>>;
// A confirmed booking of `quantity` seats, someone else's unless `u` is given.
const seat = async (e: E, quantity = 2, o: { u?: P; tier?: string } = {}) => {
  const userId = o.u?.me.id ?? (await t.db.insert(users).values({}).returning({ id: users.id }))[0]!.id;
  return (await t.db.insert(bookings).values({ userId, eventId: e.id, ticketTypeId: o.tier ?? e.tier, quantity, qr: randomUUID(), code: randomUUID() }).returning())[0]!;
};
// A sold-out event: two seats, both taken.
const full = async (u: P, o: Parameters<typeof event>[1] = {}) => {
  const e = await event(u, o);
  await seat(e);
  return e;
};
const put = (u: P, e: { id: string }, quantity = 1) => as(u)("PUT", `/me/waitlist/${e.id}`, { quantity });
const mine = async (u: P) => ((await as(u)("GET", "/me/waitlist")).body as MyWaitlist).spots;
const rowsOf = (e: { id: string }) => t.db.select().from(eventWaitlist).where(eq(eventWaitlist.eventId, e.id));
const refused = async (r: Promise<{ status: number; body: any }>, status: number, error: string) => {
  const got = await r;
  assert.deepEqual([got.status, got.body?.error], [status, error], JSON.stringify(got.body));
  return got.body as { message: string };
};

test("join, join again with a new count (200, one row), leave twice (204 both), and only your own rows", async () => {
  const host = await join(), a = await join(), b = await join();
  const e = await full(host);
  const first = await put(a, e, 2);
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal(first.body.quantity, 2);
  t.tick(60_000);
  const again = await put(a, e, 4);
  assert.equal(again.status, 200);
  assert.equal(again.body.quantity, 4);
  assert.equal((await rowsOf(e)).length, 1);
  assert.equal((await put(b, e, 1)).status, 201);
  const spots = await mine(a);
  assert.deepEqual(spots.map((s) => [s.eventId, s.quantity, s.alertedAt]), [[e.id, 4, null]]);
  assert.equal(Date.parse(spots[0]!.joinedAt), t.now() - 60_000); // joining again keeps the first time
  assert.equal((await rowsOf(e)).length, 2);

  assert.equal((await as(a)("DELETE", `/me/waitlist/${e.id}`)).status, 204);
  assert.equal((await as(a)("DELETE", `/me/waitlist/${e.id}`)).status, 204);
  assert.equal((await as(a)("DELETE", "/me/waitlist/nope")).status, 204);
  assert.deepEqual(await mine(a), []);
  assert.deepEqual((await mine(b)).map((s) => s.eventId), [e.id]); // b's stays
  assert.equal((await t.call("GET", "/me/waitlist")).status, 401);
  assert.equal((await t.call("PUT", `/me/waitlist/${e.id}`, { quantity: 1 })).status, 401);
});

test("refusals: notFound, cancelled, ended, closed, notFull, booked, badCount", async () => {
  const host = await join(), a = await join();
  await refused(put(a, { id: "nope" }), 404, "notFound");
  await refused(put(a, { id: randomUUID() }), 404, "notFound");
  // Not one you can open: a draft, or a paused host's.
  await refused(put(a, await full(host, { set: { status: "draft" } })), 404, "notFound");
  const paused = await full(await join(), { own: true });
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, paused.hostId));
  await refused(put(a, paused), 404, "notFound");

  await refused(put(a, await full(host, { set: { status: "cancelled", cancelledAt: new Date(t.now()) } })), 409, "cancelled");
  await refused(put(a, await full(host, { startIn: -HOUR })), 409, "ended"); // started, not yet over
  await refused(put(a, await full(host, { startIn: 0 })), 409, "ended"); // from the start
  await refused(put(a, await full(host, { tier: { salesEndAt: new Date(t.now()) } })), 409, "closed");

  // Seats on sale: book instead. A type with no limit always has one.
  const open = await event(host);
  await seat(open, 1);
  assert.equal((await refused(put(a, open), 409, "notFull")).message, "Tickets are on sale. Book now.");
  await refused(put(a, await event(host, { quantity: null })), 409, "notFull");
  // Nothing on sale yet isn't sold out.
  await refused(put(a, await full(host, { tier: { salesStartAt: new Date(t.now() + DAY) } })), 409, "notFull");

  // You hold a ticket for it, of any type.
  const mineToo = await event(host);
  await seat(mineToo, 1, { u: a });
  await seat(mineToo, 1);
  assert.equal((await refused(put(a, mineToo), 409, "booked")).message, "You already have a ticket");
  await t.db.update(bookings).set({ status: "cancelled" }).where(and(eq(bookings.eventId, mineToo.id), eq(bookings.userId, a.me.id)));
  await seat(mineToo, 1);
  assert.equal((await put(a, mineToo)).status, 201); // cancelled since: theirs no more

  // 1 to 10; only 1 on an 18+ or 21+ event.
  const e = await full(host);
  for (const q of [0, -1, 11]) await refused(put(a, e, q), 400, "badCount");
  assert.equal((await as(a)("PUT", `/me/waitlist/${e.id}`, { quantity: 1.5 })).status, 400);
  assert.equal((await as(a)("PUT", `/me/waitlist/${e.id}`, {})).status, 400);
  assert.equal((await put(a, e, 10)).status, 201);
  for (const minAge of [18, 21] as const) {
    const aged = await full(host, { set: { minAge } });
    await refused(put(a, aged, 2), 400, "badCount");
    assert.equal((await put(a, aged, 1)).status, 201);
  }
  // Sold out on sale while another type hasn't opened yet: it can be joined.
  const later = await full(host);
  await t.db.insert(ticketTypes).values({ eventId: later.id, name: "Late", quantity: 10, salesStartAt: new Date(t.now() + DAY) });
  assert.equal((await put(await join(), later)).status, 201);
});

test("caps: 5 open waitlists a person (joining again doesn't count), 1,000 people an event", async () => {
  const host = await join(), a = await join();
  const es: E[] = [];
  for (let i = 0; i < MAX_WAITLISTS; i++) {
    es.push(await full(host));
    assert.equal((await put(a, es[i]!)).status, 201);
  }
  const sixth = await full(host);
  assert.equal((await refused(put(a, sixth), 409, "tooOften")).message, "You're on 5 waitlists already. Leave one first.");
  assert.equal((await put(a, es[0]!, 3)).status, 200); // a change, not a sixth
  // One that has started (or was cancelled) isn't open any more, though its row waits for the sweep.
  await t.db.update(events).set({ startsAt: new Date(t.now() - HOUR) }).where(eq(events.id, es[1]!.id));
  assert.equal((await put(a, sixth)).status, 201);
  const seventh = await full(host);
  await refused(put(a, seventh), 409, "tooOften");
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, es[2]!.id));
  assert.equal((await put(a, seventh)).status, 201);
  // Leaving makes room.
  const eighth = await full(host);
  await refused(put(a, eighth), 409, "tooOften");
  assert.equal((await as(a)("DELETE", `/me/waitlist/${seventh.id}`)).status, 204);
  assert.equal((await put(a, eighth)).status, 201);

  const e = await full(host);
  const fill = await t.db.insert(users).values(Array.from({ length: WAITLIST_CAP }, () => ({}))).returning({ id: users.id });
  await t.db.insert(eventWaitlist).values(fill.map((u) => ({ userId: u.id, eventId: e.id, quantity: 1 })));
  const b = await join();
  assert.equal((await refused(put(b, e), 409, "full")).message, "This waitlist is full.");
  // Someone already on it can still change their count at 1,000.
  await t.db.delete(eventWaitlist).where(eq(eventWaitlist.userId, fill[0]!.id));
  assert.equal((await put(b, e, 2)).status, 201);
  assert.equal((await put(b, e, 3)).status, 200);
});

test("reach: push with a live device and push on, else a proved email that hasn't bounced, else null", async () => {
  const host = await join(), a = await join();
  const e = await full(host);
  const reach = async (u: P) => {
    const r = await put(u, e);
    assert.ok(r.status === 200 || r.status === 201, JSON.stringify(r.body));
    return r.body.reach;
  };
  assert.equal(await reach(a), null); // signed up by phone: no device, no email
  assert.equal(NO_REACH, "We can't reach you yet. Add an email in Account.");
  await t.db.update(users).set({ email: `wait${n}@example.com` }).where(eq(users.id, a.me.id));
  assert.equal(await reach(a), null); // not proved
  await t.db.update(users).set({ emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, a.me.id));
  assert.equal(await reach(a), "email");
  await t.db.insert(emailSuppressions).values({ address: `wait${n}@example.com`, reason: "bounce", at: new Date(t.now()) });
  assert.equal(await reach(a), null);
  assert.equal((await as(a)("PUT", "/me/push-device", { app: "orbit", platform: "ios", env: "sandbox", token: `wl-${n}` })).status, 204);
  assert.equal(await reach(a), "push");
  // Push off, for everything or for tickets: the push can't land.
  assert.equal((await as(a)("PUT", "/me/notification-settings", { switches: { "push.tickets": false } })).status, 200);
  assert.equal(await reach(a), null);
  await t.db.delete(emailSuppressions);
  assert.equal(await reach(a), "email");
  assert.equal((await as(a)("PUT", "/me/notification-settings", { push: false, switches: { "push.tickets": true } })).status, 200);
  assert.equal(await reach(a), "email");
  assert.equal((await as(a)("PUT", "/me/notification-settings", { push: true })).status, 200);
  assert.equal(await reach(a), "push");
  // A device on another app isn't one the alert goes to.
  const b = await join();
  assert.equal((await as(b)("PUT", "/me/push-device", { app: "launch", platform: "ios", env: "sandbox", token: `wl-l-${n}` })).status, 204);
  assert.equal(await reach(b), null);
});

test("account deletion takes them off every waitlist", async () => {
  const host = await join(), a = await join(), b = await join();
  const e1 = await full(host), e2 = await full(host);
  for (const e of [e1, e2]) {
    assert.equal((await put(a, e)).status, 201);
    assert.equal((await put(b, e)).status, 201);
  }
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now() - 31 * DAY), deletionDueAt: new Date(t.now() - DAY) }).where(eq(users.id, a.me.id));
  await runDeletions(t.db, t.notify, t.now());
  assert.equal((await t.db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, a.me.id))).length, 0);
  assert.deepEqual((await t.db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, b.me.id))).map((r) => r.eventId).sort(), [e1.id, e2.id].sort());
});

// ---------- The sweep (WL2) ----------

const IST = 330 * 60_000, MIN = 60_000;
const sweep = (notify: Notify = t.notify) => sweepWaitlist(t.db, notify, t.now());
// How many seats-free alerts `u` has had.
const heard = (u: P) => t.notices.filter((x) => x.kind === "waitlistSeatsFree" && "userId" in x.to && x.to.userId === u.me.id).length;
// `k` new people on `e`'s waitlist.
const waiting = async (e: E, k = 2) => {
  const ws: P[] = [];
  for (let i = 0; i < k; i++) {
    const w = await join();
    assert.equal((await put(w, e)).status, 201);
    ws.push(w);
  }
  return ws;
};
// Seats taken, then freed by `free`: nobody hears while it's full, then each hears once, however often it sweeps.
const frees = async (what: string, ws: P[], free: () => Promise<unknown>) => {
  await sweep();
  for (const w of ws) assert.equal(heard(w), 0, `${what}: full`);
  await free();
  await sweep();
  await sweep();
  for (const w of ws) assert.equal(heard(w), 1, what);
};
// A paid ticket of `u`'s (2 at ₹1,200, 3+2 on top), as settling leaves it: the booking and its paid payment.
let pn = 0;
const paid = async (e: E, u: P) => {
  const b = await seat(e, 2, { u });
  const [p] = await t.db
    .insert(payments)
    .values({
      kind: "ticket", userId: u.me.id, hostId: e.hostId, eventId: e.id, ticketTypeId: e.tier, quantity: 2, unitPricePaise: 120_000, plan: "3+2", buyerFeeBps: 300, buyerFeePaise: 7_200,
      commissionBps: 200, commissionPaise: 4_800, feeIncluded: false, amountPaise: 247_200, razorpayOrderId: `order_wl_${++pn}`, razorpayPaymentId: `pay_wl_${pn}`, status: "paid",
      bookingId: b.id, createdAt: new Date(t.now()), updatedAt: new Date(t.now()),
    })
    .returning();
  return { b, p: p! };
};
const PAID = { tier: { pricePaise: 120_000 } };
// Noon in India, so a test's ticks stay inside one India day until it turns one on purpose.
const noon = () => t.tick(((12 * HOUR - ((t.now() + IST) % DAY)) + DAY) % DAY);

test("each way a seat frees, and a host's new seats, alerts everyone waiting once", async () => {
  noon();
  const host = await join(), staff = await join();
  await t.db.insert(staffGrants).values({ userId: staff.me.id, roleId: t.roles.money, addedBy: staff.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });

  // The holder cancels their free ticket.
  let holder = await join();
  let e = await event(host);
  const free = await seat(e, 2, { u: holder });
  await frees("holder's cancel", await waiting(e), async () => assert.equal((await as(holder)("POST", `/me/tickets/${free.id}/cancel`)).status, 200));

  // The host approves a refund ask.
  holder = await join();
  e = await event(host, PAID);
  const asked = await paid(e, holder);
  await frees("refund ask approved", await waiting(e), async () => {
    assert.equal((await as(holder)("POST", `/me/tickets/${asked.b.id}/refund-request`, { reason: "I can't make it that day" })).status, 201);
    const [ask] = (await as(host)("GET", `/hosts/${e.hostId}/refund-requests`)).body as { id: string; bookingId: string }[];
    const r = await as(host)("POST", `/hosts/${e.hostId}/refund-requests/${ask!.id}/approve`, {});
    assert.equal(r.status, 200, JSON.stringify(r.body));
  });

  // Staff refund everything left on the payment.
  holder = await join();
  e = await event(host, PAID);
  const all = await paid(e, holder);
  await frees("staff refund of everything", await waiting(e), async () => {
    const r = await as(staff)("POST", `/galaxy/money/payments/${all.p.id}/refund`, { amountPaise: all.p.amountPaise, reason: "Seat was broken" });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  });

  // Staff cancel the booking.
  holder = await join();
  e = await event(host);
  const cancel = await seat(e, 2, { u: holder });
  await frees("staff booking cancel", await waiting(e), async () =>
    assert.equal((await as(staff)("POST", `/galaxy/bookings/${cancel.id}/cancel`, { reason: "Asked us to" })).status, 200));

  // The holder's account is deleted.
  holder = await join();
  e = await event(host);
  await seat(e, 2, { u: holder });
  await frees("account deletion", await waiting(e), async () => {
    await t.db.update(users).set({ deletionRequestedAt: new Date(t.now() - 31 * DAY), deletionDueAt: new Date(t.now() - MIN) }).where(eq(users.id, holder.me.id));
    await runDeletions(t.db, t.notify, t.now());
  });

  // The host adds seats, or a ticket type on sale.
  e = await full(host);
  await frees("host adds seats", await waiting(e), async () => assert.equal((await as(host)("PATCH", `/events/${e.id}/tickets/${e.tier}`, { quantity: 3 })).status, 200));
  e = await full(host);
  await frees("host adds a ticket type", await waiting(e), async () =>
    assert.equal((await as(host)("POST", `/events/${e.id}/tickets`, { name: "Balcony", pricePaise: 0, quantity: 5 })).status, 201));
  // One that isn't on sale yet frees nothing until it opens.
  e = await full(host);
  const [w] = await waiting(e, 1);
  assert.equal((await as(host)("POST", `/events/${e.id}/tickets`, { name: "Late", pricePaise: 0, quantity: 5, salesStartAt: new Date(t.now() + HOUR).toISOString() })).status, 201);
  await sweep();
  assert.equal(heard(w!), 0);
  t.tick(HOUR);
  await sweep();
  assert.equal(heard(w!), 1);
});

test("two sweeps at once send one alert each; one failing alert never stops the rest", async () => {
  noon();
  const host = await join();
  const e = await full(host);
  const ws = await waiting(e, 3);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, e.id));
  await Promise.all([sweep(), sweep(), sweep()]);
  for (const w of ws) {
    assert.equal(heard(w), 1);
    assert.equal((await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, w.me.id), eq(inboxItems.kind, "waitlistSeatsFree")))).length, 1);
  }

  const e2 = await full(host);
  const [bad, ok1, ok2] = await waiting(e2, 3);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, e2.id));
  const quiet = console.error;
  console.error = () => {};
  try {
    await sweep(async (x, tx) => {
      if ("userId" in x.to && x.to.userId === bad!.me.id) throw new Error("no notice");
      await t.notify(x, tx);
    });
  } finally {
    console.error = quiet;
  }
  assert.deepEqual([heard(ok1!), heard(ok2!)], [1, 1]);
  const [row] = await t.db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, bad!.me.id));
  assert.deepEqual([row!.armed, row!.alertedAt], [true, null]); // undone with its alert: tried again next minute
  await sweep();
  assert.deepEqual([heard(bad!), heard(ok1!), heard(ok2!)], [1, 1, 1]);
});

test("one alert a day per event, and again only once it was full again; seats staying free never re-alert", async () => {
  noon();
  const host = await join();
  const e = await event(host);
  const taken = await seat(e, 2);
  const [w] = await waiting(e, 1);
  const rowOf = async () => (await t.db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, w!.me.id)))[0]!;
  const freeIt = () => t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, taken.id));
  const fillIt = () => t.db.update(bookings).set({ status: "confirmed" }).where(eq(bookings.id, taken.id));

  await freeIt();
  await sweep();
  assert.equal(heard(w!), 1);
  assert.deepEqual([(await rowOf()).armed, (await rowOf()).alertedAt?.getTime()], [false, t.now()]);
  t.tick(DAY); // free all along: no second alert, today or tomorrow
  await sweep();
  assert.equal(heard(w!), 1);

  await fillIt();
  await sweep();
  assert.equal((await rowOf()).armed, true); // seen full: armed again
  t.tick(MIN);
  await freeIt();
  await sweep();
  assert.equal(heard(w!), 2); // a new freeing, a new India day

  // Full and free again the same day: armed, but today's alert is had; it comes the next India day, once.
  t.tick(MIN);
  await fillIt();
  await sweep();
  t.tick(MIN);
  await freeIt();
  await sweep();
  assert.equal(heard(w!), 2);
  assert.equal((await rowOf()).armed, true);
  t.tick(DAY);
  await sweep();
  await sweep();
  assert.equal(heard(w!), 3);
  // The notify key is the event and the India day: three days, three keys.
  const keys = (await t.db.select().from(deliveries).where(and(eq(deliveries.userId, w!.me.id), eq(deliveries.kind, "waitlistSeatsFree"), eq(deliveries.channel, "push")))).map((d) => d.dedupeKey);
  assert.equal(new Set(keys).size, 3);
  assert.ok(keys.every((k) => k.startsWith(`waitlistSeatsFree:${w!.me.id}:${e.id}:`)), keys.join());
});

test("no alert once it's cancelled, started or its sales closed; a row whose person booked goes", async () => {
  noon();
  const host = await join();
  const freeAll = (e: E) => t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, e.id));

  const cancelled = await full(host);
  const [wc] = await waiting(cancelled, 1);
  await freeAll(cancelled);
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(events.id, cancelled.id));
  await sweep();
  assert.equal(heard(wc!), 0);
  assert.equal((await rowsOf(cancelled)).length, 0); // off the list

  const started = await full(host);
  const [ws] = await waiting(started, 1);
  await freeAll(started);
  await t.db.update(events).set({ startsAt: new Date(t.now()) }).where(eq(events.id, started.id)); // door seats never alert
  await sweep();
  assert.equal(heard(ws!), 0);
  assert.equal((await rowsOf(started)).length, 0);

  const closed = await full(host);
  const [wx] = await waiting(closed, 1);
  await freeAll(closed);
  await t.db.update(ticketTypes).set({ salesEndAt: new Date(t.now()) }).where(eq(ticketTypes.id, closed.tier));
  await sweep();
  assert.equal(heard(wx!), 0);
  assert.equal((await rowsOf(closed)).length, 1); // still waiting, should the host open sales again

  // One of them books (the host's new seat): their row goes, and the event is full again, so nobody hears.
  const e = await full(host);
  const [booker, other] = await waiting(e, 2);
  await t.db.update(ticketTypes).set({ quantity: 3 }).where(eq(ticketTypes.id, e.tier));
  await seat(e, 1, { u: booker! });
  await sweep();
  assert.deepEqual((await rowsOf(e)).map((r) => r.userId), [other!.me.id]);
  assert.deepEqual([heard(booker!), heard(other!)], [0, 0]);
  assert.deepEqual(await mine(booker!), []);
  await t.db.update(bookings).set({ status: "cancelled" }).where(and(eq(bookings.eventId, e.id), eq(bookings.userId, booker!.me.id)));
  await sweep();
  assert.deepEqual([heard(booker!), heard(other!)], [0, 1]);
});

test("the alert: the push when it can land, else the email with one button to book; the inbox opens Book by slug", async () => {
  noon();
  const host = await join();
  const e = await full(host);
  const byMail = await join(), byPush = await join();
  const address = `wl-mail-${n}@example.com`;
  await t.db.update(users).set({ email: address, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, byMail.me.id));
  assert.equal((await as(byPush)("PUT", "/me/push-device", { app: "orbit", platform: "ios", env: "sandbox", token: `wl-push-${n}` })).status, 204);
  assert.equal((await put(byMail, e)).body.reach, "email");
  assert.equal((await put(byPush, e)).body.reach, "push");
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, e.id));
  await sweep();
  const rowsFor = (u: P) => t.db.select().from(deliveries).where(and(eq(deliveries.userId, u.me.id), eq(deliveries.kind, "waitlistSeatsFree")));
  assert.deepEqual((await rowsFor(byMail)).map((d) => [d.channel, d.status, d.reason]).sort(), [["email", "queued", null], ["push", "skipped", "noDevice"]]);
  assert.deepEqual((await rowsFor(byPush)).map((d) => [d.channel, d.status]), [["push", "queued"]]);
  for (const u of [byMail, byPush]) {
    const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, u.me.id), eq(inboxItems.kind, "waitlistSeatsFree")));
    assert.equal(item!.text, "Tickets for Open Mic Night are free again. First to pay gets them.");
    assert.deepEqual(item!.opens, { to: "book", event: e.slug });
  }
  await t.deliver();
  const sent = t.mails.filter((m) => m.to === address);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.subject, "Tickets for Open Mic Night are free again");
  assert.ok(sent[0]!.html.includes(`href="https://heyorbit.in/event/${e.slug}/book"`));
  assert.ok(sent[0]!.text.includes(`Book now: https://heyorbit.in/event/${e.slug}/book`));
});
