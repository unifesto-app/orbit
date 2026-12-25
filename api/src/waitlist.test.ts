import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { MyWaitlist } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { bookings, deliveries, emailSuppressions, events, eventSlugs, eventWaitlist, hosts, inboxItems, payments, staffGrants, ticketTypes, users } from "./db/schema.ts";
import { runDeletions } from "./auth/deletion.ts";
import { razorpay } from "./payments/razorpay.ts";
import { sweepWaitlist, WAITLIST_FULL } from "./waitlist.ts";

// The waitlist of a sold-out event (NB26): joining, leaving, every refusal, both caps, what reads show, and
// the sweep that tells everyone on it when a seat frees. Razorpay is a fake fetch that takes any refund.

let t: Awaited<ReturnType<typeof testApp>>;
let admin: P, hostId: string;
before(async () => {
  const fake = (async (_: string | URL, init?: RequestInit) =>
    Response.json(init?.method === "POST" ? { id: `rfnd_${randomUUID()}`, status: "pending", ...JSON.parse(String(init.body)) } : { items: [] })) as typeof fetch;
  t = await testApp({ razorpay: razorpay({ keyId: "rzp_test_abc", keySecret: "s", webhookSecret: "h", fetch: fake }) });
  admin = await join();
  hostId = await newHost();
});
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(5_300_000 + ++n * 13).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const at = (ms: number) => new Date(t.now() + ms);
const newHost = async () => (await as(admin)("POST", "/hosts", { name: "Jam Circle", kind: "comedy-group", city: "Hyderabad" })).body.id as string;
const person = async () => (await t.db.insert(users).values({}).returning({ id: users.id }))[0]!.id;

// A published event starting in 10 days, with its ticket types; `sell` fills one with someone else's booking.
type Tier = Partial<typeof ticketTypes.$inferInsert>;
const publish = async (tiers: Tier[] = [{}], set: Partial<typeof events.$inferInsert> = {}) => {
  const [e] = await t.db
    .insert(events)
    .values({ hostId, slug: `open-mic-${randomUUID().slice(0, 8)}`, title: "Open Mic Night", category: "comedy", status: "published", publishedAt: at(-DAY), startsAt: at(10 * DAY), endsAt: at(10 * DAY + 2 * HOUR), createdBy: admin.me.id, ...set })
    .returning();
  await t.db.insert(eventSlugs).values({ slug: e!.slug, eventId: e!.id });
  const ids: string[] = [];
  for (const [i, x] of tiers.entries()) ids.push((await t.db.insert(ticketTypes).values({ eventId: e!.id, name: `Type ${i}`, quantity: 2, sortOrder: i, ...x }).returning({ id: ticketTypes.id }))[0]!.id);
  return { ...e!, tiers: ids };
};
type E = Awaited<ReturnType<typeof publish>>;
const sell = async (e: E, quantity = 2, i = 0, userId?: string) =>
  (await t.db.insert(bookings).values({ userId: userId ?? (await person()), eventId: e.id, ticketTypeId: e.tiers[i]!, quantity, qr: randomUUID(), code: randomUUID(), link: randomUUID() }).returning())[0]!;
const soldOut = async (tier: Tier = {}, set: Partial<typeof events.$inferInsert> = {}) => {
  const e = await publish([tier], set);
  await sell(e);
  return e;
};
const wait = (u: P, e: { id: string }, quantity: unknown = 1) => as(u)("PUT", `/me/waitlist/${e.id}`, { quantity });
const list = async (u: P) => ((await as(u)("GET", "/me/waitlist")).body as MyWaitlist).waitlist;
const rowsOf = (e: { id: string }) => t.db.select().from(eventWaitlist).where(eq(eventWaitlist.eventId, e.id));

test("join, join again for more, leave twice", async () => {
  const u = await join();
  const e = await soldOut();
  const first = await wait(u, e, 2);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { quantity: 2, reach: null }); // a phone number only, no app
  assert.deepEqual((await wait(u, e, 3)).body, { quantity: 3, reach: null });
  assert.deepEqual(await list(u), [{ eventId: e.id, quantity: 3 }]);
  assert.equal((await rowsOf(e)).length, 1);
  for (let i = 0; i < 2; i++) assert.equal((await as(u)("DELETE", `/me/waitlist/${e.id}`)).status, 204);
  assert.equal((await as(u)("DELETE", "/me/waitlist/nope")).status, 204);
  assert.deepEqual(await list(u), []);
  for (const [m, path] of [["PUT", `/me/waitlist/${e.id}`], ["DELETE", `/me/waitlist/${e.id}`], ["GET", "/me/waitlist"]] as const) assert.equal((await t.call(m, path, m === "PUT" ? { quantity: 1 } : undefined)).status, 401);
});

test("reach: the phone, else a proved email that takes mail, else nothing; the Tickets push switch counts", async () => {
  const u = await join();
  const e = await soldOut();
  const email = `riya${n}@example.com`;
  await t.db.update(users).set({ email }).where(eq(users.id, u.me.id));
  assert.equal((await wait(u, e)).body.reach, null); // not proved
  assert.equal((await as(u)("GET", "/me/waitlist")).body.reach, null);
  await t.db.update(users).set({ emailVerifiedAt: at(0) }).where(eq(users.id, u.me.id));
  assert.equal((await wait(u, e)).body.reach, "email");
  assert.equal((await as(u)("GET", "/me/waitlist")).body.reach, "email");
  assert.equal((await as(u)("PUT", "/me/push-device", { app: "orbit", platform: "ios", env: "production", token: `tok-${n}` })).status, 204);
  assert.equal((await wait(u, e)).body.reach, "push");
  await as(u)("PUT", "/me/notification-settings", { switches: { "push.tickets": false } });
  assert.equal((await wait(u, e)).body.reach, "email");
  await t.db.insert(emailSuppressions).values({ address: email, reason: "bounce", at: at(0) });
  assert.equal((await wait(u, e)).body.reach, null);
});

test("refused: every reason", async () => {
  const u = await join();
  const is = async (e: { id: string }, status: number, error: string, quantity: unknown = 1) => {
    const r = await wait(u, e, quantity);
    assert.deepEqual([r.status, r.body.error], [status, error], JSON.stringify(r.body));
    return r.body.message as string;
  };
  await is({ id: "nope" }, 404, "notFound");
  await is({ id: randomUUID() }, 404, "notFound");
  await is(await soldOut({}, { status: "draft" }), 404, "notFound");
  const [off] = await t.db.insert(hosts).values({ name: "Off", kind: "comedy-group", slug: `off-${n}`, city: "Hyderabad", status: "paused", ownerId: admin.me.id, createdBy: admin.me.id }).returning();
  await is(await soldOut({}, { hostId: off!.id }), 404, "notFound");
  await is(await soldOut({}, { status: "cancelled" }), 409, "cancelled");
  await is(await soldOut({}, { startsAt: at(-HOUR) }), 409, "ended"); // under way
  await is(await soldOut({ salesEndAt: at(-HOUR) }), 409, "closed");
  assert.equal(await is(await publish(), 409, "notFull"), "Tickets are on sale. Book now.");
  await is(await publish([{ quantity: null }]), 409, "notFull");
  // One type gone, another with seats that isn't on sale yet: not sold out, and nothing to book now either.
  const later = await publish([{}, { salesStartAt: at(DAY) }]);
  await sell(later);
  assert.match(await is(later, 409, "notFull"), /later/);
  const booked = await publish();
  await sell(booked, 2, 0, u.me.id);
  assert.equal(await is(booked, 409, "booked"), "You already have a ticket");
  const three = await soldOut({ perPersonLimit: 3 });
  for (const q of [0, 1.5, 11, "2", 4]) await is(three, 400, "badCount", q);
  assert.equal((await wait(u, three, 3)).status, 200);
  const adults = await soldOut({}, { minAge: 18 });
  await is(adults, 400, "badCount", 2);
  assert.equal((await wait(u, adults, 1)).status, 200);
});

test("5 at once each, even six joins together; changing one isn't counted; a started event frees its place", async () => {
  const u = await join();
  const es = [];
  for (let i = 0; i < 6; i++) es.push(await soldOut({}, i ? {} : { startsAt: at(DAY) }));
  const rs = await Promise.all(es.map((e) => wait(u, e)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 409]);
  const out = rs.findIndex((r) => r.status === 409);
  assert.equal(rs[out]!.body.error, "tooOften");
  assert.equal((await wait(u, es[out ? 0 : 1]!, 2)).status, 200);
  await t.db.update(events).set({ startsAt: at(-1) }).where(eq(events.id, es[out ? 0 : 1]!.id));
  assert.equal((await wait(u, es[out]!)).status, 200);
  assert.equal((await list(u)).length, 5);
});

test("1,000 on one list, even three joins together at 999", async () => {
  const e = await soldOut();
  const ids = await t.db.insert(users).values(Array.from({ length: WAITLIST_FULL - 1 }, () => ({}))).returning({ id: users.id });
  await t.db.insert(eventWaitlist).values(ids.map((r) => ({ userId: r.id, eventId: e.id, quantity: 1 })));
  const us = [await join(), await join(), await join()];
  const rs = await Promise.all(us.map((u) => wait(u, e)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409]);
  assert.ok(rs.every((r) => r.status === 200 || r.body.error === "full"));
  assert.equal((await wait(us[rs.findIndex((r) => r.status === 200)]!, e, 2)).status, 200); // on it already
  assert.equal((await rowsOf(e)).length, WAITLIST_FULL);
});

test("public reads say waitlist only while it's sold out and can be joined", async () => {
  const card = async (e: E) => {
    const r = await t.call("GET", `/public/events/${e.slug}`);
    assert.equal(r.status, 200);
    return r.body;
  };
  const e = await publish([{}, { salesEndAt: at(DAY), quantity: 1 }]);
  assert.ok(!("waitlist" in (await card(e))));
  const b = await sell(e);
  assert.ok(!("waitlist" in (await card(e)))); // the second type still has one
  await sell(e, 1, 1);
  assert.equal((await card(e)).waitlist, true);
  const found = (await t.call("GET", "/public/discover?city=Hyderabad")).body;
  assert.equal([...found.near, ...found.elsewhere].find((x: { id: string }) => x.id === e.id).waitlist, true);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, b.id));
  assert.ok(!("waitlist" in (await card(e))));
  for (const x of [await soldOut({}, { status: "cancelled" }), await soldOut({}, { startsAt: at(-HOUR) }), await soldOut({ salesEndAt: at(-HOUR) })]) assert.ok(!("waitlist" in (await card(x))));
});

test("the host's stats count who's waiting; deleting the account takes them off", async () => {
  const u = await join(), v = await join();
  const e = await soldOut();
  const stats = async () => (await as(admin)("GET", `/events/${e.id}/stats`)).body.waitlist;
  assert.deepEqual(await stats(), { people: 0, tickets: 0 });
  await wait(u, e, 3);
  await wait(v, e, 1);
  assert.deepEqual(await stats(), { people: 2, tickets: 4 });
  await t.db.update(users).set({ deletionRequestedAt: at(-31 * DAY), deletionDueAt: at(-DAY) }).where(eq(users.id, u.me.id));
  await runDeletions(t.db, t.notify, t.now());
  assert.equal((await t.db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, u.me.id))).length, 0);
  assert.deepEqual(await stats(), { people: 1, tickets: 1 });
});

// ---------- The sweep ----------

const sweep = () => sweepWaitlist(t.db, t.notify, t.now());
const told = (u: P, e: { id: string }) => t.notices.filter((x) => x.kind === "waitlistSeatsFree" && "userId" in x.to && x.to.userId === u.me.id && x.data!.eventId === e.id).length;
const giveBack = (b: { id: string }) => t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, b.id));
const setEvent = (e: { id: string }, set: Partial<typeof events.$inferInsert>) => t.db.update(events).set(set).where(eq(events.id, e.id));
// To 09:00 India time tomorrow, so a test that needs one India day has it.
const morning = () => t.tick(DAY - ((t.now() + 5.5 * HOUR) % DAY) + 9 * HOUR);
// A sold-out event with `u` waiting; the one booking on it.
const full = async (u: P, tier: Tier = {}, holder?: P) => {
  const e = await publish([tier]);
  const b = await sell(e, 2, 0, holder?.me.id);
  assert.equal((await wait(u, e)).status, 200);
  await sweep();
  assert.equal(told(u, e), 0); // still full
  return { e, b };
};
const PAID = { pricePaise: 10_000 };
const payFor = async (e: E, b: Awaited<ReturnType<typeof sell>>) =>
  (await t.db
    .insert(payments)
    .values({
      kind: "ticket", userId: b.userId, hostId: e.hostId, eventId: e.id, ticketTypeId: e.tiers[0]!, quantity: 2, unitPricePaise: 10_000, plan: "3+2", buyerFeeBps: 300, buyerFeePaise: 600, commissionBps: 200,
      commissionPaise: 400, feeIncluded: false, amountPaise: 20_600, razorpayOrderId: `order_${randomUUID()}`, razorpayPaymentId: `pay_${randomUUID()}`, status: "paid", bookingId: b.id, createdAt: at(0), updatedAt: at(0),
    })
    .returning())[0]!;
const boss = async () => {
  const s = await join();
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.money, addedBy: s.me.id, addedAt: at(-2 * DAY), startsAt: at(-DAY) });
  return s;
};

test("each way a seat frees tells the waitlist once: the five cancels, and a host adding seats", async () => {
  const ways: Record<string, (u: P) => Promise<E>> = {
    "the holder cancels a free ticket": async (u) => {
      const h = await join();
      const { e, b } = await full(u, {}, h);
      assert.equal((await as(h)("POST", `/me/tickets/${b.id}/cancel`)).status, 200);
      return e;
    },
    "a refund ask approved": async (u) => {
      const h = await join();
      const { e, b } = await full(u, PAID, h);
      await payFor(e, b);
      assert.equal((await as(h)("POST", `/me/tickets/${b.id}/refund-request`, { reason: "I can't make it that day" })).status, 201);
      const [ask] = (await as(admin)("GET", `/hosts/${hostId}/refund-requests`)).body.filter((x: { event?: { id: string } }) => JSON.stringify(x).includes(e.id));
      assert.equal((await as(admin)("POST", `/hosts/${hostId}/refund-requests/${ask.id}/approve`, {})).status, 200);
      return e;
    },
    "staff refund everything": async (u) => {
      const s = await boss();
      const { e, b } = await full(u, PAID);
      const p = await payFor(e, b);
      const r = await as(s)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: p.amountPaise, reason: "All of it" });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      return e;
    },
    "staff cancel the booking": async (u) => {
      const s = await boss();
      const { e, b } = await full(u);
      assert.equal((await as(s)("POST", `/galaxy/bookings/${b.id}/cancel`, { reason: "Asked by phone" })).status, 200);
      return e;
    },
    "the holder's account is deleted": async (u) => {
      const h = await join();
      const { e } = await full(u, {}, h);
      await t.db.update(users).set({ deletionRequestedAt: at(-31 * DAY), deletionDueAt: at(-DAY) }).where(eq(users.id, h.me.id));
      await runDeletions(t.db, t.notify, t.now());
      return e;
    },
    "the host adds seats": async (u) => {
      const { e } = await full(u);
      assert.equal((await as(admin)("PATCH", `/events/${e.id}/tickets/${e.tiers[0]}`, { quantity: 3 })).status, 200);
      return e;
    },
  };
  for (const [name, free] of Object.entries(ways)) {
    const u = await join();
    const e = await free(u);
    await sweep();
    assert.equal(told(u, e), 1, name);
    await sweep();
    assert.equal(told(u, e), 1, `${name}, once`);
    const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, u.me.id), eq(inboxItems.kind, "waitlistSeatsFree")));
    assert.equal(item!.text, "Tickets for Open Mic Night are free again. First to pay gets them.");
    assert.deepEqual(item!.opens, { to: "book", event: e.slug });
  }
});

test("everyone on it hears; two sweeps at once send one each", async () => {
  const u = await join(), v = await join();
  const { e, b } = await full(u);
  await wait(v, e, 4);
  await giveBack(b);
  await Promise.all([sweep(), sweep()]);
  assert.deepEqual([told(u, e), told(v, e)], [1, 1]);
});

test("once a freeing and once an India day: armed again only after it's been full", async () => {
  morning();
  const u = await join();
  const { e, b } = await full(u);
  await giveBack(b);
  await sweep();
  t.tick(DAY);
  await sweep();
  assert.equal(told(u, e), 1); // a day on, but the same seat
  const again = await sell(e);
  await sweep(); // full: armed
  await giveBack(again);
  await sweep();
  assert.equal(told(u, e), 2);
  const third = await sell(e);
  await sweep();
  await giveBack(third);
  await sweep();
  assert.equal(told(u, e), 2); // freed twice the same day
  t.tick(DAY - 9 * HOUR); // just past midnight
  await sweep();
  assert.equal(told(u, e), 2);
  t.tick(9 * HOUR);
  await sweep();
  assert.equal(told(u, e), 3); // still free the next morning
});

test("nobody hears of a cancelled, started or closed event, a paused host's, or an order that ran out", async () => {
  const u = await join(), v = await join();
  const gone = await full(u), started = await full(u), closed = await full(u), paused = await full(u), order = await full(v, PAID);
  for (const x of [gone, started, closed, paused]) await giveBack(x.b);
  await setEvent(gone.e, { status: "cancelled" });
  await setEvent(started.e, { startsAt: at(-1) });
  await t.db.update(ticketTypes).set({ salesEndAt: at(-1) }).where(eq(ticketTypes.eventId, closed.e.id));
  const [off] = await t.db.insert(hosts).values({ name: "Off", kind: "comedy-group", slug: `off-${randomUUID()}`, city: "Hyderabad", status: "paused", ownerId: admin.me.id, createdBy: admin.me.id }).returning();
  await setEvent(paused.e, { hostId: off!.id });
  const p = await payFor(order.e, order.b);
  await t.db.update(payments).set({ status: "expired", bookingId: null }).where(eq(payments.id, p.id));
  await sweep();
  for (const x of [gone, started, closed, paused]) assert.equal(told(u, x.e), 0);
  assert.equal(told(v, order.e), 0);
  assert.deepEqual((await Promise.all([gone, started, closed, paused].map((x) => rowsOf(x.e)))).map((x) => x.length), [0, 0, 1, 1]); // over: off the list; the rest wait
});

test("someone who has a ticket now is off the list, not told", async () => {
  const u = await join(), v = await join();
  const { e, b } = await full(u);
  await wait(v, e);
  await giveBack(b);
  await sell(e, 1, 0, u.me.id);
  await sweep();
  assert.deepEqual([told(u, e), told(v, e)], [0, 1]);
  assert.deepEqual((await rowsOf(e)).map((r) => r.userId), [v.me.id]);
});

test("with no phone to push to, an email with the one button; its inbox row carries the event's poster", async () => {
  const u = await join();
  const email = `riya-wait-${n}@example.com`;
  await t.db.update(users).set({ email, emailVerifiedAt: at(0) }).where(eq(users.id, u.me.id));
  const { e, b } = await full(u);
  await setEvent(e, { poster: "https://api.test/media/p.jpg" });
  await giveBack(b);
  await sweep();
  const [row] = await t.db.select().from(deliveries).where(and(eq(deliveries.userId, u.me.id), eq(deliveries.kind, "waitlistSeatsFree"), eq(deliveries.channel, "email")));
  assert.deepEqual([row!.status, row!.target], ["queued", email]);
  while (await t.deliver());
  const mail = t.mails.find((m) => m.to === email && m.subject.startsWith("Tickets for"))!;
  assert.equal(mail.subject, "Tickets for Open Mic Night are free again. First to pay gets them.");
  const link = `https://heyorbit.in/event/${e.slug}/book`;
  assert.ok(mail.html.includes(`href="${link}"`) && mail.text.includes(link));
  assert.match(mail.text, /joined this event’s waitlist/);
  const [item] = (await as(u)("GET", "/me/inbox?app=orbit")).body.items.filter((i: { kind: string }) => i.kind === "waitlistSeatsFree");
  assert.equal(item.picture.event.id, e.id);
});
