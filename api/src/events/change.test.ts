import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { eq, sql } from "drizzle-orm";
import sharp from "sharp";
import type { RestPreview, Ticket } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { bookings, deliveries, events, hosts, inboxItems, noticeJobs, payments, refunds, staffGrants, teamRoles, ticketTypes } from "../db/schema.ts";
import type { Notify } from "../http.ts";
import { razorpay, type RzPayment, type RzRefund } from "../payments/razorpay.ts";
import { runNoticeJobs } from "../notifications.ts";
import { eventsRoutes } from "./routes.ts";

// EVENT17: a moved date or place tells every holder, and a far move or a new place gives holders whose order came
// before it 7 days to take everything back (POST /me/tickets/:id/change-refund), charged to the host as a cancel is.
// Razorpay is a fake fetch, as in refund-requests.test.ts.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");
const rzState = { orders: 0, refunds: [] as RzRefund[], captured: new Map<string, RzPayment[]>() };
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const method = init?.method ?? "GET";
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (method === "POST" && path === "/orders") return json({ id: `order_${++rzState.orders}`, amount: body.amount, receipt: body.receipt });
  let m = path.match(/^\/orders\/([^/]+)\/payments$/);
  if (m) return json({ items: rzState.captured.get(m[1]!) ?? [] });
  m = path.match(/^\/payments\/([^/]+)$/);
  if (m) {
    const p = [...rzState.captured.values()].flat().find((x) => x.id === m![1]);
    return p ? json(p) : json({ error: { code: "BAD_REQUEST_ERROR" } }, 400);
  }
  m = path.match(/^\/payments\/([^/]+)\/refunds$/);
  if (m) return json({ items: rzState.refunds.filter((r) => r.payment_id === m![1]) });
  m = path.match(/^\/payments\/([^/]+)\/refund$/);
  if (m) {
    const r: RzRefund = { id: `rfnd_${rzState.refunds.length + 1}`, payment_id: m[1]!, amount: body.amount, status: "pending", receipt: body.receipt, notes: body.notes };
    rzState.refunds.push(r);
    return json(r);
  }
  return json({ error: { code: "NOT_FOUND" } }, 404);
}) as typeof fetch;

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: razorpay({ ...KEY, fetch: fakeFetch }) })));
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(7_300_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
let hn = 0;
// A published event on its own host, starting `startIn` from now, two hours long, with one ₹1,000 ticket type.
const publish = async (u: P, o: { startIn?: number; plan?: "5+0"; publish?: false } = {}) => {
  const hostId = ((await as(u)("POST", "/hosts", { name: `Move Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  if (o.plan) await t.db.update(hosts).set({ feePlan: "5+0", feeIncluded: true }).where(eq(hosts.id, hostId));
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  const start = o.startIn ?? 20 * DAY;
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(start), endsAt: iso(start + 2 * HOUR), place })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 100000 });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  if (o.publish !== false) assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, hostId, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;
let pn = 0;
// The order, then its payment landing (verify): split so an order can be made before a move and paid after it.
const order = async (u: P, e: E) => (await as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity: 1 })).body as { orderId: string; amountPaise: number };
const pay = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const paid = { id: `pay_m${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  const v = await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) });
  assert.equal(v.body.status, "paid");
  const [p] = await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId));
  return { bookingId: v.body.bookingId as string, p: p! };
};
const buy = async (u: P, e: E) => pay(u, await order(u, e));
const eventOf = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!;
// Moves the start (and the end with it) `by` later, a second after whatever came before.
const move = async (u: P, e: E, by: number) => {
  t.tick(1000);
  const cur = await eventOf(e.id);
  const r = await as(u)("PATCH", `/events/${e.id}`, { startsAt: new Date(cur.startsAt!.getTime() + by).toISOString(), endsAt: new Date(cur.endsAt!.getTime() + by).toISOString() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const back = (u: P, bookingId: string) => as(u)("POST", `/me/tickets/${bookingId}/change-refund`);
const changed = (u: P) => t.notices.filter((x) => x.kind === "eventChanged" && "userId" in x.to && x.to.userId === u.me.id);
const waitFor = async <T,>(read: () => T[], want: number) => {
  for (let i = 0; i < 100 && read().length < want; i++) await sleep(20);
  return read();
};
const ticket = async (u: P, id: string) => (await as(u)("GET", `/me/tickets/${id}`)).body as Ticket;
const refusal = async (u: P, id: string) => {
  const r = await back(u, id);
  return [r.status, r.body.error];
};
// A holder's eventCancelled for one event after a worker pass (API30: a notice job written with the cancel and started
// after the answer; the pass waits for that run): the event's notice jobs, the holder's inbox items, and whether it has
// delivery rows.
const toldOf = async (u: P, eventId: string) => {
  await t.deliver();
  const key = `eventCancelled:${u.me.id}:${eventId}`;
  return [
    (await t.db.select().from(noticeJobs).where(eq(noticeJobs.eventId, eventId))).length,
    (await t.db.select().from(inboxItems).where(eq(inboxItems.dedupeKey, key))).length,
    (await t.db.select().from(deliveries).where(eq(deliveries.dedupeKey, key))).length > 0,
  ];
};

test("PATCH: a far move tells each holder once with the refund's end and writes movedAt; 2 h and the end alone don't open it; a draft tells nobody", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  await buy(b, e);
  await buy(c, e);
  await move(a, e, 2 * HOUR); // exactly 2 hours: told, no refund
  for (const u of [b, c]) assert.equal((await waitFor(() => changed(u), 1)).length, 1);
  assert.equal(changed(b)[0]!.data!.refundUntil, undefined);
  assert.equal((await eventOf(e.id)).movedAt, null);

  t.tick(1000);
  const cur = await eventOf(e.id);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { endsAt: new Date(cur.endsAt!.getTime() + HOUR).toISOString() })).status, 200);
  assert.equal((await waitFor(() => changed(b), 2)).length, 2);
  assert.equal(changed(b)[1]!.data!.refundUntil, undefined);
  assert.equal((await eventOf(e.id)).movedAt, null);

  t.tick(1000);
  await move(a, e, 3 * HOUR);
  const after = await eventOf(e.id);
  assert.equal(after.movedAt!.getTime(), t.now());
  const got = await waitFor(() => changed(b), 3);
  assert.equal(got.length, 3);
  const [h] = await t.db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, e.hostId));
  assert.deepEqual(got[2]!.data, {
    eventId: e.id, title: "Open Mic Night", hostName: h!.name, startsAt: after.startsAt!.toISOString(), was: cur.startsAt!.toISOString(), venue: "Hall",
    refundUntil: new Date(t.now() + 7 * DAY).toISOString(),
  });
  assert.equal(got[2]!.key, `changed:${e.id}:${after.updatedAt.getTime()}`);
  // A text-only edit tells nobody.
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { about: "Bring a friend." })).status, 200);
  await sleep(200);
  assert.equal(changed(b).length, 3);
  assert.equal(changed(c).length, 3);

  // A draft: nobody holds it and nothing is written.
  const d = await publish(a, { publish: false });
  await move(a, d, 5 * HOUR);
  await sleep(200);
  assert.equal(t.notices.filter((x) => x.kind === "eventChanged" && (x.data as { eventId?: string })?.eventId === d.id).length, 0);
  assert.equal((await eventOf(d.id)).movedAt, null);
});

test("change refund, fee on top (3+2): everything back, the host charged 5000; earnings less it; Ticket.changeRefund before, during, after", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const { bookingId, p } = await buy(b, e);
  assert.equal(p.amountPaise, 103000);
  assert.equal((await ticket(b, bookingId)).changeRefund, null);
  assert.deepEqual(await refusal(b, bookingId), [409, "noChange"]);
  await move(a, e, 3 * HOUR);
  const moved = await eventOf(e.id);
  assert.deepEqual((await ticket(b, bookingId)).changeRefund, { until: new Date(moved.movedAt!.getTime() + 7 * DAY).toISOString(), amountPaise: 103000 });
  const r = await back(b, bookingId);
  assert.deepEqual([r.status, r.body.amountPaise], [200, 103000]);
  assert.equal((await eventOf(e.id)).cancelChargePaise, 5000);
  const rs = await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id));
  assert.deepEqual(rs.map((x) => [x.amountPaise, x.kind]), [[103000, "auto"]]);
  const tk = await ticket(b, bookingId);
  assert.deepEqual([tk.status, tk.changeRefund], ["cancelled", null]);
  const money = (await as(a)("GET", `/events/${e.id}/money`)).body as { earningsPaise: number; chargePaise: number };
  assert.deepEqual([money.earningsPaise, money.chargePaise], [-5000, 5000]);
  // Twice: the ticket is gone.
  assert.deepEqual(await refusal(b, bookingId), [409, "notNow"]);
});

test("change refund, fee included (5+0): 100000 back, charged 4762; after a staff part refund (3+2): 83000 back, charged 4600", async () => {
  const a = await join(), b = await join(), s = await join();
  const e = await publish(a, { plan: "5+0" });
  const one = await buy(b, e);
  assert.equal(one.p.amountPaise, 100000);
  await move(a, e, 3 * HOUR);
  assert.equal((await back(b, one.bookingId)).body.amountPaise, 100000);
  assert.equal((await eventOf(e.id)).cancelChargePaise, 4762);

  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.money, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const f = await publish(a);
  const two = await buy(b, f);
  assert.equal((await as(s)("POST", `/galaxy/money/payments/${two.p.id}/refund`, { amountPaise: 20000, reason: "Seat moved" })).status, 201);
  t.tick(1000);
  assert.equal((await as(a)("PATCH", `/events/${f.id}`, { place: { ...place, venue: "Another Hall" } })).status, 200);
  assert.equal((await ticket(b, two.bookingId)).changeRefund!.amountPaise, 83000);
  assert.equal((await back(b, two.bookingId)).body.amountPaise, 83000);
  assert.equal((await eventOf(f.id)).cancelChargePaise, 4600);
});

test("change refund refusals: the 7-day edge, after the start, checked in, booked after, paid after an order before, free, someone else's", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join(), x = await join();
  const e = await publish(a);
  const early = await buy(b, e);
  const late = await buy(c, e);
  const inFlight = await order(d, e);
  await move(a, e, 3 * HOUR);
  const paidAfter = await pay(d, inFlight); // ordered before the move: it counts as before
  const after = await buy(x, e);
  assert.deepEqual(await refusal(x, after.bookingId), [409, "bookedAfter"]);
  assert.equal((await ticket(x, after.bookingId)).changeRefund, null);
  assert.equal((await back(d, paidAfter.bookingId)).status, 200);
  assert.deepEqual(await refusal(x, early.bookingId), [404, "notFound"]);
  t.tick(7 * DAY - 1);
  assert.equal((await back(b, early.bookingId)).status, 200);
  t.tick(1);
  assert.deepEqual(await refusal(c, late.bookingId), [409, "refundClosed"]);
  assert.equal((await ticket(c, late.bookingId)).changeRefund, null);

  // After the start, and checked in.
  const f = await publish(a, { startIn: 2 * DAY });
  const g = await buy(b, f);
  const h = await buy(c, f);
  await move(a, f, 3 * HOUR);
  await t.db.update(bookings).set({ admitted: 1 }).where(eq(bookings.id, h.bookingId));
  assert.deepEqual(await refusal(c, h.bookingId), [409, "checkedIn"]);
  assert.equal((await ticket(c, h.bookingId)).changeRefund, null);
  t.tick(2 * DAY + 3 * HOUR);
  assert.deepEqual(await refusal(b, g.bookingId), [409, "started"]);

  // A free ticket has nothing to send back.
  const k = await publish(a);
  const free = await as(a)("POST", `/events/${k.id}/tickets`, { name: "Guest list", pricePaise: 0 });
  const bk = await as(b)("POST", `/events/${k.id}/book`, { ticketTypeId: free.body.id, quantity: 1 });
  assert.equal(bk.status, 201);
  await move(a, k, 3 * HOUR);
  assert.deepEqual(await refusal(b, bk.body.id), [409, "notPaid"]);
  assert.equal((await ticket(b, bk.body.id)).changeRefund, null);
});

test("a cancel after a change refund charges only the still-paid sales; an open refund ask closes with the change refund", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const one = await buy(b, e);
  await buy(c, e);
  assert.equal((await as(b)("POST", `/me/tickets/${one.bookingId}/refund-request`, { reason: "I can't make it that day" })).status, 201);
  await move(a, e, 3 * HOUR);
  assert.equal((await back(b, one.bookingId)).status, 200);
  assert.equal((await ticket(b, one.bookingId)).refundAsk!.status, "closed");
  assert.equal((await eventOf(e.id)).cancelChargePaise, 5000);
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  assert.equal((await eventOf(e.id)).cancelChargePaise, 10000);
});

const patch = async (u: P, e: E, body: object) => {
  t.tick(1000);
  return as(u)("PATCH", `/events/${e.id}`, body);
};
const lastChange = (u: P) => changed(u).at(-1)!.data as { refundUntil?: string };

test("small moves add up: +1 h, +1 h, +1 h open the refund on the third (3 h from the first start); then +2 h, +2 h from the new start open it again on the second", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const start = (await eventOf(e.id)).startsAt!;
  await buy(b, e);
  await move(a, e, HOUR);
  assert.equal((await eventOf(e.id)).movedFrom!.getTime(), start.getTime()); // kept from the first small move
  await move(a, e, HOUR); // 2 h from it: exactly 2 hours is no
  assert.equal((await eventOf(e.id)).movedAt, null);
  await move(a, e, HOUR);
  const first = await eventOf(e.id);
  assert.equal(first.movedAt!.getTime(), t.now());
  assert.equal(first.movedFrom!.getTime(), first.startsAt!.getTime());
  await move(a, e, 2 * HOUR); // 2 h from the new start: no
  assert.equal((await eventOf(e.id)).movedAt!.getTime(), first.movedAt!.getTime());
  await move(a, e, 2 * HOUR); // 4 h from it: yes
  assert.equal((await eventOf(e.id)).movedAt!.getTime(), t.now());
  const got = await waitFor(() => changed(b), 5);
  assert.deepEqual(got.map((x) => !!(x.data as { refundUntil?: string }).refundUntil), [false, false, true, false, true]);
});

test("GET /events/:id sends movedFrom (WEB27): the start before a small move, then the new start once a refund opens", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const start = (await eventOf(e.id)).startsAt!.toISOString();
  await buy(b, e);
  const read = async () => (await as(a)("GET", `/events/${e.id}`)).body as { startsAt: string; movedFrom: string | null };
  assert.equal((await read()).movedFrom, null);
  await move(a, e, 1.5 * HOUR);
  assert.equal((await read()).movedFrom, start);
  assert.equal((await eventOf(e.id)).movedAt, null);
  await move(a, e, 1.5 * HOUR); // 3 h from movedFrom: the refund opens, and the window counts from here
  const got = await read();
  assert.equal((await eventOf(e.id)).movedAt!.getTime(), t.now());
  assert.equal(got.movedFrom, got.startsAt);
  assert.deepEqual((await waitFor(() => changed(b), 2)).map((x) => !!(x.data as { refundUntil?: string }).refundUntil), [false, true]);
});

test("an address made fuller tells holders but opens nothing", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  await buy(b, e);
  assert.equal((await patch(a, e, { place: { ...place, address: "Road 1, Jubilee Hills" } })).status, 200);
  assert.equal((await waitFor(() => changed(b), 1)).length, 1);
  assert.equal(lastChange(b).refundUntil, undefined);
  assert.equal((await eventOf(e.id)).movedAt, null);
});

test("a lead can't move a published event to another place; on a draft it can", async () => {
  const a = await join(), l = await join();
  const seat = async (e: E) =>
    t.db.insert(teamRoles).values({ hostId: e.hostId, role: "lead", eventId: e.id, contact: `+91900000${++n}`, userId: l.me.id, addedBy: a.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()) });
  const e = await publish(a);
  await seat(e);
  const r = await patch(l, e, { place: { ...place, venue: "Another Hall" } });
  assert.deepEqual([r.status, r.body.error, r.body.message], [403, "adminOnly", "A new place lets holders take a full refund, so an Admin changes it."]);
  const after = await eventOf(e.id);
  assert.deepEqual([after.venue, after.movedAt, after.movedFrom], ["Hall", null, null]);
  assert.equal((await patch(l, e, { place: { ...place, address: "Road 1, Jubilee Hills" } })).status, 200); // the same place
  const d = await publish(a, { publish: false });
  await seat(d);
  assert.equal((await patch(l, d, { place: { ...place, venue: "Another Hall" } })).status, 200);
});

test("refundUntil: not once the event has started, and only to holders who paid in Orbit before the change and aren't in", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const e = await publish(a, { startIn: HOUR });
  await buy(b, e);
  t.tick(2 * HOUR); // running
  assert.equal((await patch(a, e, { startsAt: iso(-4 * HOUR) })).status, 200);
  assert.equal((await waitFor(() => changed(b), 1)).length, 1);
  assert.equal(lastChange(b).refundUntil, undefined);
  assert.ok((await eventOf(e.id)).movedAt); // the window opened, and closed at the start

  const f = await publish(a);
  await buy(b, f);
  const free = await as(a)("POST", `/events/${f.id}/tickets`, { name: "Guest list", pricePaise: 0 });
  assert.equal((await as(c)("POST", `/events/${f.id}/book`, { ticketTypeId: free.body.id, quantity: 1 })).status, 201);
  const inside = await buy(d, f); // paid, but let in early at the door
  await t.db.update(bookings).set({ admitted: 1 }).where(eq(bookings.id, inside.bookingId));
  await move(a, f, 3 * HOUR);
  await waitFor(() => changed(b), 2);
  await waitFor(() => changed(c), 1);
  await waitFor(() => changed(d), 1);
  assert.ok(lastChange(b).refundUntil);
  assert.equal(lastChange(c).refundUntil, undefined);
  assert.equal(lastChange(d).refundUntil, undefined);
});

test("a second far move restarts the 7 days, for orders before it; until is the start when that's sooner", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const one = await buy(b, e);
  await move(a, e, 3 * HOUR);
  t.tick(6 * DAY);
  const two = await buy(c, e); // after the first move
  assert.equal((await ticket(c, two.bookingId)).changeRefund, null);
  await move(a, e, 3 * HOUR);
  const again = await eventOf(e.id);
  t.tick(2 * DAY); // past the first window's end
  const until = new Date(again.movedAt!.getTime() + 7 * DAY).toISOString();
  assert.equal((await ticket(b, one.bookingId)).changeRefund!.until, until);
  assert.equal((await ticket(c, two.bookingId)).changeRefund!.until, until);
  assert.equal((await back(b, one.bookingId)).status, 200);
  assert.equal((await back(c, two.bookingId)).status, 200);

  const soon = await publish(a, { startIn: 2 * DAY });
  const s = await buy(b, soon);
  await move(a, soon, 3 * HOUR);
  assert.equal((await ticket(b, s.bookingId)).changeRefund!.until, (await eventOf(soon.id)).startsAt!.toISOString());
});

test("/pay after a move makes a new order, the old one expired; paying it opens no change refund", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const old = await order(b, e);
  await move(a, e, 3 * HOUR);
  const fresh = await order(b, e);
  assert.notEqual(fresh.orderId, old.orderId);
  const [was] = await t.db.select().from(payments).where(eq(payments.razorpayOrderId, old.orderId));
  assert.equal(was!.status, "expired");
  const { bookingId } = await pay(b, fresh);
  assert.equal((await ticket(b, bookingId)).changeRefund, null);
  // With no move since, the open order is reused as before.
  const c = await join();
  const o1 = await order(c, e);
  assert.equal((await order(c, e)).orderId, o1.orderId);
});

test("a cancel racing two change refunds: one refund per sale, the charge each sale's fee and commission once", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const x = await buy(b, e), y = await buy(c, e);
  await move(a, e, 3 * HOUR);
  const rs = await Promise.all([as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" }), back(b, x.bookingId), back(c, y.bookingId)]);
  assert.equal(rs[0]!.status, 200);
  for (const p of [x.p, y.p]) assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id))).length, 1);
  assert.equal((await eventOf(e.id)).cancelChargePaise, 2 * 5000);
});

// ---------- API27: the cancel takes what the host saw ----------

test("API27: a cancel with the numbers the host saw goes; a sale or a refund since answers 409 changed with the new ones, nothing written; none sent cancels as before", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const first = await buy(b, e);
  const seen = (await as(a)("GET", `/events/${e.id}/stats`)).body.paid as { backPaise: number; chargePaise: number };
  assert.deepEqual([seen.backPaise, seen.chargePaise], [103000, 5000]);
  await buy(c, e); // a sale lands after the host looked
  const no = await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain", backPaise: seen.backPaise, chargePaise: seen.chargePaise });
  assert.equal(no.status, 409);
  assert.deepEqual([no.body.error, no.body.backPaise, no.body.chargePaise], ["changed", 206000, 10000]);
  // Nothing was written: still published, both tickets live, no refund, no charge.
  assert.equal((await eventOf(e.id)).status, "published");
  assert.equal((await eventOf(e.id)).cancelChargePaise, 0);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.eventId, e.id))).filter((x) => x.status === "confirmed").length, 2);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, first.p.id))).length, 0);
  for (const u of [b, c]) assert.deepEqual(await toldOf(u, e.id), [0, 0, false]); // API30: no job, nobody told
  // Only the charge sent, and it's stale: refused too.
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain", chargePaise: 5000 })).status, 409);
  // A staff part refund lands: the back changes, the charge too.
  await t.db.insert(refunds).values({ paymentId: first.p.id, razorpayPaymentId: first.p.razorpayPaymentId!, amountPaise: 20000, reason: "Part", kind: "staff", status: "processed", createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });
  const now = (await as(a)("GET", `/events/${e.id}/stats`)).body.paid as { backPaise: number; chargePaise: number };
  assert.deepEqual([now.backPaise, now.chargePaise], [186000, 9600]);
  const stale = await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain", backPaise: 206000, chargePaise: 10000 });
  assert.deepEqual([stale.status, stale.body.backPaise, stale.body.chargePaise], [409, 186000, 9600]);
  // With what's true now, it cancels and records that charge.
  const ok = await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain", backPaise: now.backPaise, chargePaise: now.chargePaise });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal((await eventOf(e.id)).cancelChargePaise, 9600);
  for (const u of [b, c]) assert.deepEqual(await toldOf(u, e.id), [1, 1, true]);
  // An app from before API27 sends neither and cancels as before.
  const old = await publish(a);
  await buy(b, old);
  assert.equal((await as(a)("POST", `/events/${old.id}/cancel`, { reason: "Rain" })).status, 200);
  assert.equal((await eventOf(old.id)).cancelChargePaise, 5000);
});

// ---------- EVENT16: cancel the rest of a series ----------

test("cancel the rest: the preview and the cancel add up per date; a sale since answers 409 changed with nothing written; past dates stay", async () => {
  const a = await join(), b = await join(), c = await join();
  const d0 = await publish(a, { publish: false, startIn: DAY });
  assert.equal((await as(a)("PUT", `/events/${d0.id}/repeat`, { every: "week", count: 4 })).status, 200);
  assert.equal((await as(a)("POST", `/events/${d0.id}/publish`)).status, 200);
  const rows = (await t.db.select().from(events).where(eq(events.seriesId, (await eventOf(d0.id)).seriesId!))).sort((x, y) => x.seriesIndex! - y.seriesIndex!);
  assert.equal(rows.length, 4);
  const date = async (i: number): Promise<E> => {
    const [tier] = await t.db.select().from(ticketTypes).where(eq(ticketTypes.eventId, rows[i]!.id));
    return { id: rows[i]!.id, hostId: d0.hostId, tier: tier!.id };
  };
  const [one, two, three] = [await date(1), await date(2), await date(3)];
  await buy(b, await date(0));
  const sold = [await buy(b, one), await buy(b, two), await buy(c, three)];
  t.tick(DAY + 3 * HOUR); // date 0 is over

  // From date 0: it has ended, so the rest isn't its to cancel; nor anyone's but an Admin.
  assert.equal((await as(a)("GET", `/events/${d0.id}/rest`)).body.error, "ended");
  assert.equal((await as(b)("GET", `/events/${one.id}/rest`)).status, 404);
  const seen = (await as(a)("GET", `/events/${one.id}/rest`)).body;
  assert.deepEqual(seen.dates.map((d: { id: string; tickets: number; backPaise: number; chargePaise: number }) => [d.id, d.tickets, d.backPaise, d.chargePaise]), [
    [one.id, 1, 103000, 5000], [two.id, 1, 103000, 5000], [three.id, 1, 103000, 5000],
  ]);
  assert.deepEqual([seen.tickets, seen.backPaise, seen.chargePaise], [3, 309000, 15000]);

  await buy(c, two); // a sale after the host looked
  const no = await as(a)("POST", `/events/${one.id}/cancel-rest`, { reason: "Hall shut", backPaise: seen.backPaise, chargePaise: seen.chargePaise });
  assert.deepEqual([no.status, no.body.error, no.body.backPaise, no.body.chargePaise], [409, "changed", 412000, 20000]);
  for (const e of [one, two, three]) assert.equal((await eventOf(e.id)).status, "published");
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, sold[0]!.p.id))).length, 0);
  assert.deepEqual([no.body.dateIds, no.body.tickets], [[one.id, two.id, three.id], 4]); // API30: the dates too, as the preview
  assert.deepEqual(await toldOf(b, one.id), [0, 0, false]);
  // API30: the dates must be the rest's as a set. One twice in another's place, or one swapped for another id, fails on
  // the ids; one twice on top of them all, on the count. Right totals each time, and nothing cancelled or told.
  for (const dateIds of [[one.id, one.id, three.id], [one.id, two.id, randomUUID()], [one.id, two.id, three.id, one.id]]) {
    const r = await as(a)("POST", `/events/${one.id}/cancel-rest`, { reason: "Hall shut", backPaise: 412000, chargePaise: 20000, dateIds });
    assert.deepEqual([r.status, r.body.error, r.body.dateIds], [409, "changed", [one.id, two.id, three.id]], JSON.stringify(dateIds));
  }
  for (const [u, e] of [[b, one], [b, two], [c, three]] as const) {
    assert.equal((await eventOf(e.id)).status, "published");
    assert.deepEqual(await toldOf(u, e.id), [0, 0, false]);
  }

  const ok = await as(a)("POST", `/events/${one.id}/cancel-rest`, { reason: "Hall shut", backPaise: 412000, chargePaise: 20000 });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.map((e: { id: string; status: string }) => [e.id, e.status]), [[one.id, "cancelled"], [two.id, "cancelled"], [three.id, "cancelled"]]);
  assert.deepEqual(
    await Promise.all([one, two, three].map(async (e) => (await eventOf(e.id)).cancelChargePaise)),
    [5000, 10000, 5000],
  );
  for (const s of sold) assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, s.p.id))).length, 1);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.eventId, two.id))).every((x) => x.status === "cancelledByHost"), true);
  for (const [u, e] of [[b, one], [b, two], [c, two], [c, three]] as const) assert.deepEqual(await toldOf(u, e.id), [1, 1, true]);
  const past = await eventOf(d0.id);
  assert.deepEqual([past.status, past.cancelChargePaise], ["published", 0]); // past dates stay
  // Again: nothing left to cancel from a cancelled date.
  assert.equal((await as(a)("POST", `/events/${one.id}/cancel-rest`, { reason: "Hall shut" })).body.error, "notNow");
});

test("API30: cancel-rest takes the preview's dates; a date added since answers 409 changed with the new ids, nothing cancelled or told; the right ids, any order, cancel and tell at once; none sent cancels as before", async () => {
  const a = await join(), b = await join();
  const d0 = await publish(a, { publish: false, startIn: DAY });
  assert.equal((await as(a)("PUT", `/events/${d0.id}/repeat`, { every: "week", count: 14 })).status, 200);
  assert.equal((await as(a)("POST", `/events/${d0.id}/publish`)).status, 200);
  const seriesId = (await eventOf(d0.id)).seriesId!;
  const rows = (await t.db.select().from(events).where(eq(events.seriesId, seriesId))).sort((x, y) => x.seriesIndex! - y.seriesIndex!);
  assert.equal(rows.length, 12);
  const [tier] = await t.db.select().from(ticketTypes).where(eq(ticketTypes.eventId, rows[1]!.id));
  const one = { id: rows[1]!.id, hostId: d0.hostId, tier: tier!.id };
  await buy(b, one);
  t.tick(DAY + 3 * HOUR); // date 0 is over: room for one more date
  const seen = (await as(a)("GET", `/events/${one.id}/rest`)).body as RestPreview;
  assert.equal(seen.dates.length, 11);
  const added = await as(a)("POST", `/series/${seriesId}/more`); // nobody has bought it: the totals stay as seen
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.equal(added.body.length, 1);

  const saw = { reason: "Hall shut", backPaise: seen.backPaise, chargePaise: seen.chargePaise, dateIds: seen.dates.map((d) => d.id) };
  const no = await as(a)("POST", `/events/${one.id}/cancel-rest`, saw);
  assert.deepEqual([no.status, no.body.error, no.body.backPaise, no.body.chargePaise, no.body.tickets], [409, "changed", seen.backPaise, seen.chargePaise, 1]);
  assert.deepEqual(no.body.dateIds, [...saw.dateIds, added.body[0].id]);
  assert.deepEqual(no.body.dateIds, ((await as(a)("GET", `/events/${one.id}/rest`)).body as RestPreview).dates.map((d) => d.id));
  for (const id of no.body.dateIds) assert.equal((await eventOf(id)).status, "published");
  assert.deepEqual(await toldOf(b, one.id), [0, 0, false]);
  // Not a uuid, or none: a bad body.
  assert.equal((await as(a)("POST", `/events/${one.id}/cancel-rest`, { ...saw, dateIds: [] })).status, 400);
  assert.equal((await as(a)("POST", `/events/${one.id}/cancel-rest`, { ...saw, dateIds: ["x"] })).status, 400);

  const ok = await as(a)("POST", `/events/${one.id}/cancel-rest`, { ...saw, dateIds: [...no.body.dateIds].reverse() });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(ok.body.map((e: { id: string }) => e.id), no.body.dateIds);
  assert.deepEqual(await toldOf(b, one.id), [1, 1, true]);

  // An app from before API30 sends no dates: as before.
  const lone = await publish(a);
  await buy(b, lone);
  assert.equal((await as(a)("POST", `/events/${lone.id}/cancel-rest`, { reason: "Hall shut" })).status, 200);
  assert.deepEqual(await toldOf(b, lone.id), [1, 1, true]);
});

test("API30: a holder's notice that fails to write leaves the cancel standing and its job not done; the rest are told, and the next claim tells the one left, nobody twice", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const e = await publish(a);
  for (const u of [b, c, d]) await buy(u, e);
  // The cancel's own run, on an app with this notify: the second holder's write fails, the others are written for real.
  // As the real notifier, it throws only inside a transaction; on its own it logs and returns, so a run that told each
  // holder without one would mark the job done with the second untold.
  const tried: string[] = [];
  const flaky: Notify = async (x, tx) => {
    tried.push("userId" in x.to ? x.to.userId! : "");
    if (tried.length !== 2) return t.notify(x, tx);
    if (tx) throw new Error("no write");
    console.error(`[notify] ${x.kind} not written (error)`);
  };
  const res = await eventsRoutes({ db: t.db, store: t.store, secret: t.secret, notify: flaky, now: t.now }).request(`/events/${e.id}/cancel`, {
    method: "POST",
    headers: { authorization: `Bearer ${a.access}`, "content-type": "application/json" },
    body: JSON.stringify({ reason: "Rain" }),
  });
  assert.equal(res.status, 200);
  assert.equal((await eventOf(e.id)).status, "cancelled");
  const job = async () => (await t.db.select().from(noticeJobs).where(eq(noticeJobs.eventId, e.id)))[0]!;
  const told = async (userId: string) => {
    const key = `eventCancelled:${userId}:${e.id}`;
    return [(await t.db.select().from(inboxItems).where(eq(inboxItems.dedupeKey, key))).length, (await t.db.select().from(deliveries).where(eq(deliveries.dedupeKey, key))).length];
  };
  await t.deliver(); // waits for that run; the job is still claimed, so this pass leaves it
  const [first, second, third] = tried;
  assert.deepEqual([...tried].sort(), [b.me.id, c.me.id, d.me.id].sort());
  assert.deepEqual([(await job()).doneAt, (await job()).attempts], [null, 1]);
  // The one after the failure is still told.
  const once = [await told(first!), await told(third!)];
  for (const [inbox, rows] of once) {
    assert.equal(inbox, 1);
    assert.ok(rows! > 0);
  }
  assert.deepEqual(await told(second!), [0, 0]);
  // Once the claim lapses, a worker pass (the real notify) tells the second; the others' rows are the same ones.
  t.tick(5 * 60_000);
  await t.deliver();
  assert.notEqual((await job()).doneAt, null);
  assert.equal((await job()).attempts, 2);
  assert.deepEqual([await told(first!), await told(third!)], once);
  assert.equal((await told(second!))[0], 1);
  const paid = t.notices.filter((x) => x.kind === "eventCancelled" && x.key === e.id && "userId" in x.to && x.to.userId === second);
  assert.deepEqual(paid.at(-1)!.data, { eventId: e.id, title: "Open Mic Night", reason: "Rain", hostName: (await t.db.select().from(hosts).where(eq(hosts.id, e.hostId)))[0]!.name, refundPaise: 103000 });
  // Done: no pass runs it again.
  t.tick(5 * 60_000);
  await t.deliver();
  assert.equal((await job()).attempts, 2);
});

test("API30: the cancel takes no holder's row: it answers while one is locked elsewhere, and that holder is told once it's let go", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  await buy(b, e);
  // b's row held for update on another connection until `release`.
  let release!: () => void, held!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const ready = new Promise<void>((r) => (held = r));
  const lock = t.db.transaction(async (tx) => {
    await tx.execute(sql`select 1 from users where id = ${b.me.id} for update`);
    held();
    await gate;
  });
  await Promise.race([ready, lock]); // a lock that failed fails here, not by hanging
  try {
    const hung = wait(10_000, "hung", { ref: false });
    const res = await Promise.race([as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain" }), hung]);
    assert.notEqual(res, "hung", "the cancel waited on a holder's row");
    assert.equal((res as { status: number }).status, 200);
    assert.equal((await eventOf(e.id)).status, "cancelled");
    const key = `eventCancelled:${b.me.id}:${e.id}`;
    assert.equal((await t.db.select().from(inboxItems).where(eq(inboxItems.dedupeKey, key))).length, 0); // its notice waits on the row
  } finally {
    release();
    await lock;
  }
  assert.deepEqual(await toldOf(b, e.id), [1, 1, true]);
});

test("API30: a notice-job claim that fails is logged and claims nothing; a job tried 20 times is left alone, one tried 19 runs once more", async () => {
  await runNoticeJobs({ db: t.db, notify: t.notify, now: t.now, id: "not-a-uuid" }); // the claim fails (22P02): resolves
  const a = await join(), b = await join();
  const e = await publish(a);
  const at = new Date(t.now());
  const [j] = await t.db
    .insert(noticeJobs)
    .values({ kind: "eventCancelled", eventId: e.id, data: { holders: [b.me.id], back: [], title: "Open Mic Night", reason: "Rain" }, runAt: at, createdAt: at, attempts: 20 })
    .returning();
  const job = async () => (await t.db.select().from(noticeJobs).where(eq(noticeJobs.id, j!.id)))[0]!;
  assert.deepEqual(await toldOf(b, e.id), [1, 0, false]);
  assert.deepEqual([(await job()).attempts, (await job()).doneAt], [20, null]);
  await t.db.update(noticeJobs).set({ attempts: 19 }).where(eq(noticeJobs.id, j!.id));
  assert.deepEqual(await toldOf(b, e.id), [1, 1, true]);
  assert.equal((await job()).attempts, 20);
  assert.notEqual((await job()).doneAt, null);
});
