import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { Ticket } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { bookings, events, hosts, payments, refunds, staffGrants } from "../db/schema.ts";
import { razorpay, type RzPayment, type RzRefund } from "../payments/razorpay.ts";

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
