import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { DoorPage, DoorSale, DoorTickets, PaymentDetail } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { bookings, coupons, doorSales, events, hosts, payments, refunds, staffGrants, teamRoles, ticketTypes, users } from "./db/schema.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";
import { pollPayments } from "./payments/routes.ts";
import { testApp } from "./testkit.ts";

// A walk-in pays at the door on their own phone (EVENT15; door.ts). Razorpay is a fake fetch, as in payments.test.ts.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const rzState = { orders: 0, refunds: [] as RzRefund[], captured: new Map<string, RzPayment[]>(), down: false, calls: [] as string[], beforeOrder: async () => {} };
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const method = init?.method ?? "GET";
  rzState.calls.push(`${method} ${path}`);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (method === "POST" && path === "/orders") {
    const id = `order_${++rzState.orders}`;
    await rzState.beforeOrder();
    return json({ id, amount: body.amount });
  }
  let m = path.match(/^\/orders\/([^/]+)\/payments$/);
  if (m) return rzState.down ? json({ error: { code: "SERVER_ERROR" } }, 500) : json({ items: rzState.captured.get(m[1]!) ?? [] });
  m = path.match(/^\/payments\/([^/]+)$/);
  if (m) return json([...rzState.captured.values()].flat().find((x) => x.id === m![1]));
  m = path.match(/^\/payments\/([^/]+)\/refunds$/);
  if (m) return json({ items: rzState.refunds.filter((r) => r.payment_id === m![1]) });
  m = path.match(/^\/payments\/([^/]+)\/refund$/);
  if (m) {
    const r: RzRefund = { id: `rfnd_${rzState.refunds.length + 1}`, payment_id: m[1]!, amount: body.amount, status: "pending", receipt: body.receipt };
    rzState.refunds.push(r);
    return json(r);
  }
  return json({ error: { code: "NOT_FOUND" } }, 404);
}) as typeof fetch;
const rz = razorpay({ ...KEY, fetch: fakeFetch });

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: rz })));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
let n = 0;
const join = async (name = "Neha Rao", dob = "2000-05-01") => {
  const p = `8${String(7_000_000 + ++n * 19).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob, device });
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const at = (ms: number) => new Date(t.now() + ms);

// A published event under way, with one ticket type, straight in the tables.
let hn = 0;
type Set<T extends { $inferInsert: object }> = Partial<T["$inferInsert"]>;
const publish = async (a: P, tier: Set<typeof ticketTypes> = {}, event: Set<typeof events> = {}, hostId?: string) => {
  hostId ??= (await as(a)("POST", "/hosts", { name: `Walk-in Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body.id as string;
  const id = (await as(a)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body.id as string;
  await t.db.update(events).set({ status: "published", publishedAt: at(-DAY), category: "comedy", startsAt: at(-HOUR), endsAt: at(5 * HOUR), venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", ...event }).where(eq(events.id, id));
  const [k] = await t.db.insert(ticketTypes).values({ eventId: id, name: "General", pricePaise: 30_000, ...tier }).returning();
  return { id, hostId, tier: k!.id };
};
type E = Awaited<ReturnType<typeof publish>>;
const seat = async (a: P, e: E, role: "crew" | "lead", eventId: string | null) => {
  const c = await join("Kabir Singh");
  const now = at(0);
  await t.db.insert(teamRoles).values({ hostId: e.hostId, eventId, role, contact: `+91${c.p}`, userId: c.me.id, addedBy: a.me.id, addedAt: now, acceptedAt: now, startedAt: now });
  return c;
};
const make = (u: P, e: E, quantity = 1) => as(u)("POST", `/hosts/${e.hostId}/events/${e.id}/door-sales`, { ticketTypeId: e.tier, quantity });
const qr = async (u: P, e: E, quantity = 1) => {
  const r = await make(u, e, quantity);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as DoorSale;
};
const read = async (u: P, e: E, s: DoorSale) => {
  const r = await as(u)("GET", `/hosts/${e.hostId}/door-sales/${s.id}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as DoorSale & { payer?: string; reason?: string };
};
const close = (u: P, e: E, s: DoorSale) => as(u)("DELETE", `/hosts/${e.hostId}/door-sales/${s.id}`);
const page = async (s: DoorSale, u?: P) => (await t.call("POST", "/public/door", { link: s.link }, u?.access)).body as DoorPage;
const pay = (u: P, e: E, s?: DoorSale, more: object = {}) =>
  as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity: s?.quantity ?? 1, ...(s && { door: s.link }), ...more });
const book = (u: P, e: E, s?: DoorSale, more: object = {}) =>
  as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: s?.quantity ?? 1, ...(s && { door: s.link }), ...more });
let pn = 0;
const capture = (o: { orderId: string; amountPaise: number }, status = "captured") => {
  const p: RzPayment = { id: `pay_${++pn}`, order_id: o.orderId, status, amount: o.amountPaise, fee: 100, tax: 18 };
  rzState.captured.set(o.orderId, [p]);
  return p;
};
let en = 0;
const hook = async (event: string, p: RzPayment) => {
  const body = JSON.stringify({ event, payload: { payment: { entity: p } } });
  const signature = createHmac("sha256", KEY.webhookSecret).update(body).digest("hex");
  assert.equal((await t.app.request("/razorpay/webhook", { method: "POST", headers: { "x-razorpay-signature": signature, "x-razorpay-event-id": `evt_${++en}` }, body })).status, 200);
};
const land = (o: { orderId: string; amountPaise: number }) => hook("payment.captured", capture(o));
const paymentOf = async (orderId: string) => (await t.db.select().from(payments).where(eq(payments.razorpayOrderId, orderId)))[0]!;
const rowOf = async (s: DoorSale) => (await t.db.select().from(doorSales).where(eq(doorSales.id, s.id)))[0]!;
const bookedBy = (u: P) => t.db.select().from(bookings).where(and(eq(bookings.userId, u.me.id), eq(bookings.status, "confirmed")));
// The whole of an order went back, fee too, with the reason; no ticket.
const wentBack = async (u: P, o: { orderId: string; amountPaise: number }, reason: string) => {
  const p = await paymentOf(o.orderId);
  assert.equal(p.status, "refundPending", reason);
  assert.deepEqual((await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id))).map((r) => [r.amountPaise, r.reason]), [[o.amountPaise, `Couldn't confirm: ${reason}`]]);
  assert.equal((await bookedBy(u)).length, 0);
  assert.ok(t.notices.some((x) => "userId" in x.to && x.to.userId === u.me.id && x.data?.reason === reason), reason);
};

test("a walk-in pays: waiting, paying, paid; then the Door's own admit and undo", async () => {
  const a = await join("Asha Rao"), w = await join("Neha Rao");
  const e = await publish(a, { quantity: 10, perPersonLimit: 4 });
  const crew = await seat(a, e, "crew", e.id);
  const list = (await as(crew)("GET", `/hosts/${e.hostId}/events/${e.id}/door-tickets`)).body as DoorTickets;
  assert.deepEqual(list, { tickets: [{ id: e.tier, name: "General", pricePaise: 30_000, max: 4, left: 10 }], feePlan: "3+2", feeIncluded: false, minAge: null });
  const s = await qr(crew, e, 2);
  const sum = { pricePaise: 60_000, feePaise: 1_800, feeIncluded: false, amountPaise: 61_800 };
  assert.deepEqual([s.state, s.quantity, s.breakdown, s.ticketType], ["waiting", 2, sum, { id: e.tier, name: "General" }]);
  assert.match(s.link, /^[A-Za-z0-9_-]{32}$/);

  const open = await t.call("POST", "/public/door", { link: s.link });
  assert.deepEqual([open.body.state, open.body.quantity, open.body.breakdown, open.body.event.id, open.body.questions, open.body.askNames, open.body.minAge], ["open", 2, sum, e.id, [], false, null]);
  assert.ok(!JSON.stringify(open.body).includes("Kabir"));
  const raw = await t.app.request("/public/door", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link: s.link }) });
  assert.equal(raw.headers.get("cache-control"), "no-store");
  assert.equal((await rowOf(s)).userId, null); // looking takes nothing

  const o = await pay(w, e, s);
  assert.equal(o.status, 201, JSON.stringify(o.body));
  assert.deepEqual(o.body.breakdown, sum);
  assert.deepEqual([(await rowOf(s)).userId, (await paymentOf(o.body.orderId)).doorSaleId], [w.me.id, s.id]);
  const paying = await read(crew, e, s);
  assert.deepEqual([paying.state, paying.payer], ["paying", "Neha"]);
  assert.deepEqual([(await page(s)).state, (await page(s, w)).state], ["used", "open"]);

  await hook("payment.failed", capture(o.body, "failed"));
  const failed = await read(crew, e, s);
  assert.deepEqual([failed.state, failed.payer], ["failed", "Neha"]);
  t.tick(1000);
  const again = await pay(w, e, s); // they try again: a new order on the same QR
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.equal((await read(crew, e, s)).state, "paying");

  await land(again.body);
  const paid = await read(crew, e, s);
  assert.ok(paid.state === "paid");
  const [b] = await bookedBy(w);
  assert.deepEqual([paid.guest.id, paid.guest.name, paid.guest.quantity, paid.guest.admitted], [b!.id, "Neha Rao", 2, 0]); // paid, not in
  assert.deepEqual([b!.source, (await rowOf(s)).bookingId], ["orbit", b!.id]);
  const mine = await page(s, w);
  assert.deepEqual([mine.state, mine.bookingId], ["paid", b!.id]);
  const theirs = await page(s);
  assert.deepEqual([theirs.state, "bookingId" in theirs], ["used", false]);
  assert.equal((await pay(w, e, s)).body.error, "booked");

  const act = (what: string, from: number, total: number) => as(crew)("POST", `/hosts/${e.hostId}/check-in/${paid.guest.id}/${what}`, { from, total });
  assert.equal((await act("admit", 0, 2)).body.admitted, 2);
  const inside = await read(crew, e, s);
  assert.ok(inside.state === "paid" && inside.guest.admitted === 2);
  assert.equal((await act("undo", 2, 0)).body.admitted, 0);
  // Its host cancels the event: the Door never offers to let them in, and says their money is on its way back.
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain" })).status, 200);
  const off = await read(crew, e, s);
  assert.deepEqual([off.state, off.payer, off.reason], ["refunded", "Neha", undefined]);
});

test("a payment on the QR that failed and lands before the QR runs out still gives the ticket, another type booked since or not", async () => {
  const a = await join("Asha Rao"), w = await join();
  const e = await publish(a);
  const [vip] = await t.db.insert(ticketTypes).values({ eventId: e.id, name: "VIP", pricePaise: 50_000 }).returning();
  const o = (await pay(w, e, await qr(a, e))).body;
  await hook("payment.failed", capture(o, "failed"));
  t.tick(MIN);
  await land((await pay(w, { ...e, tier: vip!.id })).body);
  t.tick(MIN);
  await land(o);
  assert.equal((await paymentOf(o.orderId)).status, "paid");
  assert.deepEqual((await bookedBy(w)).map((b) => b.ticketTypeId).sort(), [e.tier, vip!.id].sort());
});

test("HQ reads who made the QR a payment was made on, and nothing on one made elsewhere", async () => {
  const a = await join("Meera Iyer"), w = await join(), x = await join(), hq = await join("Staff Person");
  await t.db.insert(staffGrants).values({ userId: hq.me.id, roleId: t.roles.money, addedBy: hq.me.id, addedAt: at(-2 * DAY), startsAt: at(-DAY) });
  const e = await publish(a);
  const crew = await seat(a, e, "crew", e.id); // Kabir, not the host's owner
  const s = await qr(crew, e);
  const door = (await pay(w, e, s)).body, plain = (await pay(x, e)).body;
  const seen = async (orderId: string) => {
    const r = await as(hq)("GET", `/galaxy/money/payments/${(await paymentOf(orderId)).id}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const text = JSON.stringify(r.body);
    assert.ok(!text.includes("doorSaleId") && !text.includes(s.id) && !text.includes(s.link));
    return (r.body as PaymentDetail).payment;
  };
  assert.equal((await seen(door.orderId)).doorBy, "Kabir Singh");
  assert.equal("doorBy" in (await seen(plain.orderId)), false);
  await t.db.update(users).set({ name: null }).where(eq(users.id, crew.me.id)); // as account deletion leaves it
  assert.equal((await seen(door.orderId)).doorBy, null);
});

test("two people on one QR at once: one gets the order, the other reads used and has none", async () => {
  const a = await join(), people = [await join(), await join(), await join()];
  for (const pricePaise of [30_000, 0]) {
    const e = await publish(a, { pricePaise });
    const s = await qr(a, e);
    const rs = await Promise.all(people.map((u) => (pricePaise ? pay(u, e, s) : book(u, e, s))));
    assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409, 409], JSON.stringify(rs.map((r) => r.body)));
    for (const r of rs) if (r.status === 409) assert.deepEqual([r.body.error, r.body.message], ["doorUsed", "This QR has been used. Ask at the door for a new one."]);
    const won = people[rs.findIndex((r) => r.status === 201)]!;
    assert.equal((await rowOf(s)).userId, won.me.id);
    const made = pricePaise ? await t.db.select().from(payments).where(eq(payments.eventId, e.id)) : await t.db.select().from(bookings).where(eq(bookings.eventId, e.id));
    assert.deepEqual(made.map((r) => r.userId), [won.me.id]);
  }
});

test("one person's two taps at once: one order", async () => {
  const a = await join(), w = await join();
  const e = await publish(a);
  const s = await qr(a, e);
  const rs = await Promise.all([pay(w, e, s), pay(w, e, s)]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 201], JSON.stringify(rs.map((r) => r.body)));
  assert.equal(rs[0]!.body.orderId, rs[1]!.body.orderId);
});

test("the last seat goes online while the walk-in pays: their money goes back whole and the Door says so", async () => {
  const a = await join(), w = await join(), online = await join();
  const e = await publish(a, { quantity: 1 });
  const s = await qr(a, e);
  const o = (await pay(w, e, s)).body, other = (await pay(online, e)).body; // no seat is held against them
  await land(other);
  await land(o);
  await wentBack(w, o, "fewLeft");
  const d = await read(a, e, s);
  assert.deepEqual([d.state, d.reason, d.payer], ["refunded", "fewLeft", "Neha"]);
  assert.equal((await make(a, e)).body.message, "Sold out");
});

test("a QR counts the others still waiting, until they're closed, run out, booked or refunded", async () => {
  const a = await join(), w = await join();
  const e = await publish(a, { quantity: 1 });
  const s = await qr(a, e);
  const no = await make(a, e);
  assert.deepEqual([no.status, no.body.error, no.body.message], [409, "beingPaid", "The last one is being paid for."]);
  await close(a, e, s);
  // Two at once under the ticket type's lock: one QR.
  const rs = await Promise.all([make(a, e), make(a, e)]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409]);
  const two = rs.find((r) => r.status === 201)!.body as DoorSale;
  const o = (await pay(w, e, two)).body;
  t.tick(11 * MIN); // taken, so it waits 30 minutes
  assert.equal((await make(a, e)).body.error, "beingPaid");
  // Its money went back: not waiting any more.
  await t.db.update(payments).set({ status: "refundPending" }).where(eq(payments.razorpayOrderId, o.orderId));
  const three = await qr(a, e);
  t.tick(10 * MIN); // nobody took it: over at exactly 10 minutes
  assert.deepEqual([(await read(a, e, three)).state, (await page(three)).state, (await pay(w, e, three)).body.error], ["ended", "ended", "doorEnded"]);
  await qr(a, e);
  await t.db.update(ticketTypes).set({ quantity: 3 }).where(eq(ticketTypes.id, e.tier));
  assert.deepEqual([(await make(a, e, 3)).body.message, (await make(a, e, 4)).body.message], ["Only 2 left. Others are being paid for.", "Only 3 left"]);
  await qr(a, e, 2);
  assert.equal((await make(a, e)).body.message, "The last 3 are being paid for.");
});

test("a taken QR counts only while its payer's order is on it: one who moved to a second QR counts once", async () => {
  const a = await join(), w = await join();
  const e = await publish(a, { quantity: 4 });
  const first = await qr(a, e, 2);
  const o = (await pay(w, e, first)).body;
  const second = await qr(a, e, 2);
  assert.equal((await make(a, e)).body.error, "beingPaid"); // 2 taken, 2 waiting
  assert.equal((await pay(w, e, second)).body.orderId, o.orderId); // the same order, moved
  const third = await qr(a, e, 2);
  assert.equal((await make(a, e)).body.error, "beingPaid");
  await close(a, e, third);
  // Another count, so a new order: the old one, still tied to the second QR, doesn't count beside it.
  const one = await qr(a, e);
  t.tick(1000);
  assert.equal((await pay(w, e, one)).status, 201);
  await qr(a, e, 3);
  assert.equal((await make(a, e)).body.message, "The last 4 are being paid for.");
});

test("after online sales closed, and after the end until the door closes: the QR pays and settles; without it, refused", async () => {
  const a = await join();
  const HOURS = 3 * HOUR;
  for (const [what, tier, event, online] of [
    ["sales closed", { salesEndAt: -MIN }, 5 * HOUR, "closed"],
    ["ended", {}, -HOUR, "ended"],
  ] as const) {
    const w = await join(), o1 = await join();
    const e = await publish(a, { salesEndAt: "salesEndAt" in tier ? at(tier.salesEndAt) : null }, { startsAt: at(-6 * HOUR), endsAt: at(event) });
    assert.equal(((await as(a)("GET", `/hosts/${e.hostId}/events/${e.id}/door-tickets`)).body as DoorTickets).tickets.length, 1, what);
    const s = await qr(a, e);
    assert.equal((await pay(w, e)).body.error, online, what);
    const o = await pay(w, e, s);
    assert.equal(o.status, 201, `${what} ${JSON.stringify(o.body)}`);
    await land(o.body);
    assert.equal((await read(a, e, s)).state, "paid", what);
    // An ordinary order whose money lands now still goes back.
    const s2 = await qr(a, e);
    const plain = (await pay(o1, e, s2)).body;
    await t.db.update(payments).set({ doorSaleId: null }).where(eq(payments.razorpayOrderId, plain.orderId));
    await land(plain);
    await wentBack(o1, plain, online);
  }
  // The door closes while they pay, and then nothing works.
  const w = await join(), late = await join();
  const e = await publish(a, {}, { startsAt: at(-6 * HOUR), endsAt: at(-HOURS + 10 * MIN) });
  const s = await qr(a, e), s2 = await qr(a, e);
  const o = (await pay(w, e, s)).body;
  await t.db.update(events).set({ endsAt: at(-HOURS - 1000) }).where(eq(events.id, e.id));
  await land(o);
  await wentBack(w, o, "ended");
  assert.equal((await pay(late, e, s2)).body.error, "ended");
  assert.deepEqual([(await page(s2)).state, (await read(a, e, s2)).state], ["ended", "ended"]);
  assert.equal((await make(a, e)).body.message, "Check-in for this event has closed.");
});

test("whoever took a QR can start a payment until 20 minutes after it was made; money lands until 30, then goes back", async () => {
  const a = await join(), w = await join(), x = await join();
  const e = await publish(a);
  const s = await qr(a, e), s2 = await qr(a, e);
  const failed = (await pay(w, e, s)).body, o2 = (await pay(x, e, s2)).body;
  await hook("payment.failed", capture(failed, "failed"));
  t.tick(20 * MIN - 1000); // 19:59
  assert.equal((await page(s, w)).state, "open");
  const o = await pay(w, e, s);
  assert.equal(o.status, 201, JSON.stringify(o.body));
  t.tick(1000); // 20:00
  assert.deepEqual([(await page(s, w)).state, (await pay(w, e, s)).body.error, (await read(a, e, s)).state], ["ended", "doorEnded", "paying"]);
  t.tick(10 * MIN - 1000); // 29:59
  assert.equal((await read(a, e, s2)).state, "paying");
  await land(o.body);
  assert.deepEqual([(await bookedBy(w)).length, (await page(s, w)).state, (await read(a, e, s)).state], [1, "paid", "paid"]);
  t.tick(1000);
  assert.deepEqual([(await page(s2, x)).state, (await read(a, e, s2)).state, (await pay(x, e, s2)).body.error], ["ended", "ended", "doorEnded"]);
  await land(o2);
  await wentBack(x, o2, "doorLate");
  const d = await read(a, e, s2);
  assert.deepEqual([d.state, d.reason], ["refunded", "doorLate"]);
  // The poller goes the same way.
  const y = await join();
  const s3 = await qr(a, e);
  const o3 = (await pay(y, e, s3)).body;
  capture(o3);
  t.tick(6 * MIN);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await read(a, e, s3)).state, "paid");
});

test("no webhook: the Door's read asks Razorpay once in 10 seconds and settles it; Razorpay down, it still answers", async () => {
  const a = await join(), w = await join(), x = await join();
  const e = await publish(a, { quantity: 1 });
  const crew = await seat(a, e, "crew", null);
  const s = await qr(a, e);
  const o = (await pay(w, e, s)).body;
  const asked = () => rzState.calls.filter((c) => c === `GET /orders/${o.orderId}/payments`).length;
  t.tick(20_000);
  await read(a, e, s);
  assert.equal(asked(), 0); // not over 20 seconds old yet
  t.tick(1);
  rzState.down = true;
  assert.equal((await read(a, e, s)).state, "paying");
  rzState.down = false;
  assert.equal(asked(), 1);
  capture(o);
  t.tick(9_000);
  assert.deepEqual((await Promise.all([read(a, e, s), read(crew, e, s)])).map((r) => r.state), ["paying", "paying"]);
  assert.equal(asked(), 1);
  t.tick(1_000);
  await Promise.all([read(a, e, s), read(crew, e, s), read(a, e, s)]);
  assert.equal(asked(), 2);
  assert.equal((await read(a, e, s)).state, "paid");
  assert.equal((await bookedBy(w)).length, 1);
  t.tick(MIN);
  await read(a, e, s);
  assert.equal(asked(), 2); // booked: nothing left to ask
  // An unpaid one is asked about until 5 minutes after its 30, and not from then.
  await t.db.update(ticketTypes).set({ quantity: 2 }).where(eq(ticketTypes.id, e.tier));
  const y = await join();
  const old = await qr(a, e);
  const left = (await pay(y, e, old)).body;
  const n = () => rzState.calls.filter((c) => c === `GET /orders/${left.orderId}/payments`).length;
  t.tick(35 * MIN - 1);
  assert.equal((await read(a, e, old)).state, "ended");
  assert.equal(n(), 1);
  t.tick(MIN);
  await read(a, e, old);
  assert.equal(n(), 1);
  // Settled there with no seat left, the refund goes out too.
  await t.db.update(ticketTypes).set({ quantity: 2 }).where(eq(ticketTypes.id, e.tier));
  const s2 = await qr(a, e);
  const o2 = (await pay(x, e, s2)).body;
  await t.db.update(ticketTypes).set({ quantity: 1 }).where(eq(ticketTypes.id, e.tier));
  const p2 = capture(o2);
  t.tick(21_000);
  assert.equal((await read(a, e, s2)).state, "refunded");
  assert.ok(rzState.refunds.some((r) => r.payment_id === p2.id && r.amount === o2.amountPaise));
});

test("closing: before anyone took it, it ends; after, it's theirs and still settles", async () => {
  const a = await join(), w = await join();
  const e = await publish(a);
  const s = await qr(a, e);
  assert.deepEqual([(await close(a, e, s)).body.state, (await close(a, e, s)).status], ["ended", 200]);
  assert.equal((await pay(w, e, s)).body.error, "doorEnded");
  assert.equal((await rowOf(s)).userId, null);
  const s2 = await qr(a, e);
  const o = (await pay(w, e, s2)).body;
  const no = await close(a, e, s2);
  assert.deepEqual([no.status, no.body.state, (await rowOf(s2)).closedAt], [200, "paying", null]);
  await land(o);
  assert.equal((await read(a, e, s2)).state, "paid");
});

test("who works the door: Admin, lead, Desk and Crew; Crew of another event, a stranger and a removed seat get 404", async () => {
  const a = await join(), stranger = await join();
  const e = await publish(a), other = await publish(a, {}, {}, e.hostId), elsewhere = await publish(a);
  const crew = await seat(a, e, "crew", e.id), lead = await seat(a, e, "lead", e.id), desk = await seat(a, e, "crew", null), theirs = await seat(a, e, "crew", other.id);
  const s = await qr(a, e);
  const all = (u: P, x = e) => [
    as(u)("GET", `/hosts/${x.hostId}/events/${e.id}/door-tickets`), make(u, { ...e, hostId: x.hostId }), as(u)("GET", `/hosts/${x.hostId}/door-sales/${s.id}`), close(u, x, s),
  ];
  for (const u of [crew, lead, desk, a]) assert.deepEqual((await Promise.all(all(u))).map((r) => r.status), [200, 201, 200, 200]);
  await t.db.update(teamRoles).set({ endedAt: at(0) }).where(eq(teamRoles.userId, crew.me.id));
  for (const u of [theirs, stranger, crew]) assert.deepEqual((await Promise.all(all(u))).map((r) => r.status), [404, 404, 404, 404]);
  assert.deepEqual((await Promise.all(all(a, elsewhere))).map((r) => r.status), [404, 404, 404, 404]); // another host in the path
  assert.equal((await as(a)("GET", `/hosts/${e.hostId}/door-sales/${randomUUID()}`)).status, 404);
  assert.equal((await t.call("GET", `/hosts/${e.hostId}/door-sales/${s.id}`)).status, 401);
  assert.equal((await t.call("POST", "/public/door", { link: "x".repeat(32) })).status, 404);
  assert.equal((await pay(stranger, e, { ...s, link: "x".repeat(32) })).status, 404);
});

test("an open online order is used again and tied to the QR; an ordinary pay keeps the tie for the QR's 20 minutes, then drops it", async () => {
  const a = await join(), w = await join(), x = await join();
  const e = await publish(a);
  const first = (await pay(w, e)).body;
  const s = await qr(a, e);
  const tied = await pay(w, e, s);
  assert.deepEqual([tied.status, tied.body.orderId, tied.body.already], [200, first.orderId, true]);
  assert.deepEqual([(await paymentOf(first.orderId)).doorSaleId, (await rowOf(s)).userId], [s.id, w.me.id]);
  assert.equal((await read(a, e, s)).state, "paying");
  t.tick(20 * MIN - 1);
  assert.equal((await pay(w, e)).body.orderId, first.orderId);
  assert.equal((await paymentOf(first.orderId)).doorSaleId, s.id); // so the Door still hears it's paid
  t.tick(1);
  assert.equal((await pay(w, e)).body.orderId, first.orderId);
  assert.equal((await paymentOf(first.orderId)).doorSaleId, null);
  // Someone else's QR leaves their own order as it was.
  const mine = (await pay(x, e)).body;
  assert.equal((await pay(x, e, s)).body.error, "doorUsed");
  assert.deepEqual([(await paymentOf(mine.orderId)).doorSaleId, (await paymentOf(mine.orderId)).status], [null, "created"]);
});

test("a free ticket through the QR books at once and is let in the same way; a priced one isn't free", async () => {
  const a = await join(), w = await join(), x = await join();
  const e = await publish(a, { pricePaise: 0, salesEndAt: at(-MIN) });
  const s = await qr(a, e, 2);
  assert.deepEqual([s.breakdown, (await page(s)).breakdown], [null, null]);
  assert.equal((await book(w, e)).body.error, "closed"); // online
  assert.equal((await pay(w, e, s)).body.error, "free");
  const b = await book(w, e, s);
  assert.equal(b.status, 201, JSON.stringify(b.body));
  const row = await rowOf(s);
  assert.deepEqual([row.userId, row.bookingId], [w.me.id, b.body.id]);
  const d = await read(a, e, s);
  assert.ok(d.state === "paid" && d.guest.quantity === 2);
  assert.equal((await as(a)("POST", `/hosts/${e.hostId}/check-in/${d.guest.id}/admit`, { from: 0, total: 2 })).body.admitted, 2);
  assert.equal((await book(x, e, s)).body.error, "doorUsed");
  const priced = await publish(a);
  assert.equal((await book(x, priced, await qr(a, priced))).body.error, "paidLater");
});

test("a needed question must be answered, sent or not; a refusal takes nothing", async () => {
  const a = await join(), w = await join(), x = await join();
  const q = (ask: string, must: boolean) => ({ id: randomUUID(), kind: "text" as const, ask, must, tickets: null });
  const must = q("Your college?", true);
  const e = await publish(a, {}, { questions: [must, q("Anything else?", false)] });
  const free = await publish(a, { pricePaise: 0 }, { questions: [must] });
  const s = await qr(a, e), f = await qr(a, free);
  assert.deepEqual((await page(s)).questions.map((x) => x.ask), ["Your college?"]);
  for (const more of [{}, { answers: [] }]) {
    assert.equal((await pay(w, e, s, more)).body.error, "answers");
    assert.equal((await book(w, free, f, more)).body.error, "answers");
  }
  assert.deepEqual([(await rowOf(s)).userId, (await rowOf(f)).userId], [null, null]);
  const answers = [{ q: must.id, ask: must.ask, answer: "JNTU" }];
  assert.equal((await pay(x, e, s, { answers })).status, 201);
  assert.equal((await book(x, free, f, { answers })).status, 201);
});

test("an open online order keeps its answers on a QR that sent none; sent, they replace; a needed one on neither is refused", async () => {
  const a = await join(), w = await join(), x = await join();
  const must = { id: randomUUID(), kind: "text" as const, ask: "Your college?", must: true, tickets: null };
  const more = { ...must, id: randomUUID(), ask: "Anything else?", must: false };
  const e = await publish(a, {}, { questions: [must, more] });
  const answer = (q: typeof must, text: string) => ({ q: q.id, ask: q.ask, answer: text });
  const kept = [answer(must, "JNTU"), answer(more, "Veg")];
  const o = (await pay(w, e, undefined, { answers: kept })).body;
  const s = await qr(a, e);
  assert.equal((await pay(w, e, s)).body.orderId, o.orderId);
  let row = await paymentOf(o.orderId);
  assert.deepEqual([row.doorSaleId, row.answers], [s.id, kept]);
  assert.equal((await pay(w, e, s, { answers: [answer(must, "OU")] })).status, 200);
  assert.deepEqual((await paymentOf(o.orderId)).answers, [answer(must, "OU")]);
  // From an app before the questions: an order with none.
  const bare = (await pay(x, e)).body;
  const s2 = await qr(a, e);
  assert.equal((await pay(x, e, s2)).body.error, "answers");
  row = await paymentOf(bare.orderId);
  assert.deepEqual([row.doorSaleId, (await rowOf(s2)).userId], [null, null]);
});

test("an open coupon order, then the QR: a new full-price order, tied, the same amount on the page, the Door and the order", async () => {
  const a = await join(), w = await join();
  const e = await publish(a);
  await t.db.insert(coupons).values({ eventId: e.id, code: "ROAST20", percent: 20, createdBy: a.me.id, createdAt: at(0), updatedAt: at(0) });
  const cheap = (await pay(w, e, undefined, { coupon: "ROAST20" })).body;
  const s = await qr(a, e);
  const o = await pay(w, e, s);
  assert.equal(o.status, 201, JSON.stringify(o.body));
  assert.ok(o.body.amountPaise > cheap.amountPaise);
  assert.deepEqual([(await paymentOf(cheap.orderId)).status, (await paymentOf(o.body.orderId)).doorSaleId], ["expired", s.id]);
  const sum = { pricePaise: 30_000, feePaise: 900, feeIncluded: false, amountPaise: 30_900 };
  assert.deepEqual([o.body.breakdown, (await page(s, w)).breakdown, (await read(a, e, s)).breakdown], [sum, sum, sum]);
});

test("/verify on a door order after online sales closed books", async () => {
  const a = await join(), w = await join();
  const e = await publish(a);
  const s = await qr(a, e);
  const o = (await pay(w, e, s)).body;
  await t.db.update(ticketTypes).set({ salesEndAt: at(-1) }).where(eq(ticketTypes.id, e.tier));
  const p = capture(o);
  const signature = createHmac("sha256", KEY.keySecret).update(`${o.orderId}|${p.id}`).digest("hex");
  const v = await as(w)("POST", `/payments/${o.orderId}/verify`, { paymentId: p.id, signature });
  assert.deepEqual([v.status, v.body.status], [200, "paid"], JSON.stringify(v.body));
  assert.equal((await read(a, e, s)).state, "paid");
});

test("the wrong ticket, count or event, or a coupon with a QR, is refused", async () => {
  const a = await join(), w = await join();
  const e = await publish(a), other = await publish(a);
  await t.db.insert(coupons).values({ eventId: e.id, code: "ROAST20", percent: 20, createdBy: a.me.id, createdAt: at(0), updatedAt: at(0) });
  const [vip] = await t.db.insert(ticketTypes).values({ eventId: e.id, name: "VIP", pricePaise: 50_000 }).returning();
  const s = await qr(a, e, 2);
  for (const r of [await pay(w, e, s, { quantity: 1 }), await pay(w, e, s, { ticketTypeId: vip!.id }), await pay(w, other, s)]) assert.deepEqual([r.status, r.body.error], [409, "doorChanged"]);
  for (const go of [pay, book]) assert.equal((await go(w, e, s, { coupon: "ROAST20" })).status, 400);
  assert.equal((await rowOf(s)).userId, null);
});

test("21+: one a QR, and the account's date of birth is checked; raised after the QR was made too", async () => {
  const a = await join(), old = await join(), young = await join("Tara Rao", new Date(Date.now() - 19 * 366 * DAY).toISOString().slice(0, 10));
  const e = await publish(a, {}, { minAge: 21 });
  assert.equal(((await as(a)("GET", `/hosts/${e.hostId}/events/${e.id}/door-tickets`)).body as DoorTickets).tickets[0]!.max, 1);
  assert.equal((await make(a, e, 2)).body.error, "tooMany");
  const s = await qr(a, e);
  assert.equal((await page(s)).minAge, 21);
  const no = await pay(young, e, s);
  assert.deepEqual([no.status, no.body.error, (await rowOf(s)).userId], [403, "tooYoung", null]);
  assert.equal((await pay(old, e, s)).status, 201);
  const f = await publish(a);
  const two = await qr(a, f, 2);
  await t.db.update(events).set({ minAge: 21 }).where(eq(events.id, f.id));
  assert.equal((await pay(old, f, two)).body.error, "tooMany");
});

test("API39 with a QR: another order that may still be paid holds it back, and the QR stays free", async () => {
  const a = await join(), w = await join(), x = await join();
  const e = await publish(a);
  const first = (await pay(w, e)).body;
  capture(first, "created");
  const s = await qr(a, e, 2);
  const no = await pay(w, e, s);
  assert.deepEqual([no.status, no.body.error, (await rowOf(s)).userId], [409, "payOpen", null]);
  assert.equal((await pay(x, e, s)).status, 201);
});

test("no QR: too early, closed, a draft, cancelled, a paused host, a team ticket, not on sale, over the limit, 60 an hour", async () => {
  const a = await join();
  const e = await publish(a, { perPersonLimit: 3 });
  const why = async (x: E, quantity = 1) => (await make(a, x, quantity)).body.error;
  assert.equal(await why(e, 4), "tooMany");
  assert.equal((await make(a, e, 11)).status, 400);
  assert.equal(await why(await publish(a, {}, { startsAt: at(2 * DAY), endsAt: at(3 * DAY) }, e.hostId)), "early");
  assert.equal(await why(await publish(a, {}, { startsAt: at(-DAY), endsAt: at(-4 * HOUR) }, e.hostId)), "ended");
  assert.equal(await why(await publish(a, {}, { status: "draft" }, e.hostId)), "notPublished");
  assert.equal(await why(await publish(a, {}, { status: "cancelled" }, e.hostId)), "cancelled");
  const later = await publish(a, { salesStartAt: at(HOUR) }, {}, e.hostId);
  assert.equal(await why(later), "notOpen");
  const team = await publish(a, { team: true }, { category: "hackathons" }, e.hostId);
  assert.equal(await why(team), "teamTicket");
  for (const x of [later, team]) assert.deepEqual((await as(a)("GET", `/hosts/${x.hostId}/events/${x.id}/door-tickets`)).body.tickets, []);
  assert.equal((await make(a, { ...e, tier: later.tier })).status, 404);
  const paused = await publish(a);
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, paused.hostId));
  assert.equal(await why(paused), "hostClosed");
  const b = await join();
  const mine = await publish(b);
  for (let i = 0; i < 5; i++) assert.equal((await make(b, mine, 10)).status, 201);
  await t.db.update(ticketTypes).set({ perPersonLimit: 9 }).where(eq(ticketTypes.id, mine.tier));
  for (let i = 0; i < 10; i++) assert.equal((await make(b, mine, 10)).body.error, "tooMany"); // a refusal isn't counted
  for (let i = 0; i < 45; i++) assert.equal((await make(b, mine)).status, 201);
  const burst = await Promise.all(Array.from({ length: 20 }, () => make(b, mine))); // the last 10 of 60, at once
  assert.deepEqual([201, 429].map((x) => burst.filter((r) => r.status === x).length), [10, 10]);
});

test("a ticket type with QRs but no orders can be deleted; a cancelled event ends its QRs and refunds what lands; a deleted account", async () => {
  const a = await join(), w = await join(), gone = await join();
  const e = await publish(a, {}, { startsAt: at(HOUR) });
  await t.db.insert(ticketTypes).values({ eventId: e.id, name: "VIP" });
  const s = await qr(a, e);
  assert.equal((await as(a)("DELETE", `/events/${e.id}/tickets/${e.tier}`)).status, 204);
  assert.deepEqual([(await as(a)("GET", `/hosts/${e.hostId}/door-sales/${s.id}`)).status, (await t.call("POST", "/public/door", { link: s.link })).status], [404, 404]);

  const f = await publish(a, {}, { startsAt: at(HOUR) });
  const one = await qr(a, f), waiting = await qr(a, f), theirs = await qr(a, f);
  const o = (await pay(w, f, one)).body, og = (await pay(gone, f, theirs)).body;
  await t.db.update(users).set({ deletionRequestedAt: at(-DAY), deletionDueAt: at(-1) }).where(eq(users.id, gone.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  assert.equal((await read(a, f, theirs)).payer, null);
  await land(og);
  await wentBack(gone, og, "signedOut");
  assert.equal((await as(a)("POST", `/events/${f.id}/cancel`, { reason: "Rain" })).status, 200);
  assert.deepEqual([(await page(waiting)).state, (await read(a, f, waiting)).state], ["ended", "ended"]);
  assert.equal((await pay(w, f, one)).body.error, "cancelled");
  await land(o);
  await wentBack(w, o, "cancelled");
  assert.equal((await read(a, f, one)).state, "refunded");
});

test("a demo event for app review: money on its QR goes straight back", async () => {
  const a = await join(), w = await join();
  const e = await publish(a);
  await t.db.update(users).set({ review: "guest1" }).where(eq(users.id, a.me.id));
  const s = await qr(a, e);
  const o = (await pay(w, e, s)).body;
  await land(o);
  await wentBack(w, o, "demo");
  const d = await read(a, e, s);
  assert.deepEqual([d.state, d.reason], ["refunded", "demo"]);
});

test("taking a QR waits its turn: it's the last lock, so money landing on another and a new order never deadlock", async () => {
  const a = await join(), people: P[] = [];
  for (let i = 0; i < 6; i++) people.push(await join());
  const e = await publish(a, { quantity: 50 });
  const crew = await seat(a, e, "crew", e.id);
  const sales: DoorSale[] = [];
  for (const _ of people) sales.push(await qr(a, e));
  const orders = await Promise.all(people.map((u, i) => pay(u, e, sales[i])));
  // Everything at once: money landing, the same person tapping again, the crew member buying one while making QRs, closes.
  const rs = await Promise.all([
    ...orders.map((o) => land(o.body)),
    ...people.map((u, i) => pay(u, e, sales[i])),
    pay(crew, e), make(crew, e), make(crew, e), ...sales.map((s) => close(a, e, s)), ...sales.map((s) => read(a, e, s)),
  ]);
  for (const r of rs) if (r && "status" in r) assert.ok([200, 201, 409].includes(r.status as number), JSON.stringify(r));
  for (const s of sales) assert.equal((await read(a, e, s)).state, "paid");
});

// ---------- Locks: a row held by another transaction, and two requests seen waiting behind it before it lets go ----------

let holder = 0; // the backend holding the row
// n requests waiting behind the held row, or behind one that is. Not any lock in the database: a passing wait on another
// row would count, and the second request could then get to this one first.
const blocked = async (n: number) => {
  for (const until = Date.now() + 5000; Date.now() < until; await new Promise((r) => setTimeout(r, 20))) {
    const [r] = (await t.db.execute(sql`with recursive w as materialized (select pid, pg_blocking_pids(pid) as by from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'),
      behind as (select pid from w where ${holder}::int = any(by) union select w.pid from w join behind b on b.pid = any(w.by))
      select count(*)::int as n from behind`)) as unknown as { n: number }[];
    if (r!.n >= n) return;
  }
  assert.fail(`never saw ${n} waiting`);
};
type Held = typeof ticketTypes | typeof doorSales;
// Holds the row for update while `run` goes on, and always lets go. `run` answers the requests it started, awaited after.
const holding = async <T extends unknown[]>(table: Held, id: string, run: () => Promise<{ [K in keyof T]: Promise<T[K]> }>): Promise<T> => {
  let free!: () => void, got!: () => void;
  const gate = new Promise<void>((r) => (free = r)), held = new Promise<void>((r) => (got = r));
  const side = t.db.transaction(async (tx) => {
    const [r] = (await tx.execute(sql`select pg_backend_pid() as pid from ${table} where ${table.id} = ${id} for update`)) as unknown as { pid: number }[];
    holder = r!.pid;
    got();
    await gate;
  });
  await Promise.race([held, side]);
  let started: { [K in keyof T]: Promise<T[K]> };
  try {
    // A limit on it all, as a wrong lock order leaves a request in `run` waiting for the row this holds.
    let late!: NodeJS.Timeout;
    started = await Promise.race([run(), new Promise<never>((_, no) => (late = setTimeout(() => no(new Error("stuck behind the held row")), 10_000)))]).finally(() => clearTimeout(late));
  } finally {
    free();
    await side;
  }
  return (await Promise.all(started)) as T;
};
type Res = Awaited<ReturnType<typeof pay>>;
// A pay stopped as Razorpay makes its order, past its first checks; `go` lets it on to write the order.
const paused = async (u: P, e: E, s: DoorSale) => {
  let go!: () => void, there!: () => void;
  const gate = new Promise<void>((r) => (go = r)), at = new Promise<void>((r) => (there = r));
  rzState.beforeOrder = async () => { there(); await gate; };
  const answer = pay(u, e, s);
  await Promise.race([at, answer]);
  rzState.beforeOrder = async () => {};
  return { answer, go };
};

test("locks: money landing and another person's pay on one QR, behind the ticket type's row or the QR's, in both orders", async () => {
  for (const [name, table] of [["ticket", ticketTypes], ["QR", doorSales]] as const)
    for (const first of ["money", "pay"] as const) {
      const what = `${name} held, ${first} first`;
      const a = await join(), w = await join(), x = await join();
      const e = await publish(a);
      const s = await qr(a, e);
      const p = await paused(x, e, s); // it saw the QR open
      const o = (await pay(w, e, s)).body; // and w took it
      const [, no] = await holding<[void, Res]>(table, name === "ticket" ? e.tier : s.id, async () => {
        let money: Promise<void>;
        if (first === "money") { money = land(o); await blocked(1); p.go(); }
        else { p.go(); await blocked(1); money = land(o); }
        await blocked(2);
        // Waiting for the ticket type, neither holds the QR: it's the last lock.
        if (name === "ticket") await t.db.transaction((tx) => tx.execute(sql`select 1 from door_sales where id = ${s.id} for update nowait`));
        return [money, p.answer];
      });
      assert.deepEqual([no.status, no.body.error], [409, "doorUsed"], what);
      assert.equal((await read(a, e, s)).state, "paid", what);
      assert.deepEqual([(await bookedBy(w)).length, (await bookedBy(x)).length], [1, 0], what);
      assert.equal((await t.db.select().from(payments).where(eq(payments.userId, x.me.id))).length, 0, what);
    }
});

test("locks: a pay and a close on one QR: whichever got there first has it", async () => {
  for (const first of ["pay", "close"] as const) {
    const a = await join(), w = await join();
    const e = await publish(a);
    const s = await qr(a, e);
    const [paid, shut] = await holding<[Res, Res]>(doorSales, s.id, async () => {
      const one = first === "pay" ? pay(w, e, s) : close(a, e, s);
      await blocked(1);
      const two = first === "pay" ? close(a, e, s) : pay(w, e, s);
      await blocked(2);
      return first === "pay" ? [one, two] : [two, one];
    });
    const row = await rowOf(s);
    if (first === "pay") assert.deepEqual([paid.status, shut.status, shut.body.state, row.userId, row.closedAt], [201, 200, "paying", w.me.id, null]);
    else assert.deepEqual([paid.body.error, shut.status, shut.body.state, row.userId], ["doorEnded", 200, "ended", null]);
  }
  // Behind the ticket type's row only the pay waits: the close goes through, so the pay finds it closed.
  const a = await join(), w = await join();
  const e = await publish(a);
  const s = await qr(a, e);
  const p = await paused(w, e, s);
  const [no] = await holding<[Res]>(ticketTypes, e.tier, async () => {
    p.go();
    await blocked(1);
    assert.equal((await close(a, e, s)).body.state, "ended");
    return [p.answer];
  });
  assert.deepEqual([no.body.error, (await rowOf(s)).userId], ["doorEnded", null]);
});
