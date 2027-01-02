import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { type EventEarnings, feeTerms, HOST_AGREEMENT, MySlot, type SlotTicket, PHONE_HEADER } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { keyed } from "./http.ts";
import { words } from "./notification-emails.ts";
import { testApp } from "./testkit.ts";
import { auditLog, bookings, documents, events, failedWebhooks, hosts, inboxItems, payoutAccounts, payments, payouts, razorpayEvents, refundRequests, refunds, sessions, signatures, staffGrants, stationClaims, stations, teamRoles, ticketTypes, users } from "./db/schema.ts";
import { galaxyEventsRoutes } from "./events/galaxy.ts";
import { askable, askPayout, cancelCharge, earningsOf, holdOf, moneyRoutes, spread, venueEarningsOf } from "./payments/galaxy.ts";
import { paymentsRoutes, pollPayments, sendRefund } from "./payments/routes.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";

// Paying (Money flow; X2): orders, verify, webhook, settle, the poller, and Galaxy's Money routes. Razorpay is a fake
// fetch below: no test reaches the network.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");

// Razorpay as these tests need it: orders, payments captured on them, refunds (pending until a test processes them).
const rzState = { orders: 0, refunds: [] as RzRefund[], captured: new Map<string, RzPayment[]>(), refundFails: false, ordersDown: false, calls: [] as string[] };
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const method = init?.method ?? "GET";
  rzState.calls.push(`${method} ${path}`);
  assert.equal((init?.headers as Record<string, string>).authorization, `Basic ${Buffer.from(`${KEY.keyId}:${KEY.keySecret}`).toString("base64")}`);
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (method === "POST" && path === "/orders") {
    assert.equal(body.payment_capture, 1);
    return json({ id: `order_${++rzState.orders}`, amount: body.amount, receipt: body.receipt });
  }
  let m = path.match(/^\/orders\/([^/]+)\/payments$/);
  if (m && rzState.ordersDown) return json({ error: { code: "SERVER_ERROR" } }, 500);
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
    if (rzState.refundFails) return json({ error: { code: "SERVER_ERROR" } }, 500);
    const r: RzRefund = { id: `rfnd_${rzState.refunds.length + 1}`, payment_id: m[1]!, amount: body.amount, status: "pending", receipt: body.receipt, notes: body.notes };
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
let n = 0;
const phone = () => `8${String(7_000_000 + ++n * 13).padStart(9, "0")}`;
const HOUR = 3600_000, DAY = 24 * HOUR, MIN = 60_000;

// `headers`: sent with the sign-up's last step, as the app sends PHONE_HEADER.
const join = async (p = phone(), headers?: Record<string, string>) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device }, undefined, headers);
  return { p, ...s.body } as { p: string; access: string; refresh: string; device: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const give = (u: P, feature: "money" | "people" | "hosts") =>
  t.db.insert(staffGrants).values({ userId: u.me.id, roleId: t.roles[feature], addedBy: u.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });

const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
let hn = 0;
// A published event with one paid ticket type, on its own host or on `hostId`.
const publish = async (u: P, tier: object = {}, hostId?: string) => {
  const h = hostId ? { id: hostId } : ((await as(u)("POST", "/hosts", { name: `Pay Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string });
  const e = (await as(u)("POST", `/hosts/${h.id}/events`, { title: "Open Mic Night" })).body as { id: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(DAY), endsAt: iso(DAY + 2 * HOUR), place })).status, 200);
  const r = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 120000, ...tier });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, hostId: h.id, tier: r.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;
const pay = (u: P, e: E, quantity = 1) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity });
let pn = 0;
// Razorpay takes the money on an order: answers the payment, which the fake then lists on the order.
const capture = (orderId: string, amount: number, status = "captured"): RzPayment => {
  const p = { id: `pay_${++pn}`, order_id: orderId, status, amount, fee: 2832, tax: 432, created_at: Math.floor(t.now() / 1000) };
  rzState.captured.set(orderId, [...(rzState.captured.get(orderId) ?? []), p]);
  return p;
};
const verify = (u: P, orderId: string, paymentId: string, sig = sign(KEY.keySecret, `${orderId}|${paymentId}`)) =>
  as(u)("POST", `/payments/${orderId}/verify`, { paymentId, signature: sig });
let en = 0;
const hook = async (event: string, payload: object, o: { id?: string; sig?: string } = {}) => {
  const body = JSON.stringify({ entity: "event", event, payload });
  const res = await t.app.request("/razorpay/webhook", {
    method: "POST",
    headers: { "content-type": "application/json", "x-razorpay-signature": o.sig ?? sign(KEY.webhookSecret, body), "x-razorpay-event-id": o.id ?? `evt_${++en}` },
    body,
  });
  return res.status;
};
// A payout account straight in the table, in `state`.
const account = (hostId: string, state: "checking" | "verified" | "rejected" = "verified") =>
  t.db.insert(payoutAccounts).values({ hostId, kind: "bank", holder: "Riya Kapoor", accountNumber: "123456789012", ifsc: "HDFC0001234", bankName: "HDFC Bank", last4: "9012", state, createdAt: new Date(t.now()), updatedAt: new Date(t.now()) });
const paymentOf = async (orderId: string) => (await t.db.select().from(payments).where(eq(payments.razorpayOrderId, orderId)))[0]!;
const bookingsOf = (u: P) => t.db.select().from(bookings).where(eq(bookings.userId, u.me.id));

test("signatures: checkout's over order|payment with the key secret, webhooks over the raw body", () => {
  const good = sign(KEY.keySecret, "order_1|pay_1");
  assert.equal(rz.paymentSigned("order_1", "pay_1", good), true);
  assert.equal(rz.paymentSigned("order_1", "pay_2", good), false);
  assert.equal(rz.paymentSigned("order_1", "pay_1", "nothex"), false);
  assert.equal(rz.paymentSigned("order_1", "pay_1", sign(KEY.webhookSecret, "order_1|pay_1")), false); // the wrong secret
  assert.equal(rz.webhookSigned('{"a":1}', sign(KEY.webhookSecret, '{"a":1}')), true);
  assert.equal(rz.webhookSigned('{"a":1} ', sign(KEY.webhookSecret, '{"a":1}')), false);
});

test("pay: the order on the host's plan, the same order on a second tap, free tiers and book() refused", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 10 });
  const r = await pay(b, e, 2);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // 3+2 on top: ₹1,200 × 2 + 3% fee (₹36 a seat).
  assert.deepEqual(r.body.breakdown, { pricePaise: 240000, feePaise: 7200, feeIncluded: false, amountPaise: 247200 });
  // The public event's plan (W32) gives this order: the web's Book runs feeTerms on it to say the fee before Review.
  const [{ slug }] = (await t.db.select({ slug: events.slug }).from(events).where(eq(events.id, e.id))) as [{ slug: string }];
  const said = async (quantity: number) => {
    const pub = (await t.call("GET", `/public/events/${slug}`)).body;
    const terms = feeTerms(pub.tiers[0].pricePaise, quantity, pub.feePlan, pub.feeIncluded);
    return { amountPaise: terms.amountPaise, feePaise: terms.feeIncluded ? 0 : terms.buyerFeePaise };
  };
  assert.deepEqual(await said(2), { amountPaise: r.body.amountPaise, feePaise: r.body.breakdown.feePaise });
  assert.equal(r.body.keyId, KEY.keyId);
  assert.equal(r.body.already, false);
  const row = await paymentOf(r.body.orderId);
  assert.deepEqual(
    [row.status, row.plan, row.buyerFeeBps, row.buyerFeePaise, row.commissionBps, row.commissionPaise, row.gstFeePaise, row.merchant, row.bookingId],
    ["created", "3+2", 300, 7200, 200, 4800, 0, "orbit", null],
  );
  const again = await pay(b, e, 2);
  assert.equal(again.status, 200);
  assert.equal(again.body.orderId, r.body.orderId);
  assert.equal(again.body.already, true);
  // Book() still refuses a paid tier; /pay refuses a free one.
  assert.equal((await as(b)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 1 })).body.error, "paidLater");
  const free = await publish(a, { pricePaise: 0 });
  const f = await pay(b, free);
  assert.equal(f.status, 400);
  assert.equal(f.body.error, "free");
  // Not signed in.
  assert.equal((await t.call("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity: 1 })).status, 401);
  // Fee included on 5+0: the buyer pays the price.
  await t.db.update(hosts).set({ feePlan: "5+0", feeIncluded: true }).where(eq(hosts.id, e.hostId));
  const c = await join();
  const inc = await pay(c, e);
  assert.deepEqual(inc.body.breakdown, { pricePaise: 120000, feePaise: 0, feeIncluded: true, amountPaise: 120000 });
  assert.deepEqual(await said(1), { amountPaise: inc.body.amountPaise, feePaise: inc.body.breakdown.feePaise });
  assert.equal((await paymentOf(inc.body.orderId)).buyerFeePaise, 5714);
});

test("a Galaxy cancel without Razorpay still answers; the refund waits, requested, for the poller", async () => {
  const a = await join(), b = await join(), s = await join();
  await give(s, "hosts");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const app = galaxyEventsRoutes({ db: t.db, secret: t.secret, notify: t.notify, now: t.now });
  const res = await app.request(`/galaxy/events/${e.id}/cancel`, {
    method: "POST",
    headers: { authorization: `Bearer ${s.access}`, "content-type": "application/json" },
    body: JSON.stringify({ reason: "Venue flooded" }),
  });
  assert.equal(res.status, 200);
  const p = await paymentOf(o.orderId);
  assert.equal(p.status, "refundPending");
  const [r] = await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id));
  assert.deepEqual([r!.amountPaise, r!.status], [o.amountPaise, "requested"]);
});

test("paying is off without Razorpay's keys", async () => {
  const app = paymentsRoutes({ db: t.db, secret: t.secret, notify: t.notify, now: t.now } as never);
  const res = await app.request("/razorpay/webhook", { method: "POST", body: "{}" });
  assert.equal(res.status, 503);
  assert.equal(((await res.json()) as { error: string }).error, "paymentsOff");
});

test("settle once: verify then the webhook gives one booking; a bad signature settles nothing", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  const p = capture(o.orderId, o.amountPaise);
  const bad = await verify(b, o.orderId, p.id, sign("wrong", `${o.orderId}|${p.id}`));
  assert.equal(bad.status, 400);
  assert.equal((await paymentOf(o.orderId)).status, "created");
  // Someone else's order is a 404.
  assert.equal((await verify(a, o.orderId, p.id)).status, 404);
  const v = await verify(b, o.orderId, p.id);
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.equal(v.body.status, "paid");
  assert.ok(v.body.bookingId);
  assert.equal(await hook("payment.captured", { payment: { entity: p } }), 200);
  assert.equal(await hook("order.paid", { payment: { entity: p } }), 200);
  assert.equal((await verify(b, o.orderId, p.id)).body.bookingId, v.body.bookingId);
  const rows = await bookingsOf(b);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.status, "confirmed");
  const row = await paymentOf(o.orderId);
  assert.deepEqual([row.status, row.razorpayPaymentId, row.bookingId, row.razorpayFeePaise], ["paid", p.id, v.body.bookingId, 2832]);
  // Its link (heyorbit.in/t/<link>) says what was paid, fee included.
  assert.equal((await t.call("POST", "/public/ticket", { link: rows[0]!.link })).body.paidPaise, o.amountPaise);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, row.id))).length, 0);
  // They hold the ticket now: no second order.
  assert.equal((await pay(b, e)).body.error, "booked");
});

test("sold out while paying: the second payer is refunded in full, fee included, and told", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a, { quantity: 1 });
  const ob = (await pay(b, e)).body, oc = (await pay(c, e)).body;
  assert.equal((await verify(b, ob.orderId, capture(ob.orderId, ob.amountPaise).id)).body.status, "paid");
  const pc = capture(oc.orderId, oc.amountPaise);
  const v = await hook("payment.captured", { payment: { entity: pc } });
  assert.equal(v, 200);
  const row = await paymentOf(oc.orderId);
  assert.equal(row.status, "refundPending");
  assert.equal(row.bookingId, null);
  const [r] = await t.db.select().from(refunds).where(eq(refunds.paymentId, row.id));
  assert.deepEqual([r!.amountPaise, r!.kind, r!.status, r!.razorpayPaymentId], [123600, "auto", "sent", pc.id]);
  assert.equal(rzState.refunds.find((x) => x.id === r!.razorpayRefundId)!.receipt, r!.id); // our id goes as the receipt
  assert.ok(t.notices.some((x) => x.kind === "soldOutWhilePaying" && "userId" in x.to && x.to.userId === c.me.id));
  assert.equal((await bookingsOf(c)).length, 0);
  // The app hears why, from verify or from the order's status: fewLeft is sold out.
  assert.deepEqual((await verify(c, oc.orderId, pc.id)).body, { status: "refundPending", bookingId: null, reason: "fewLeft" });
  assert.equal((await as(c)("GET", `/payments/${oc.orderId}`)).body.reason, "fewLeft");

  // Razorpay processes it: refunded, and they're told the amount.
  assert.equal(await hook("refund.processed", { refund: { entity: { ...rzState.refunds.find((x) => x.id === r!.razorpayRefundId)!, status: "processed" } } }), 200);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, r!.id)))[0]!.status, "processed");
  assert.equal((await paymentOf(oc.orderId)).status, "refunded");
  assert.ok(t.notices.some((x) => x.kind === "refundSent" && x.data?.amountPaise === 123600));
});

test("a duplicate webhook event is a no-op; a bad signature is refused and kept for Galaxy", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  const p = capture(o.orderId, o.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: p } }, { id: "evt_dup" }), 200);
  const before = await t.db.select().from(razorpayEvents).where(eq(razorpayEvents.id, "evt_dup"));
  assert.ok(before[0]!.handledAt);
  // Same id again, even with another payment in it: nothing runs.
  const other = capture(o.orderId, o.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: other } }, { id: "evt_dup" }), 200);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.razorpayPaymentId, other.id))).length, 0);
  assert.equal((await bookingsOf(b)).length, 1);

  const fails = (await t.db.select().from(failedWebhooks)).length;
  assert.equal(await hook("payment.captured", { payment: { entity: p } }, { sig: "00".repeat(32) }), 400);
  const kept = await t.db.select().from(failedWebhooks);
  assert.equal(kept.length, fails + 1);
  assert.equal(kept.at(-1)!.reason, "badSignature");
  assert.ok(!kept.at(-1)!.excerpt.includes("captured\",\"amount")); // ids only, never the body
});

test("a second payment on a settled order goes back whole; refund.processed before payment.captured breaks nothing", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  // A refund event for a refund we don't know yet: taken, left unhandled.
  const early = { id: "rfnd_unknown", payment_id: "pay_x", amount: 100, status: "processed" };
  assert.equal(await hook("refund.processed", { refund: { entity: early } }, { id: "evt_early" }), 200);
  assert.equal((await t.db.select().from(razorpayEvents).where(eq(razorpayEvents.id, "evt_early")))[0]!.handledAt, null);
  // An order we never made, too.
  assert.equal(await hook("payment.captured", { payment: { entity: { id: "pay_zz", order_id: "order_none", status: "captured", amount: 1 } } }), 200);

  const p1 = capture(o.orderId, o.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: p1 } }), 200);
  assert.equal((await paymentOf(o.orderId)).status, "paid");
  const p2 = capture(o.orderId, o.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: p2 } }), 200);
  assert.equal(await hook("payment.captured", { payment: { entity: p2 } }), 200);
  const twice = await t.db.select().from(refunds).where(eq(refunds.razorpayPaymentId, p2.id));
  assert.equal(twice.length, 1);
  assert.equal(twice[0]!.amountPaise, o.amountPaise);
  assert.equal((await paymentOf(o.orderId)).status, "paid"); // the first payment's ticket stands
  assert.ok(t.notices.some((x) => x.kind === "paidTwice"));
  // Razorpay processes the paid-twice refund: the ticket's payment stays paid, the booking stands, earnings don't move.
  const rf = rzState.refunds.find((x) => x.receipt === twice[0]!.id)!;
  assert.equal(await hook("refund.processed", { refund: { entity: { ...rf, status: "processed" } } }), 200);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, twice[0]!.id)))[0]!.status, "processed");
  const kept = await paymentOf(o.orderId);
  assert.equal(kept.status, "paid");
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, kept.bookingId!)))[0]!.status, "confirmed");
  const [earned] = await earningsOf(t.db, { eventIds: [e.id] }, new Date(t.now()));
  assert.deepEqual([earned!.refundedPaise, earned!.earningsPaise], [0, 120000 - 2400]);
  // payment.failed after paid moves nothing back.
  assert.equal(await hook("payment.failed", { payment: { entity: { ...p1, status: "failed" } } }), 200);
  assert.equal((await paymentOf(o.orderId)).status, "paid");
});

test("the poller settles captured orders, expires unpaid ones and retries failed refunds hourly", async () => {
  const a = await join(), b = await join(), c = await join(), d = await join();
  const e = await publish(a, { quantity: 1 });
  const ob = (await pay(b, e)).body, oc = (await pay(c, e)).body, od = (await pay(d, e)).body;
  capture(ob.orderId, ob.amountPaise);
  t.tick(6 * MIN);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await paymentOf(ob.orderId)).status, "paid");
  assert.equal((await paymentOf(oc.orderId)).status, "created"); // nothing yet, and not 30 minutes old
  t.tick(25 * MIN);
  // Money on d's order after b took the last seat, while Razorpay is down for refunds.
  capture(od.orderId, od.amountPaise);
  rzState.refundFails = true;
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await paymentOf(oc.orderId)).status, "expired");
  assert.equal((await paymentOf(od.orderId)).status, "refundPending");
  const [r] = await t.db.select().from(refunds).where(eq(refunds.paymentId, (await paymentOf(od.orderId)).id));
  assert.equal(r!.status, "failed");
  assert.equal(r!.nextAttemptAt!.getTime(), t.now() + HOUR);
  rzState.refundFails = false;
  t.tick(30 * MIN);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, r!.id)))[0]!.status, "failed"); // not due yet
  t.tick(31 * MIN);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  const sent = (await t.db.select().from(refunds).where(eq(refunds.id, r!.id)))[0]!;
  assert.equal(sent.status, "sent");
  assert.equal(rzState.refunds.filter((x) => x.receipt === r!.id).length, 1);
  // Polled again later, the sent one is asked about, never sent twice.
  t.tick(2 * HOUR);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal(rzState.refunds.filter((x) => x.receipt === r!.id).length, 1);
});

test("Galaxy Money: only holders of Money; staff refunds up to what's left; payouts with UTRs; fees", async () => {
  const a = await join(), b = await join(), boss = await join(), people = await join();
  await give(boss, "money");
  await give(people, "people");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const id = (await paymentOf(o.orderId)).id;

  for (const path of ["/galaxy/money/payments", "/galaxy/money/refunds", "/galaxy/money/payouts", "/galaxy/money/fees", "/galaxy/money/failed-webhooks"])
    assert.equal((await as(people)("GET", path)).status, 404, path); // as every Galaxy route: not there for them
  assert.equal((await as(people)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 100, reason: "Asked" })).status, 404);

  const list = await as(boss)("GET", `/galaxy/money/payments?q=${o.orderId}`);
  assert.equal(list.body.total, 1);
  assert.equal(list.body.payments[0].userName, "Riya Kapoor");
  const over = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: o.amountPaise + 1, reason: "Too much" });
  assert.equal(over.status, 400);
  assert.equal(over.body.error, "tooMuch");
  const part = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 20000, reason: "Seat was broken" });
  assert.equal(part.status, 201, JSON.stringify(part.body));
  assert.equal(part.body.status, "sent");
  assert.equal(part.body.kind, "staff");
  const detail = await as(boss)("GET", `/galaxy/money/payments/${id}`);
  assert.equal(detail.body.refundablePaise, o.amountPaise - 20000);
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: o.amountPaise - 19999, reason: "Again" })).status, 400);
  assert.ok((await t.db.select().from(auditLog).where(eq(auditLog.action, "money.refund"))).length >= 1);

  // Earnings: ₹1,200 less 2% (₹24, ₹4 handed back on ₹200 refunded), less ₹200 refunded = ₹980.
  const money = await as(boss)("GET", "/galaxy/money/payouts");
  const mine = money.body.earnings.find((x: { eventId: string }) => x.eventId === e.id);
  assert.deepEqual([mine.salesPaise, mine.commissionPaise, mine.refundedPaise, mine.earningsPaise, mine.availablePaise], [120000, 2000, 20000, 98000, 98000]);
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: 98001, reason: "Payout" })).status, 400);
  const po = await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: 98000, reason: "Payout" });
  assert.equal(po.status, 201);
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/paid`, { utr: "123" })).status, 400);
  // Paid only to a verified account, staff-made payouts too.
  const none = await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/paid`, { utr: "hdfcn52026112600001" });
  assert.deepEqual([none.status, none.body.error], [409, "accountNotVerified"]);
  await account(e.hostId, "checking");
  assert.equal((await as(boss)("GET", "/galaxy/money/payouts")).body.accounts[e.hostId], "checking");
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/paid`, { utr: "hdfcn52026112600001" })).body.error, "accountNotVerified");
  await t.db.update(payoutAccounts).set({ state: "verified" }).where(eq(payoutAccounts.hostId, e.hostId));
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/paid`, { utr: "hdfcn52026112600001" })).status, 200);
  assert.equal((await as(boss)("GET", "/galaxy/money/payouts")).body.payouts.find((x: { id: string }) => x.id === po.body.id).utr, "HDFCN52026112600001");
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/cancel`, { reason: "Oops" })).status, 409);
  const po2 = await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: 1, reason: "More" });
  assert.equal(po2.status, 400); // nothing left
  const after = (await as(boss)("GET", "/galaxy/money/payouts")).body.earnings.find((x: { eventId: string }) => x.eventId === e.id);
  assert.deepEqual([after.paidOutPaise, after.availablePaise], [98000, 0]);

  const fees = await as(boss)("PUT", `/galaxy/money/fees/${e.hostId}`, { plan: "5+0", feeIncluded: false, reason: "Host asked" });
  assert.equal(fees.status, 200);
  const c = await join();
  assert.equal((await pay(c, e)).body.breakdown.feePaise, 6000);
  const listed = (await as(boss)("GET", "/galaxy/money/fees")).body.hosts.find((h: { id: string }) => h.id === e.hostId);
  assert.deepEqual([listed.plan, listed.feeIncluded], ["5+0", false]);
  assert.ok(Array.isArray((await as(boss)("GET", "/galaxy/money/failed-webhooks")).body));
});

test("Galaxy Fees: how many hosts are on each plan, over every real host, whatever the search or page", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const club = (u: P, name: string) => as(u)("POST", "/hosts", { name, kind: "comedy-group", city: "Hyderabad" });
  const h = (await club(a, "Plan Count Club")).body.id as string;
  const fees = async (query = "") => (await as(boss)("GET", `/galaxy/money/fees${query}`)).body;
  const was = await fees();
  assert.equal(was.plans["3+2"] + was.plans["5+0"], was.total);
  for (const query of ["?q=Plan%20Count", "?q=nobody-has-this-name", "?page=2"]) assert.deepEqual((await fees(query)).plans, was.plans, query);

  assert.equal((await as(boss)("PUT", `/galaxy/money/fees/${h}`, { plan: "5+0", feeIncluded: false, reason: "Host asked" })).status, 200);
  assert.deepEqual((await fees()).plans, { "3+2": was.plans["3+2"] - 1, "5+0": was.plans["5+0"] + 1 });

  // A review account's host isn't one, though a search still finds it.
  await club(b, "Plan Count Demo");
  await t.db.update(users).set({ review: "guest5" }).where(eq(users.id, b.me.id));
  const now = await fees("?q=Plan%20Count");
  assert.deepEqual([now.total, now.plans], [2, { "3+2": was.plans["3+2"] - 1, "5+0": was.plans["5+0"] + 1 }]);
});

test("a refund is sent once when two senders race for it", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  const p = capture(o.orderId, o.amountPaise);
  await verify(b, o.orderId, p.id);
  const pay1 = await paymentOf(o.orderId);
  const [r] = await t.db
    .insert(refunds)
    .values({ paymentId: pay1.id, razorpayPaymentId: p.id, amountPaise: 500, reason: "Test", kind: "staff", nextAttemptAt: new Date(t.now()), createdAt: new Date(t.now()), updatedAt: new Date(t.now()) })
    .returning();
  const before = rzState.calls.filter((x) => x === `POST /payments/${p.id}/refund`).length;
  await Promise.all([sendRefund(t.db, rz, t.notify, r!.id, t.now()), sendRefund(t.db, rz, t.notify, r!.id, t.now()), pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() })]);
  assert.equal(rzState.calls.filter((x) => x === `POST /payments/${p.id}/refund`).length - before, 1);
  // A Galaxy retry of a refund that isn't failed is refused, so it can't send again either.
  assert.equal((await as(boss)("POST", `/galaxy/money/refunds/${r!.id}/retry`, { reason: "Again please" })).status, 409);
});

test("cancelling an event refunds its paid tickets in full; the host bears Orbit's 5% (B50)", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  const p = await paymentOf(o.orderId);
  assert.equal(p.status, "refundPending");
  // The refund goes after the answer.
  for (let i = 0; i < 100 && (await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id)))[0]?.status !== "sent"; i++) await new Promise((r) => setTimeout(r, 10));
  const [r] = await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id));
  assert.deepEqual([r!.amountPaise, r!.kind, r!.status], [o.amountPaise, "auto", "sent"]);
  // The holder's cancel notice names what comes back (its notice job's run: a worker pass waits for it).
  await t.deliver();
  const told = () => t.notices.filter((x) => x.kind === "eventCancelled" && x.key === e.id && "userId" in x.to && x.to.userId === b.me.id);
  assert.equal(told().length, 1);
  assert.equal(told()[0]!.data?.refundPaise, r!.amountPaise);
  // 3+2 on ₹1,200: the ₹36 buyer fee went back to the buyer and the ₹24 commission is kept, both from the host.
  const [earned] = await earningsOf(t.db, { eventIds: [e.id] }, new Date(t.now()));
  assert.deepEqual([earned!.refundedPaise, earned!.commissionPaise, earned!.chargePaise, earned!.earningsPaise, earned!.cancelledAs], [120000, 0, 6000, -6000, "host"]);

  // Staff cancelling from Galaxy's Events refunds the same way.
  const s = await join();
  await give(s, "hosts");
  const e2 = await publish(a);
  const o2 = (await pay(b, e2)).body;
  await verify(b, o2.orderId, capture(o2.orderId, o2.amountPaise).id);
  assert.equal((await as(s)("POST", `/galaxy/events/${e2.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  const p2 = await paymentOf(o2.orderId);
  assert.equal(p2.status, "refundPending");
  for (let i = 0; i < 100 && (await t.db.select().from(refunds).where(eq(refunds.paymentId, p2.id)))[0]?.status !== "sent"; i++) await new Promise((r) => setTimeout(r, 10));
  const [r2] = await t.db.select().from(refunds).where(eq(refunds.paymentId, p2.id));
  assert.deepEqual([r2!.amountPaise, r2!.kind, r2!.status], [o2.amountPaise, "auto", "sent"]);
  const [x2] = await t.db.select({ as: events.cancelledAs, charge: events.cancelChargePaise }).from(events).where(eq(events.id, e2.id));
  assert.deepEqual(x2, { as: "orbit", charge: 6000 }); // Orbit's staff cancel charges the host the same (owner, 9 Dec)
});

test("pay again for other seats: the old order expires and a new one is made", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const one = (await pay(b, e, 1)).body;
  const two = await pay(b, e, 2);
  assert.equal(two.status, 201);
  assert.notEqual(two.body.orderId, one.orderId);
  assert.equal((await paymentOf(one.orderId)).status, "expired");
  // Money on the old order after all: it still settles, for its own one seat.
  const late = capture(one.orderId, one.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: late } }), 200);
  assert.equal((await paymentOf(one.orderId)).status, "paid");
});

// Another ticket type on the same event, straight in the table: a published event's own route isn't what's tested here.
const vipOf = async (e: E): Promise<E> => {
  const [row] = await t.db.select().from(ticketTypes).where(eq(ticketTypes.id, e.tier));
  const [vip] = await t.db.insert(ticketTypes).values({ ...row!, id: randomUUID(), name: "VIP" }).returning({ id: ticketTypes.id });
  return { ...e, tier: vip!.id };
};

test("API39: another type or count is refused while the last order may still be paid; a failed or untried one isn't in the way", async () => {
  const a = await join();
  const e = await publish(a, { perPersonLimit: 5 });
  const vip = await vipOf(e);
  for (const [what, to, count] of [["type", vip, 1], ["count", e, 2]] as const) {
    const b = await join();
    const o = (await pay(b, e)).body;
    const upi = capture(o.orderId, o.amountPaise, "created");
    const rows = () => t.db.select().from(payments).where(eq(payments.userId, b.me.id));
    const before = await rows();
    for (const status of ["created", "authorized", "captured"]) {
      rzState.captured.set(o.orderId, [{ ...upi, id: "pay_declined", status: "failed" }, { ...upi, status }]);
      const no = await pay(b, to, count);
      assert.deepEqual([no.status, no.body.error], [409, "payOpen"], `${what} ${status}`);
    }
    // Razorpay not answering isn't guessed at.
    rzState.ordersDown = true;
    const down = await pay(b, to, count);
    rzState.ordersDown = false;
    assert.deepEqual([down.status, down.body.error], [502, "paymentsDown"], what);
    assert.deepEqual(await rows(), before, what); // no order made, and the first as it was
    // Back to the first pick, its own request open: its order, and Razorpay isn't asked.
    rzState.captured.set(o.orderId, [upi]);
    const calls = rzState.calls.length;
    const same = await pay(b, e);
    assert.deepEqual([same.status, same.body.orderId, same.body.already], [200, o.orderId, true], what);
    assert.equal(rzState.calls.length, calls);
    // The request ran out: the new pick gets its order.
    rzState.captured.set(o.orderId, [{ ...upi, status: "failed" }]);
    assert.equal((await pay(b, to, count)).status, 201, what);
    // And with nothing tried on the first.
    const c = await join();
    await pay(c, e);
    assert.equal((await pay(c, to, count)).status, 201, what);
  }
});

test("API39: a type's own open order isn't given back, or its names changed, while another type's may be paid", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const vip = await vipOf(e);
  const first = (await pay(b, e)).body;
  const second = (await pay(b, vip)).body;
  await t.db.update(payments).set({ names: ["Asha"] }).where(eq(payments.razorpayOrderId, first.orderId)); // so giving it back would write
  const before = await paymentOf(first.orderId);
  capture(second.orderId, second.amountPaise, "created");
  assert.equal((await pay(b, e)).body.error, "payOpen");
  assert.deepEqual(await paymentOf(first.orderId), before);
  assert.equal((await pay(b, vip)).body.orderId, second.orderId);
});

test("API39: the refusal names the open order: once it's paid, its status is the ticket, and a paid or refunded one doesn't hold up another type", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const vip = await vipOf(e);
  const o = (await pay(b, e)).body;
  const upi = capture(o.orderId, o.amountPaise, "created");
  // Three orders of theirs, and only one is open: that one.
  const third = await vipOf(e);
  await t.db.insert(payments).values({ ...(await paymentOf(o.orderId)), id: randomUUID(), razorpayOrderId: "order_untried", ticketTypeId: third.tier, createdAt: new Date(t.now() + 1) });
  const no = await pay(b, vip);
  assert.deepEqual([no.status, no.body.error, no.body.orderId], [409, "payOpen", o.orderId]);
  // Approved after that: the id it was given says paid, with the ticket.
  const paid = { ...upi, status: "captured" };
  rzState.captured.set(o.orderId, [paid]);
  assert.equal(await hook("payment.captured", { payment: { entity: paid } }), 200);
  const [ticket] = await bookingsOf(b);
  const s = await as(b)("GET", `/payments/${no.body.orderId}`);
  assert.deepEqual([s.status, s.body.status, s.body.bookingId], [200, "paid", ticket!.id]);
  // Settled ones aren't asked about: a second type is theirs to buy.
  for (const status of ["paid", "refundPending", "refunded"] as const) {
    await t.db.update(payments).set({ status }).where(eq(payments.razorpayOrderId, o.orderId));
    const calls = rzState.calls.length;
    assert.ok([200, 201].includes((await pay(b, vip)).status), status);
    assert.ok(!rzState.calls.slice(calls).includes(`GET /orders/${o.orderId}/payments`), status);
  }
});

test("API39: more than 20 other orders are refused before Razorpay is asked", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const vip = await vipOf(e);
  const row = await paymentOf((await pay(b, e)).body.orderId);
  const more = (n: number, from: number) => t.db.insert(payments).values(Array.from({ length: n }, (_, i) => ({ ...row, id: randomUUID(), razorpayOrderId: `order_many${from + i}`, status: "expired" as const })));
  await more(20, 0);
  const calls = rzState.calls.length;
  const no = await pay(b, vip);
  assert.deepEqual([no.status, no.body.error], [429, "tooMany"]);
  assert.equal(rzState.calls.length, calls);
  await t.db.delete(payments).where(eq(payments.razorpayOrderId, "order_many0")); // 20: asked
  assert.equal((await pay(b, vip)).status, 201);
});

test("API39: only this event's orders from the last hour count, nobody else's; ten asks a minute", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a), other = await publish(a);
  const vip = await vipOf(e);
  const o = (await pay(b, e)).body;
  capture(o.orderId, o.amountPaise, "created");
  // Someone else, and the same person at another event: Razorpay only makes the order.
  for (const [u, to] of [[c, e], [b, other]] as const) {
    const calls = rzState.calls.length;
    assert.equal((await pay(u, to)).status, 201);
    assert.deepEqual(rzState.calls.slice(calls), ["POST /orders"]);
  }
  const made = (ms: number) => t.db.update(payments).set({ createdAt: new Date(t.now() - ms) }).where(eq(payments.razorpayOrderId, o.orderId));
  // Failed or expired here, it counts too.
  for (const status of ["failed", "expired"] as const) {
    await t.db.update(payments).set({ status }).where(eq(payments.razorpayOrderId, o.orderId));
    assert.equal((await pay(b, vip)).body.error, "payOpen", status);
  }
  await made(59 * MIN);
  for (let i = 0; i < 8; i++) assert.equal((await pay(b, vip)).status, 409);
  const many = await pay(b, vip);
  assert.deepEqual([many.status, many.body.error], [429, "tooMany"]);
  await made(61 * MIN);
  const calls = rzState.calls.length;
  assert.equal((await pay(b, vip)).status, 201); // not asked about, so not counted either
  assert.deepEqual(rzState.calls.slice(calls), ["POST /orders"]);
});

test("verify gives no ticket until Razorpay says captured, on this order, in full", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  const auth = capture(o.orderId, o.amountPaise, "authorized");
  assert.deepEqual((await verify(b, o.orderId, auth.id)).body, { status: "confirming", bookingId: null });
  const short = capture(o.orderId, o.amountPaise - 1);
  assert.equal((await verify(b, o.orderId, short.id)).body.status, "confirming");
  assert.equal((await bookingsOf(b)).length, 0);
  assert.equal((await paymentOf(o.orderId)).status, "created");
});

test("the poller settles late money on a failed order, and clears old refused webhooks", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  assert.equal(await hook("payment.failed", { payment: { entity: { id: "pay_f", order_id: o.orderId, status: "failed", amount: o.amountPaise } } }), 200);
  assert.equal((await paymentOf(o.orderId)).status, "failed");
  capture(o.orderId, o.amountPaise);
  await t.db.insert(failedWebhooks).values({ receivedAt: new Date(t.now() - 31 * DAY), reason: "old", excerpt: "x" });
  t.tick(HOUR);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await paymentOf(o.orderId)).status, "paid");
  assert.equal((await t.db.select().from(failedWebhooks).where(eq(failedWebhooks.reason, "old"))).length, 0);
});

// A first payment that failed, or whose order ran out, then captured by the bank after all.
const fails = async (orderId: string, amount: number, status: "failed" | "expired" = "failed") => {
  const tried = capture(orderId, amount, "failed");
  if (status === "failed") assert.equal(await hook("payment.failed", { payment: { entity: tried } }), 200);
  else await t.db.update(payments).set({ status }).where(eq(payments.razorpayOrderId, orderId));
  assert.equal((await paymentOf(orderId)).status, status);
  return { ...tried, status: "captured" };
};
const lands = async (late: RzPayment) => {
  rzState.captured.set(late.order_id, [late]);
  assert.equal(await hook("payment.captured", { payment: { entity: late } }), 200);
  return paymentOf(late.order_id);
};
const buys = async (u: P, e: E) => {
  const o = (await pay(u, e)).body;
  assert.equal((await verify(u, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");
  return o as { orderId: string; amountPaise: number };
};
const typesOf = async (u: P) => (await bookingsOf(u)).filter((x) => x.status === "confirmed").map((x) => x.ticketTypeId).sort();

test("late money on a failed or expired order, another ticket for the event booked since: all of it goes back, once, and they keep the one ticket", async () => {
  const a = await join();
  const e = await publish(a);
  const vip = await vipOf(e), free = await vipOf(e);
  await t.db.update(ticketTypes).set({ pricePaise: 0 }).where(eq(ticketTypes.id, free.tier));
  for (const [status, since, dated] of [["failed", vip, true], ["expired", vip, true], ["failed", free, true], ["failed", vip, false]] as const) {
    const b = await join();
    const o = (await pay(b, e)).body;
    const { created_at, ...rest } = await fails(o.orderId, o.amountPaise, status);
    const late: RzPayment = dated ? { ...rest, created_at } : rest; // with no time from Razorpay, the order's counts
    const what = `${status} ${since === free ? "free" : "paid"} ${dated}`;
    t.tick(MIN);
    if (since === free) assert.equal((await as(b)("POST", `/events/${e.id}/book`, { ticketTypeId: free.tier, quantity: 1 })).status, 201);
    const next = since === vip ? await buys(b, vip) : null;
    t.tick(MIN);
    const row = await lands(late);
    assert.deepEqual([row.status, row.bookingId], ["refundPending", null], what);
    assert.deepEqual(await typesOf(b), [since.tier], what);
    // Said again by the webhook and the app: still one refund.
    await lands(late);
    assert.deepEqual((await verify(b, o.orderId, late.id)).body, { status: "refundPending", bookingId: null, reason: "otherTicket" }, what);
    const back = await t.db.select().from(refunds).where(eq(refunds.paymentId, row.id));
    assert.deepEqual(back.map((r) => [r.amountPaise, r.kind, r.razorpayPaymentId]), [[o.amountPaise, "auto", late.id]], what);
    assert.equal(rzState.refunds.filter((r) => r.payment_id === late.id).length, 1, what);
    if (next) assert.equal((await paymentOf(next.orderId)).status, "paid", what); // the ticket they kept stays paid for
    // Told once, in words that are true of it: the ticket they hold isn't the one this paid for.
    const told = t.notices.filter((x) => ["soldOutWhilePaying", "paidTwice"].includes(x.kind) && "userId" in x.to && x.to.userId === b.me.id);
    assert.deepEqual(told.map((x) => [x.kind, x.data?.reason, x.key]), [["soldOutWhilePaying", "otherTicket", `refund:${back[0]!.id}`]], what);
    assert.equal(words(told[0]!.kind, told[0]!.data!).line, "Your earlier payment for this event came through after you got another ticket, so we refunded it in full, fee included. Your ticket stands.");
  }
});

test("two payments that failed both land late: the first to land is the ticket, the other goes back", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const vip = await vipOf(e);
  const late: RzPayment[] = [];
  for (const to of [e, vip]) {
    const o = (await pay(b, to)).body;
    late.push(await fails(o.orderId, o.amountPaise));
    t.tick(MIN);
  }
  assert.equal((await lands(late[0]!)).status, "paid");
  t.tick(MIN);
  assert.equal((await lands(late[1]!)).status, "refundPending");
  assert.deepEqual(await typesOf(b), [e.tier]);
});

test("late money on a failed order still gives the ticket when nothing was booked since: none, one from before it, one cancelled since, one at another event", async () => {
  const a = await join();
  const e = await publish(a), other = await publish(a);
  const vip = await vipOf(e);
  for (const held of ["none", "before", "cancelled", "other event"] as const) {
    const b = await join();
    if (held === "before") await buys(b, vip);
    t.tick(MIN);
    const o = (await pay(b, e)).body;
    const late = await fails(o.orderId, o.amountPaise);
    t.tick(MIN);
    if (held === "cancelled") {
      await buys(b, vip);
      await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.userId, b.me.id));
    }
    if (held === "other event") await buys(b, other);
    t.tick(MIN);
    const row = await lands(late);
    assert.equal(row.status, "paid", held);
    assert.ok(row.bookingId, held);
    assert.deepEqual(await typesOf(b), [e.tier, ...(held === "before" ? [vip.tier] : held === "other event" ? [other.tier] : [])].sort(), held);
    assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, row.id))).length, 0, held);
  }
});

// The order is the one from before the other was booked, handed back as it was; a card declined on it marks it failed.
test("two types bought on purpose, the second's first try declined or its order run out while paying: both stand", async () => {
  const a = await join();
  const e = await publish(a);
  const vip = await vipOf(e);
  for (const status of ["failed", "expired"] as const) {
    const b = await join();
    const o = (await pay(b, e)).body; // opened, and closed with nothing tried
    t.tick(MIN);
    await buys(b, vip);
    t.tick(MIN);
    assert.equal((await pay(b, e)).body.orderId, o.orderId, status);
    await fails(o.orderId, o.amountPaise, status);
    t.tick(MIN);
    assert.equal((await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid", status);
    assert.deepEqual(await typesOf(b), [e.tier, vip.tier].sort(), status);
    assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, (await paymentOf(o.orderId)).id))).length, 0, status);
  }
});

test("two types bought on purpose, neither payment failed: both stand, whichever is paid first", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const vip = await vipOf(e);
  await buys(b, e);
  t.tick(MIN);
  await buys(b, vip);
  assert.deepEqual(await typesOf(b), [e.tier, vip.tier].sort());
  // Two orders open at once, the older one paid last.
  const first = (await pay(c, e)).body;
  t.tick(MIN);
  await buys(c, vip);
  t.tick(MIN);
  assert.equal((await verify(c, first.orderId, capture(first.orderId, first.amountPaise).id)).body.status, "paid");
  assert.deepEqual(await typesOf(c), [e.tier, vip.tier].sort());
});

test("a ticket type someone has paid for (or started to) can't be removed", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const extra = (await as(a)("POST", `/events/${e.id}/tickets`, { name: "VIP", pricePaise: 300000 })).body as { id: string };
  assert.equal((await pay(b, { ...e, tier: extra.id })).status, 201);
  const r = await as(a)("DELETE", `/events/${e.id}/tickets/${extra.id}`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "hasBookings");
});

// A paid ticket for `u` on a new event of `host`'s, confirmed through verify.
const bought = async (host: P, u: P) => {
  const e = await publish(host);
  const o = (await pay(u, e)).body;
  const p = capture(o.orderId, o.amountPaise);
  assert.equal((await verify(u, o.orderId, p.id)).body.status, "paid");
  return { e, o, p };
};
const posts = (paymentId: string) => rzState.calls.filter((x) => x === `POST /payments/${paymentId}/refund`).length;

test("Razorpay fails a refund, then a Galaxy retry sends a new one; a stale refund.failed is ignored", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o, p } = await bought(a, b);
  const id = (await paymentOf(o.orderId)).id;
  const made = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
  assert.equal(made.body.status, "sent");
  const first = rzState.refunds.find((x) => x.receipt === made.body.id)!;
  first.status = "failed";
  assert.equal(await hook("refund.failed", { refund: { entity: first } }), 200);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, made.body.id)))[0]!.status, "failed");
  assert.equal((await as(boss)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Razorpay was down" })).status, 200);
  assert.equal(posts(p.id), 2);
  const row = (await t.db.select().from(refunds).where(eq(refunds.id, made.body.id)))[0]!;
  assert.equal(row.status, "sent");
  assert.notEqual(row.razorpayRefundId, first.id);
  // The first one's failure again (a resend from Razorpay, under a new event id): the new refund stays sent.
  assert.equal(await hook("refund.failed", { refund: { entity: first } }), 200);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, made.body.id)))[0]!.status, "sent");
});

test("account deletion refunds an upcoming paid ticket, not one for an event under way", async () => {
  const a = await join(), b = await join();
  const soon = await bought(a, b);
  const now = await bought(a, b);
  // The second event started an hour ago and runs another hour.
  await t.db.update(events).set({ startsAt: new Date(t.now() - HOUR), endsAt: new Date(t.now() + HOUR) }).where(eq(events.id, now.e.id));
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, b.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  const ps = await paymentOf(soon.o.orderId), pn = await paymentOf(now.o.orderId);
  assert.equal(ps.status, "refundPending");
  const [r] = await t.db.select().from(refunds).where(eq(refunds.paymentId, ps.id));
  assert.deepEqual([r!.amountPaise, r!.status], [soon.o.amountPaise, "requested"]);
  assert.equal(pn.status, "paid");
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, pn.id))).length, 0);
  // The poller sends it once its first 15 minutes are up.
  t.tick(16 * MIN);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, r!.id)))[0]!.status, "sent");
});

test("pressing Galaxy's retry twice sends one refund", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o, p } = await bought(a, b);
  const id = (await paymentOf(o.orderId)).id;
  rzState.refundFails = true; // the first send fails, as Razorpay being down
  const made = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 700, reason: "Seat was broken" });
  rzState.refundFails = false;
  assert.equal(made.body.status, "failed");
  const before = posts(p.id);
  // Press one's send is still holding the refund (its claim, as if Razorpay were slow), when press two lands.
  await t.db.update(refunds).set({ nextAttemptAt: new Date(t.now() + 5 * MIN) }).where(eq(refunds.id, made.body.id));
  assert.equal((await as(boss)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Again" })).status, 409);
  // Two presses at once once nothing holds it: both may pass the retry, but sendRefund's claim lets one send.
  await t.db.update(refunds).set({ nextAttemptAt: null }).where(eq(refunds.id, made.body.id));
  const both = await Promise.all([
    as(boss)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Again" }),
    as(boss)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Again" }),
  ]);
  assert.ok(both.every((x) => x.status === 200 || x.status === 409));
  assert.equal(posts(p.id) - before, 1);
  // A press after it went: 409, and still one.
  assert.equal((await as(boss)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Again" })).status, 409);
  assert.equal(posts(p.id) - before, 1);
});

// ---------- X3: the app's own reads, Galaxy's Bookings and tickets ----------

const until = async (ok: () => Promise<boolean>) => {
  for (let i = 0; i < 100 && !(await ok()); i++) await new Promise((r) => setTimeout(r, 10));
};

test("/me/payments and /me/refunds: only the signed-in person's, only payments that took money", async () => {
  const a = await join(), b = await join(), c = await join(), boss = await join();
  await give(boss, "money");
  const { e, o } = await bought(a, b);
  await pay(c, e); // c only opened an order: not a transaction
  const id = (await paymentOf(o.orderId)).id;
  const r = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
  const rf = rzState.refunds.find((x) => x.receipt === r.body.id)!;
  assert.equal(await hook("refund.processed", { refund: { entity: { ...rf, status: "processed" } } }), 200);

  const mine = await as(b)("GET", "/me/payments");
  assert.equal(mine.status, 200);
  assert.equal(mine.body.length, 1);
  assert.deepEqual(
    [mine.body[0].id, mine.body[0].eventTitle, mine.body[0].pricePaise, mine.body[0].feePaise, mine.body[0].amountPaise, mine.body[0].status, mine.body[0].refundedPaise],
    [id, "Open Mic Night", 120000, 3600, 123600, "paid", 500],
  );
  assert.ok(mine.body[0].refundedAt);
  const back = await as(b)("GET", "/me/refunds");
  assert.deepEqual(back.body.map((x: { id: string; amountPaise: number; status: string }) => [x.id, x.amountPaise, x.status]), [[r.body.id, 500, "processed"]]);
  // Nobody else sees them.
  assert.deepEqual((await as(c)("GET", "/me/payments")).body, []);
  assert.deepEqual((await as(c)("GET", "/me/refunds")).body, []);
  assert.equal((await t.call("GET", "/me/payments")).status, 401);
  assert.equal((await t.call("GET", "/me/refunds")).status, 401);
});

test("Galaxy Bookings: find by person or event; cancel a paid one makes one full refund; non-staff refused", async () => {
  const a = await join(), b = await join(), boss = await join(), people = await join(), till = await join();
  await give(boss, "money");
  await give(boss, "people");
  await give(people, "people");
  await give(till, "money");
  const { e, o, p } = await bought(a, b);
  const booking = (await paymentOf(o.orderId)).bookingId!;

  assert.equal((await as(people)("GET", `/galaxy/bookings?event=${e.id}`)).status, 404);
  assert.equal((await as(b)("POST", `/galaxy/bookings/${booking}/cancel`, { reason: "Mine" })).status, 404);
  assert.equal((await as(boss)("GET", "/galaxy/bookings?event=ab")).status, 400);
  assert.ok((await as(till)("GET", "/galaxy/bookings")).body.some((x: { id: string }) => x.id === booking)); // no search: the newest

  // By person needs People too; by event, Money is enough. Staff never see the entry code.
  assert.equal((await as(till)("GET", `/galaxy/bookings?person=${b.p}`)).status, 403);
  assert.equal((await as(till)("GET", `/galaxy/bookings?event=${e.id}`)).status, 200);
  const byPhone = await as(boss)("GET", `/galaxy/bookings?person=${b.p}`);
  assert.equal(byPhone.body[0].code, undefined);
  assert.equal(byPhone.status, 200);
  assert.deepEqual(byPhone.body.map((x: { id: string }) => x.id), [booking]);
  assert.deepEqual(byPhone.body[0].payment, { id: (await paymentOf(o.orderId)).id, status: "paid", amountPaise: o.amountPaise, quantity: 1 });
  assert.equal(byPhone.body[0].ticketTypeName, "General");
  const byEvent = await as(boss)("GET", `/galaxy/bookings?event=${e.id}`);
  assert.deepEqual(byEvent.body.map((x: { id: string }) => x.id), [booking]);
  assert.ok((await t.db.select().from(auditLog).where(eq(auditLog.action, "bookings.search"))).length >= 2);

  const before = posts(p.id);
  const x = await as(boss)("POST", `/galaxy/bookings/${booking}/cancel`, { reason: "Host asked us" });
  assert.equal(x.status, 200, JSON.stringify(x.body));
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, booking)))[0]!.status, "cancelled");
  const pay1 = await paymentOf(o.orderId);
  assert.equal(pay1.status, "refundPending");
  await until(async () => (await t.db.select().from(refunds).where(eq(refunds.paymentId, pay1.id)))[0]?.status === "sent");
  const rs = await t.db.select().from(refunds).where(eq(refunds.paymentId, pay1.id));
  assert.deepEqual(rs.map((r) => [r.amountPaise, r.status]), [[o.amountPaise, "sent"]]);
  assert.equal(posts(p.id) - before, 1);
  assert.equal((await t.db.select().from(auditLog).where(eq(auditLog.action, "bookings.cancel"))).length, 1);
  // Again: already cancelled, no second refund.
  assert.equal((await as(boss)("POST", `/galaxy/bookings/${booking}/cancel`, { reason: "Again" })).status, 409);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, pay1.id))).length, 1);

  // A free booking: cancelled, nothing refunded.
  const free = await publish(a, { pricePaise: 0 });
  const tk = await as(b)("POST", `/events/${free.id}/book`, { ticketTypeId: free.tier, quantity: 1 });
  assert.equal(tk.status, 201);
  const f = await as(boss)("POST", `/galaxy/bookings/${tk.body.id}/cancel`, { reason: "Duplicate" });
  assert.deepEqual(f.body, { ok: true, refunded: false });
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, tk.body.id)))[0]!.status, "cancelled");
});

test("a full staff refund cancels the booking; a part one keeps it", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o } = await bought(a, b);
  const p = await paymentOf(o.orderId);
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: 1000, reason: "Part" })).status, 201);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, p.bookingId!)))[0]!.status, "confirmed");
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: o.amountPaise - 1000, reason: "The rest" })).status, 201);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, p.bookingId!)))[0]!.status, "cancelled");
  assert.equal((await paymentOf(o.orderId)).status, "refundPending");
});

// API28: one key per open form. A repeat answers the first as it is now, 200, with nothing done again.
const auditsOf = async (action: string, key: string, id: string) =>
  (await t.db.select().from(auditLog).where(eq(auditLog.action, action))).filter((x) => (x.data as Record<string, unknown>)[key] === id).length;
const toldOf = (action: string) => t.notices.filter((x) => x.kind === "staffRiskyAction" && (x.data as { action?: string }).action === action).length;

test("API28 staff refund: a repeat of the key answers the first, after all of it went back too; one refund, audit row, send and email; keyUsed; no key, two", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o, p: rp } = await bought(a, b);
  const p = await paymentOf(o.orderId);
  const key = randomUUID();
  const refund = (body: object, id = p.id) => as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { reason: "Event moved", ...body });
  const sends = posts(rp.id), told = toldOf("money.refund");

  // All of it: the payment is then refundPending, and a repeat still answers the refund, not notPaid.
  const first = await refund({ amountPaise: o.amountPaise, key });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  assert.equal((await paymentOf(o.orderId)).status, "refundPending");
  const once = toldOf("money.refund") - told;
  assert.ok(once > 0);
  const again = await refund({ amountPaise: o.amountPaise, key });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.deepEqual(again.body, { ...first.body, repeat: true });
  assert.equal(first.body.repeat, undefined);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id))).length, 1);
  assert.equal(await auditsOf("money.refund", "refundId", first.body.id), 1);
  assert.equal(posts(rp.id) - sends, 1);
  assert.equal(toldOf("money.refund") - told, once);

  // The key on another amount, or another payment: keyUsed, and nothing made.
  const other = await bought(a, b);
  const q = await paymentOf(other.o.orderId);
  for (const [body, id] of [[{ amountPaise: 100, key }, p.id], [{ amountPaise: o.amountPaise, key }, q.id]] as const) {
    const r = await refund(body, id);
    assert.deepEqual([r.status, r.body.error, r.body.message], [409, "keyUsed", "This was already sent with other details. Close it and start again."]);
  }
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, q.id))).length, 0);

  // Another staff member's own key is theirs alone: the same key is a new refund for them.
  const boss2 = await join();
  await give(boss2, "money");
  assert.equal((await as(boss2)("POST", `/galaxy/money/payments/${q.id}/refund`, { amountPaise: 100, reason: "Event moved", key })).status, 201);

  // No key: two presses, two refunds, as before.
  const [x, y] = [await refund({ amountPaise: 100 }, q.id), await refund({ amountPaise: 100 }, q.id)];
  assert.deepEqual([x.status, y.status], [201, 201]);
  assert.notEqual(x.body.id, y.body.id);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, q.id))).length, 3);
});

test("API28 staff refund: two presses at once with one key make one refund, sent once; both answers name it", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o, p: rp } = await bought(a, b);
  const p = await paymentOf(o.orderId);
  const sends = posts(rp.id);
  const body = { amountPaise: 500, reason: "Seat was broken", key: randomUUID() };
  const [x, y] = await Promise.all([1, 2].map(() => as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, body)));
  assert.deepEqual([x!.status, y!.status].sort(), [200, 201], JSON.stringify([x!.body, y!.body]));
  assert.equal(x!.body.id, y!.body.id);
  assert.deepEqual([x, y].map((r) => [r!.status, r!.body.repeat ?? null]).sort(), [[200, true], [201, null]]); // the second says it's a repeat
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id))).length, 1);
  assert.equal(await auditsOf("money.refund", "refundId", x!.body.id), 1);
  assert.equal(posts(rp.id) - sends, 1);

  // One key on two payments at once: their locks don't meet, the key's index does. One refund; the other keyUsed.
  const other = await bought(a, b);
  const q = await paymentOf(other.o.orderId);
  const key = randomUUID();
  const both = await Promise.all([p.id, q.id].map((id) => as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 100, reason: "Seat was broken", key })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409], JSON.stringify(both.map((r) => r.body)));
  assert.equal(both.find((r) => r.status === 409)!.body.error, "keyUsed");
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.idemKey, key))).length, 1);
});

test("API28 staff refund: a repeat during the first's transaction waits on the payment's locks, then answers it (all of it went back, not notPaid)", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o, p: rp } = await bought(a, b);
  const p = await paymentOf(o.orderId);
  const sends = posts(rp.id);
  // The payment's row held on a connection of its own, so both presses are inside their transactions, waiting on
  // locks (the booking's or the payment's), before either looks for the key.
  let release!: () => void, held!: () => void;
  const gate = new Promise<void>((r) => (release = r)), ready = new Promise<void>((r) => (held = r));
  const holder = t.db.transaction(async (tx) => {
    await tx.select({ id: payments.id }).from(payments).where(eq(payments.id, p.id)).for("update");
    held();
    await gate;
  });
  await ready;
  const body = { amountPaise: o.amountPaise, reason: "Event moved", key: randomUUID() };
  const presses = [1, 2].map(() => as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, body));
  const waiting = async () => (await t.db.execute(sql`select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query ilike '%for update%'`)).length;
  for (let i = 0; i < 500 && (await waiting()) < 2; i++) await new Promise((r) => setTimeout(r, 10));
  const both = await waiting();
  release(); // before any assert, so a failure never leaves the row held
  await holder;
  assert.equal(both, 2);
  const [x, y] = await Promise.all(presses);
  assert.deepEqual([x!.status, y!.status].sort(), [200, 201], JSON.stringify([x!.body, y!.body]));
  assert.equal(x!.body.id, y!.body.id);
  assert.equal((await paymentOf(o.orderId)).status, "refundPending");
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id))).length, 1);
  assert.equal(await auditsOf("money.refund", "refundId", x!.body.id), 1);
  assert.equal(posts(rp.id) - sends, 1);
});

test("API28 keyed: a key's insert taken runs the write once more; taken again, it throws; with no key or another error, never again", async () => {
  const taken = { code: "23505" };
  let runs = 0;
  assert.equal(await keyed("k", async () => (++runs === 1 ? Promise.reject(taken) : "the first's")), "the first's");
  for (const key of ["k", undefined]) {
    runs = 0;
    await assert.rejects(keyed(key, async () => { runs++; throw taken; }), (e) => e === taken);
    assert.equal(runs, key ? 2 : 1);
  }
  const down = new Error("connection lost");
  runs = 0;
  await assert.rejects(keyed("k", async () => { runs++; throw down; }), (e) => e === down);
  assert.equal(runs, 1);
});

test("API28 staff payout: a repeat of the key answers the first's id; one payout, audit row and email; keyUsed on another event or amount; no key, two; two at once, one", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const [{ e }, { e: e2 }] = [await bought(a, b), await bought(a, b)];
  const key = randomUUID();
  const ask = (body: object) => as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: 1000, reason: "Paid by Orbit", ...body });
  const told = toldOf("money.payout.create");

  const first = await ask({ key });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const once = toldOf("money.payout.create") - told;
  assert.ok(once > 0);
  const again = await ask({ key });
  assert.deepEqual([again.status, again.body], [200, { id: first.body.id, repeat: true }]);
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.eventId, e.id))).length, 1);
  assert.equal(await auditsOf("money.payout.create", "payoutId", first.body.id), 1);
  assert.equal(toldOf("money.payout.create") - told, once);

  for (const body of [{ key, amountPaise: 999 }, { key, eventId: e2.id }, { key, eventId: undefined, hostId: e.hostId }]) {
    const r = await ask(body);
    assert.deepEqual([r.status, r.body.error], [409, "keyUsed"], JSON.stringify(body));
  }
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.eventId, e2.id))).length, 0);

  // No key: two presses, two payouts, as before.
  const [x, y] = [await ask({}), await ask({})];
  assert.deepEqual([x.status, y.status], [201, 201]);
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.eventId, e.id))).length, 3);

  // Two at once with a new key: one payout, both answers name it.
  const k2 = randomUUID();
  const [u, v] = await Promise.all([1, 2].map(() => ask({ key: k2, eventId: e2.id })));
  assert.deepEqual([u, v].map((r) => [r!.status, r!.body.repeat ?? null]).sort(), [[200, true], [201, null]]);
  assert.equal(u!.body.id, v!.body.id);
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.eventId, e2.id))).length, 1);
  assert.equal(await auditsOf("money.payout.create", "payoutId", u!.body.id), 1);

  // API33: once that payout is cancelled, its money is back and the same press (the same key, as the page read the same
  // left again) is a new payout, not a repeat of a dead one; pressed again, that one's repeat.
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${u!.body.id}/cancel`, { reason: "Ask again" })).status, 200);
  t.tick(MIN); // an ask's payouts are found by their created_at
  const anew = await ask({ key: k2, eventId: e2.id });
  assert.deepEqual([anew.status, anew.body.repeat], [201, undefined], JSON.stringify(anew.body));
  assert.notEqual(anew.body.id, u!.body.id);
  assert.deepEqual((await ask({ key: k2, eventId: e2.id })).body, { id: anew.body.id, repeat: true });
  assert.deepEqual((await t.db.select().from(payouts).where(eq(payouts.eventId, e2.id))).map((o) => o.status).sort(), ["cancelled", "requested"]);
});

test("/me/payments: a paid-twice refund isn't counted as this ticket's refund", async () => {
  const a = await join(), b = await join();
  const { o } = await bought(a, b);
  const p2 = capture(o.orderId, o.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: p2 } }), 200);
  const [twice] = await t.db.select().from(refunds).where(eq(refunds.razorpayPaymentId, p2.id));
  const rf = rzState.refunds.find((x) => x.receipt === twice!.id)!;
  assert.equal(await hook("refund.processed", { refund: { entity: { ...rf, status: "processed" } } }), 200);
  const mine = (await as(b)("GET", "/me/payments")).body;
  assert.deepEqual([mine.length, mine[0].status, mine[0].refundedPaise, mine[0].refundedAt], [1, "paid", 0, null]);
});

test("GET /payments/:orderId: the payer's own order only; asks Razorpay and settles captured money", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  assert.equal((await as(a)("GET", `/payments/${o.orderId}`)).status, 404);
  assert.equal((await t.call("GET", `/payments/${o.orderId}`)).status, 401);
  // Checkout closed with nothing tried: still created.
  assert.deepEqual((await as(b)("GET", `/payments/${o.orderId}`)).body, { status: "created", bookingId: null });
  // Authorized, not captured yet: confirming.
  const auth = capture(o.orderId, o.amountPaise, "authorized");
  assert.equal((await as(b)("GET", `/payments/${o.orderId}`)).body.status, "confirming");
  // Captured: settled here, the ticket given.
  rzState.captured.set(o.orderId, [{ ...auth, status: "captured" }]);
  const got = (await as(b)("GET", `/payments/${o.orderId}`)).body;
  assert.equal(got.status, "paid");
  assert.equal(got.bookingId, (await paymentOf(o.orderId)).bookingId);
  assert.equal((await bookingsOf(b)).length, 1);
  assert.deepEqual((await as(b)("GET", `/payments/${o.orderId}`)).body, { status: "paid", bookingId: got.bookingId });
});

test("Galaxy cancel: after a part refund only what's left goes back; unknown is 404; a host-cancelled one 409", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o } = await bought(a, b);
  const pay1 = await paymentOf(o.orderId);
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${pay1.id}/refund`, { amountPaise: 1000, reason: "Part" })).status, 201);
  assert.equal((await as(boss)("POST", `/galaxy/bookings/${pay1.bookingId}/cancel`, { reason: "Host asked us" })).status, 200);
  const rs = await t.db.select().from(refunds).where(eq(refunds.paymentId, pay1.id));
  assert.deepEqual(rs.map((r) => r.amountPaise).sort((x, y) => x - y), [1000, o.amountPaise - 1000]);
  assert.equal((await paymentOf(o.orderId)).status, "refundPending");

  assert.equal((await as(boss)("POST", `/galaxy/bookings/${crypto.randomUUID()}/cancel`, { reason: "Nobody" })).status, 404);
  const other = await bought(a, b);
  const bk = (await paymentOf(other.o.orderId)).bookingId!;
  await t.db.update(bookings).set({ status: "cancelledByHost" }).where(eq(bookings.id, bk));
  assert.equal((await as(boss)("POST", `/galaxy/bookings/${bk}/cancel`, { reason: "Again" })).status, 409);
});

test("Galaxy cancel with Razorpay off: a paid booking is refused, a free one still goes", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { o } = await bought(a, b);
  const paid = (await paymentOf(o.orderId)).bookingId!;
  const free = await publish(a, { pricePaise: 0 });
  const tk = (await as(b)("POST", `/events/${free.id}/book`, { ticketTypeId: free.tier, quantity: 1 })).body;
  const offApp = moneyRoutes({ db: t.db, secret: t.secret, notify: t.notify, now: t.now } as never);
  const cancel = async (id: string) => {
    const res = await offApp.request(`/galaxy/bookings/${id}/cancel`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${boss.access}` },
      body: JSON.stringify({ reason: "Razorpay is off" }),
    });
    return { status: res.status, body: (await res.json()) as { error?: string } };
  };
  const r = await cancel(paid);
  assert.deepEqual([r.status, r.body.error], [503, "paymentsOff"]);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, paid)))[0]!.status, "confirmed");
  assert.equal((await cancel(tk.id)).status, 200);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, tk.id)))[0]!.status, "cancelled");
});

test("GET /payments/:orderId: Razorpay down is a 502; any open attempt is pending; late money on an expired order settles; a day on, the DB answers; 10 a minute", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  const status = () => as(b)("GET", `/payments/${o.orderId}`);
  rzState.ordersDown = true;
  const down = await status();
  rzState.ordersDown = false;
  assert.deepEqual([down.status, down.body.error], [502, "paymentsDown"]);
  // A UPI request sent, not answered: Razorpay's attempt is still created.
  const open = capture(o.orderId, o.amountPaise, "created");
  assert.deepEqual((await status()).body, { status: "pending", bookingId: null });
  // A declined card before it: the UPI request can still be approved, so still pending, also once the card's webhook has
  // marked the order failed. Paying again gives the same order while it's open; once it's failed, a new one waits for the
  // request (API39).
  const card = { ...open, id: "pay_declined", status: "failed" };
  rzState.captured.set(o.orderId, [card, open]);
  assert.deepEqual((await status()).body, { status: "pending", bookingId: null });
  // Money authorized beside an open attempt is confirming, not pending.
  rzState.captured.set(o.orderId, [open, { ...open, id: "pay_authorized", status: "authorized" }]);
  assert.equal((await status()).body.status, "confirming");
  rzState.captured.set(o.orderId, [card, open]);
  const same = await pay(b, e);
  assert.deepEqual([same.status, same.body.orderId], [200, o.orderId]);
  assert.equal(await hook("payment.failed", { payment: { entity: card } }), 200);
  assert.equal((await paymentOf(o.orderId)).status, "failed");
  assert.deepEqual((await status()).body, { status: "pending", bookingId: null });
  assert.equal((await pay(b, e)).body.error, "payOpen");
  // Razorpay gives up on the UPI request too: nothing was taken.
  rzState.captured.set(o.orderId, [card, { ...open, status: "failed" }]);
  assert.deepEqual((await status()).body, { status: "failed", bookingId: null });
  const anew = await pay(b, e);
  assert.equal(anew.status, 201);
  assert.notEqual(anew.body.orderId, o.orderId);
  // The order expired, then the money landed late: a seat, whatever else is still open.
  await t.db.update(payments).set({ status: "expired" }).where(eq(payments.razorpayOrderId, o.orderId));
  rzState.captured.set(o.orderId, [{ ...open, id: "pay_other" }, { ...open, status: "captured" }]);
  const late = await status();
  assert.equal(late.body.status, "paid");
  assert.equal((await bookingsOf(b)).length, 1);

  // An open order over a day old: no call to Razorpay.
  const c = await join();
  const oc = (await pay(c, e)).body;
  t.tick(25 * HOUR);
  const before = rzState.calls.length;
  assert.deepEqual((await as(c)("GET", `/payments/${oc.orderId}`)).body, { status: "created", bookingId: null });
  assert.equal(rzState.calls.length, before);
  // Ten a minute each.
  for (let i = 0; i < 9; i++) assert.equal((await as(c)("GET", `/payments/${oc.orderId}`)).status, 200);
  assert.equal((await as(c)("GET", `/payments/${oc.orderId}`)).status, 429);
  t.tick(MIN);
  assert.equal((await as(c)("GET", `/payments/${oc.orderId}`)).status, 200);
});

// ---------- Paying for a held slot (X8): POST /venues/:hostId/holds/:claimId/pay, settled through confirmHold ----------

// A venue open 11 AM to 2 AM with one priced PC (₹500 an hour), the clock at the next 6:20 PM India time, and a held
// hour at 7 PM (or `ahead` of 6:20 PM). People join after the tick: access tokens last 15 minutes. The venue's cut-off
// is the API's default (2 hours) unless `cutoffMinutes` says.
const IST = 330 * MIN;
const heldSlot = async (o: { ahead?: number; cutoffMinutes?: number; pricePaise?: number } = {}) => {
  t.tick(((66_000_000 - ((t.now() + IST) % DAY)) + DAY) % DAY);
  const start = t.now() + (o.ahead ?? 40 * MIN); // 7 PM
  const a = await join(), b = await join();
  const h = (await as(a)("POST", "/hosts", { name: `Slot Club ${++hn}`, kind: "venue", city: "Hyderabad" })).body.id as string;
  const week = Array(7).fill([11, 26]);
  const venue = { address: "1 Road", area: "Madhapur", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week, cutoffMinutes: o.cutoffMinutes };
  assert.equal((await as(a)("PUT", `/venues/${h}`, venue)).status, 201);
  const s = await as(a)("POST", `/venues/${h}/stations`, { name: "Gaming PC", unit: "PC", count: 1, pricePaise: o.pricePaise ?? 50000, tile: "gaming" });
  assert.equal(s.status, 201, JSON.stringify(s.body));
  const hold = await as(b)("POST", `/venues/${h}/holds`, { stationId: s.body.id, start: new Date(start).toISOString(), hours: 1, count: 1 });
  assert.equal(hold.status, 201, JSON.stringify(hold.body));
  return { a, b, h, stationId: s.body.id as string, claimId: hold.body.id as string, start };
};
const payHold = (u: P, h: string, claimId: string) => as(u)("POST", `/venues/${h}/holds/${claimId}/pay`);
const claimOf = async (id: string) => (await t.db.select().from(stationClaims).where(eq(stationClaims.id, id)))[0]!;

test("slot pay: the server's amount, the same order on a second tap; paid → booked, the team told, the code on confirm", async () => {
  const { b, h, claimId } = await heldSlot();
  // Not paid yet: the free confirm asks for money.
  assert.equal((await as(b)("POST", `/venues/${h}/holds/${claimId}/confirm`)).status, 402);
  const o = await payHold(b, h, claimId);
  assert.equal(o.status, 201, JSON.stringify(o.body));
  assert.equal(o.body.breakdown.pricePaise, 50000);
  assert.equal(o.body.amountPaise, o.body.breakdown.amountPaise);
  assert.equal(o.body.already, false);
  const again = await payHold(b, h, claimId);
  assert.deepEqual([again.status, again.body.orderId, again.body.already], [200, o.body.orderId, true]);
  const notices = t.notices.length;
  const p = capture(o.body.orderId, o.body.amountPaise);
  const v = await verify(b, o.body.orderId, p.id);
  assert.deepEqual([v.status, v.body.status], [200, "paid"]);
  const c = await claimOf(claimId);
  assert.equal(c.status, "paid");
  assert.ok(c.code);
  assert.equal((await paymentOf(o.body.orderId)).status, "paid");
  assert.equal(t.notices.slice(notices).filter((x) => x.kind === "slotBooked").length, 1);
  const done = await as(b)("POST", `/venues/${h}/holds/${claimId}/confirm`);
  assert.deepEqual([done.status, done.body.code], [200, c.code]);
  // Booked: no second order.
  assert.deepEqual([(await payHold(b, h, claimId)).status], [409]);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, (await paymentOf(o.body.orderId)).id))).length, 0);
});

test("slot pay: money after the hold lapsed and the station was taken, or after the start: refunded in full, said why", async () => {
  // Taken: the hold ran out, someone else booked the one PC for that hour, then the money landed.
  const x = await heldSlot();
  const o = (await payHold(x.b, x.h, x.claimId)).body;
  t.tick(11 * MIN);
  await t.db.insert(stationClaims).values({ stationId: x.stationId, kind: "booking", status: "paid", count: 1, startsAt: new Date(x.start), endsAt: new Date(x.start + HOUR), userId: x.a.me.id });
  const notices = t.notices.length;
  const p = capture(o.orderId, o.amountPaise);
  const v = await verify(x.b, o.orderId, p.id);
  assert.deepEqual([v.status, v.body.status, v.body.reason], [200, "refundPending", "full"]);
  assert.equal((await claimOf(x.claimId)).status, "held");
  const row = await paymentOf(o.orderId);
  assert.equal(row.status, "refundPending");
  const back = await t.db.select().from(refunds).where(eq(refunds.paymentId, row.id));
  assert.deepEqual(back.map((r) => r.amountPaise), [o.amountPaise]); // in full, fee too
  assert.ok(rzState.refunds.some((r) => r.payment_id === p.id && r.amount === o.amountPaise)); // sent after commit
  const told = t.notices.slice(notices);
  assert.ok(told.some((n) => n.kind === "soldOutWhilePaying" && "userId" in n.to && n.to.userId === x.b.me.id));
  assert.ok(!told.some((n) => n.kind === "slotBooked"));

  // Lapsed past its start: the webhook brings it, the same refund.
  const y = await heldSlot();
  const oy = (await payHold(y.b, y.h, y.claimId)).body;
  t.tick(41 * MIN);
  const py = capture(oy.orderId, oy.amountPaise);
  assert.equal(await hook("payment.captured", { payment: { entity: py } }), 200);
  const ry = await paymentOf(oy.orderId);
  assert.equal(ry.status, "refundPending");
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, ry.id))).length, 1);
  assert.equal((await claimOf(y.claimId)).status, "held");
  // A lapsed hold gets no new order.
  assert.equal((await payHold(y.b, y.h, y.claimId)).status, 409);
});

test("slot pay: notFound for a made-up claim or someone else's hold", async () => {
  const { a, b, h, claimId } = await heldSlot();
  assert.equal((await payHold(b, h, "00000000-0000-4000-8000-000000000000")).status, 404);
  assert.equal((await payHold(a, h, claimId)).status, 404); // the venue's own admin can't pay a player's hold
  assert.equal((await payHold(b, "00000000-0000-4000-8000-000000000000", claimId)).status, 404);
});

test("slot hold: refused while a payment on the player's other hold there is still open, live or run out", async () => {
  const { a, b, h, claimId, stationId, start } = await heldSlot();
  const hold = (u = b) => as(u)("POST", `/venues/${h}/holds`, { stationId, start: new Date(start + HOUR).toISOString(), hours: 1, count: 1 });
  const o = (await payHold(b, h, claimId)).body;
  // A declined card, and a UPI request not answered yet.
  const card = capture(o.orderId, o.amountPaise, "failed");
  const upi = capture(o.orderId, o.amountPaise, "created");
  const no = await hold();
  assert.deepEqual([no.status, no.body], [409, { error: "payOpen", message: "Your last payment here is still open. You can hold another time once it settles, usually within 10 minutes." }]);
  assert.ok((await claimOf(claimId)).holdEndsAt!.getTime() > t.now()); // the first hold stands
  // Someone else isn't held up by it, nor is Razorpay asked for them.
  const calls = rzState.calls.length;
  assert.equal((await hold(a)).status, 201);
  assert.equal(rzState.calls.length, calls);
  await t.db.delete(stationClaims).where(eq(stationClaims.userId, a.me.id));
  // The card's webhook marks the order failed, and the hold runs out: the request can still be approved.
  assert.equal(await hook("payment.failed", { payment: { entity: card } }), 200);
  t.tick(11 * MIN);
  assert.equal((await hold()).body.error, "payOpen");
  // Approved, not settled yet: still refused. Razorpay not answering: not guessed.
  for (const status of ["authorized", "captured"]) {
    rzState.captured.set(o.orderId, [card, { ...upi, status }]);
    assert.equal((await hold()).body.error, "payOpen", status);
  }
  rzState.ordersDown = true;
  const down = await hold();
  rzState.ordersDown = false;
  assert.deepEqual([down.status, down.body.error], [502, "paymentsDown"]);
  // Razorpay gives up on it: the new time is held.
  rzState.captured.set(o.orderId, [card, { ...upi, status: "failed" }]);
  assert.equal((await hold()).status, 201);
});

test("slot hold: an open payment counts on an older order and a hold let go, for an hour, and only at its own venue", async () => {
  const x = await heldSlot();
  // Another venue, by hand: a second heldSlot() would move the clock on a day.
  const h2 = (await as(x.a)("POST", "/hosts", { name: `Slot Club ${++hn}`, kind: "venue", city: "Hyderabad" })).body.id as string;
  assert.equal((await as(x.a)("PUT", `/venues/${h2}`, { address: "1 Road", area: "Madhapur", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week: Array(7).fill([11, 26]) })).status, 201);
  const s2 = await as(x.a)("POST", `/venues/${h2}/stations`, { name: "Gaming PC", unit: "PC", count: 1, pricePaise: 50000, tile: "gaming" });
  const other = { ...x, h: h2, stationId: s2.body.id as string };
  const hold = (v: typeof x) => as(x.b)("POST", `/venues/${v.h}/holds`, { stationId: v.stationId, start: new Date(v.start + HOUR).toISOString(), hours: 1, count: 1 });
  // The first order fails with a UPI request still open on it; Pay again makes a second, closed unpaid.
  const o = (await payHold(x.b, x.h, x.claimId)).body;
  const card = capture(o.orderId, o.amountPaise, "failed");
  capture(o.orderId, o.amountPaise, "created");
  assert.equal(await hook("payment.failed", { payment: { entity: card } }), 200);
  const o2 = await payHold(x.b, x.h, x.claimId);
  assert.equal(o2.status, 201);
  assert.notEqual(o2.body.orderId, o.orderId);
  assert.equal((await hold(x)).body.error, "payOpen");
  // Letting the hold go first is no way round it.
  assert.equal((await as(x.b)("DELETE", `/venues/${x.h}/holds/${x.claimId}`)).status, 204);
  assert.equal((await hold(x)).body.error, "payOpen");
  assert.equal((await hold(other)).status, 201);
  // Both orders just inside the hour, then past it: not asked about any more.
  const made = (ms: number) => t.db.update(payments).set({ createdAt: new Date(t.now() - ms) }).where(eq(payments.claimId, x.claimId));
  await made(59 * MIN);
  assert.equal((await hold(x)).body.error, "payOpen");
  await made(61 * MIN);
  const calls = rzState.calls.length;
  assert.equal((await hold(x)).status, 201);
  assert.equal(rzState.calls.length, calls);
});

test("slot hold: an order closed unpaid doesn't stop a new hold, nor does a booked slot; ten asks a minute", async () => {
  const { b, h, claimId, stationId, start } = await heldSlot();
  const hold = (hours: number) => as(b)("POST", `/venues/${h}/holds`, { stationId, start: new Date(start + hours * HOUR).toISOString(), hours: 1, count: 1 });
  await payHold(b, h, claimId); // checkout closed, nothing tried
  const second = await hold(1);
  assert.equal(second.status, 201, JSON.stringify(second.body));
  assert.ok((await claimOf(claimId)).holdEndsAt!.getTime() <= t.now()); // one live hold a venue, as before
  const o = (await payHold(b, h, second.body.id)).body;
  const upi = capture(o.orderId, o.amountPaise, "created");
  for (let i = 0; i < 9; i++) assert.equal((await hold(2)).status, 409);
  assert.equal((await hold(2)).status, 429);
  t.tick(MIN);
  // Paid and booked: another slot can be held.
  rzState.captured.set(o.orderId, [{ ...upi, status: "captured" }]);
  assert.equal((await verify(b, o.orderId, upi.id)).body.status, "paid");
  assert.equal((await hold(2)).status, 201);
});

test("slot pay: a webhook that arrives twice books once, refunds nothing", async () => {
  const { b, h, claimId } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  const p = capture(o.orderId, o.amountPaise);
  const notices = t.notices.length;
  assert.equal(await hook("payment.captured", { payment: { entity: p } }, { id: "evt_slot_dup" }), 200);
  const code = (await claimOf(claimId)).code;
  assert.ok(code);
  assert.equal(await hook("payment.captured", { payment: { entity: p } }, { id: "evt_slot_dup" }), 200);
  // A second event id for the same payment: settled already, nothing more.
  assert.equal(await hook("payment.captured", { payment: { entity: p } }), 200);
  assert.equal((await claimOf(claimId)).code, code);
  assert.equal(t.notices.slice(notices).filter((x) => x.kind === "slotBooked").length, 1);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, (await paymentOf(o.orderId)).id))).length, 0);
});

test("slot pay: a paused place or an archived station takes no order", async () => {
  const one = await heldSlot();
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, one.h));
  const r = await payHold(one.b, one.h, one.claimId);
  assert.deepEqual([r.status, r.body.error], [409, "hostClosed"]);
  const two = await heldSlot();
  await t.db.update(stations).set({ archivedAt: new Date(t.now()) }).where(eq(stations.id, two.stationId));
  assert.equal((await payHold(two.b, two.h, two.claimId)).body.error, "hostClosed");
  assert.equal((await t.db.select().from(payments).where(eq(payments.claimId, two.claimId))).length, 0);
});

test("slot pay: deleting the account refunds an upcoming paid slot in full", async () => {
  const { b, h, claimId } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  assert.equal((await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, b.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  const p = await paymentOf(o.orderId);
  assert.equal(p.status, "refundPending");
  const [r] = await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id));
  assert.deepEqual([r!.amountPaise, r!.status], [o.amountPaise, "requested"]);
});

// ---------- A host's own money (X4): GET /hosts/:id/money, POST /hosts/:id/payouts, the payout account ----------

const audits = async (action: string) => JSON.stringify(await t.db.select().from(auditLog).where(eq(auditLog.action, action)));

test("host money: Admins only; the account masked and never logged; an ask waits 3 days, a verified account and what's there", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const h = e.hostId;

  // Not an Admin of this host: the same 404 as anything else that isn't there.
  assert.equal((await as(b)("GET", `/hosts/${h}/money`)).status, 404);
  assert.equal((await as(b)("GET", `/hosts/${h}/payout-account`)).status, 404);
  assert.equal((await as(b)("PUT", `/hosts/${h}/payout-account`, { upi: "riya@okhdfc" })).status, 404);
  assert.equal((await as(b)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: 100 })).status, 404);

  const m = (await as(a)("GET", `/hosts/${h}/money`)).body;
  assert.deepEqual([m.plan, m.account, m.venue, m.payouts], ["3+2", null, null, []]);
  const earned = m.events.find((x: { eventId: string }) => x.eventId === e.id);
  assert.ok(earned.availablePaise > 0);
  assert.equal(Date.parse(earned.opensAt) - Date.parse(earned.endsAt), 3 * DAY);

  // Too soon: the event hasn't ended 3 days ago.
  const soon = await as(a)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: 100 });
  assert.deepEqual([soon.status, soon.body.error], [409, "notYet"]);

  assert.equal((await as(a)("PUT", `/hosts/${h}/payout-account`, { holder: "Riya Kapoor", account: "1234", ifsc: "HDFC0001234" })).status, 400);
  assert.equal((await as(a)("PUT", `/hosts/${h}/payout-account`, { holder: "Riya Kapoor", account: "123456789012", ifsc: "HDFC1001234" })).status, 400);
  const notices = t.notices.length;
  const put = await as(a)("PUT", `/hosts/${h}/payout-account`, { holder: "Riya Kapoor", account: "1234 5678 9012", ifsc: "hdfc0001234" });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual(
    [put.body.kind, put.body.bankName, put.body.last4, put.body.holder, put.body.state],
    ["bank", "HDFC Bank", "9012", "Riya Kapoor", "checking"],
  );
  assert.ok(!JSON.stringify(put.body).includes("123456789012") && !JSON.stringify(put.body).includes("HDFC0001234"));
  assert.ok(!(await audits("payouts.account")).includes("123456789012"));
  assert.ok(t.notices.slice(notices).some((x) => x.kind === "bankChanged" && (x.to as any).userId === a.me.id));

  t.tick(DAY + 2 * HOUR + 3 * DAY + MIN);
  const unchecked = await as(a)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: 100 });
  assert.deepEqual([unchecked.status, unchecked.body.error], [409, "accountNotVerified"]);

  // Galaxy sees it whole, and verifies only the details it saw.
  const acc = (await as(boss)("GET", "/galaxy/money/payout-accounts")).body.find((x: { hostId: string }) => x.hostId === h);
  assert.deepEqual([acc.accountNumber, acc.ifsc, acc.state], ["123456789012", "HDFC0001234", "checking"]);
  assert.equal((await as(a)("POST", `/galaxy/money/payout-accounts/${h}/verify`, { reason: "Checked", seen: acc.updatedAt })).status, 404);
  const stale = await as(boss)("POST", `/galaxy/money/payout-accounts/${h}/verify`, { reason: "Checked", seen: new Date(0).toISOString() });
  assert.deepEqual([stale.status, stale.body.error], [409, "changed"]);
  assert.equal((await as(boss)("POST", `/galaxy/money/payout-accounts/${h}/verify`, { reason: "Penny drop matched", seen: acc.updatedAt })).status, 200);
  assert.equal((await as(boss)("POST", `/galaxy/money/payout-accounts/${h}/verify`, { reason: "Again", seen: acc.updatedAt })).body.error, "already");
  assert.ok(t.notices.some((x) => x.kind === "bankChecked" && (x.to as any).userId === a.me.id));
  assert.equal((await as(a)("GET", `/hosts/${h}/payout-account`)).body.state, "verified");

  const over = await as(a)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: earned.availablePaise + 1 });
  assert.deepEqual([over.status, over.body.error], [400, "tooMuch"]);
  const ask = await as(a)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: earned.availablePaise });
  assert.equal(ask.status, 201, JSON.stringify(ask.body));
  const after = (await as(a)("GET", `/hosts/${h}/money`)).body;
  assert.deepEqual([after.payouts[0].status, after.payouts[0].eventTitle], ["requested", "Open Mic Night"]);
  assert.equal(after.events.find((x: { eventId: string }) => x.eventId === e.id).availablePaise, 0);
  assert.ok((await audits("payouts.request")).includes(ask.body.id));
  const listed = (await as(boss)("GET", "/galaxy/money/payouts")).body.payouts.find((x: { id: string }) => x.id === ask.body.id);
  assert.deepEqual([listed.fromHost, listed.askedByName], [true, "Riya Kapoor"]);

  // Replaced with a UPI ID: checked again, the ID itself never goes back. Galaxy rejects it with a reason.
  const upi = await as(a)("PUT", `/hosts/${h}/payout-account`, { upi: "riya.kapoor@okhdfc" });
  assert.deepEqual([upi.body.kind, upi.body.bankName, upi.body.state], ["upi", "UPI · okhdfc", "checking"]);
  assert.ok(!JSON.stringify(upi.body).includes("riya.kapoor@okhdfc"));
  assert.ok(!(await audits("payouts.account")).includes("riya.kapoor"));
  const seen = (await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, h)))[0]!.updatedAt.toISOString();
  assert.equal((await as(boss)("POST", `/galaxy/money/payout-accounts/${h}/reject`, { reason: "Name doesn't match", seen })).status, 200);
  assert.deepEqual(
    [(await as(a)("GET", `/hosts/${h}/payout-account`)).body.state, (await as(a)("GET", `/hosts/${h}/payout-account`)).body.reason],
    ["rejected", "Name doesn't match"],
  );
});

test("venue payouts: slot money 3 days after the slot ends, one ask a week; Galaxy pays a Venue with no event", async () => {
  const boss = await join();
  await give(boss, "money");
  const { a, b, h, claimId, start } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  assert.equal((await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");

  const v = (await as(a)("GET", `/hosts/${h}/money`)).body.venue;
  assert.equal(v.bookings, 1);
  assert.ok(v.earningsPaise > 0);
  // Not played yet: earned, waiting till 3 days after it ends, not available.
  assert.deepEqual([v.waitingPaise, v.availablePaise, v.nextAskAt, v.opensAt], [v.earningsPaise, 0, null, new Date(start + HOUR + 3 * DAY).toISOString()]);
  await as(a)("PUT", `/hosts/${h}/payout-account`, { holder: "Riya Kapoor", account: "123456789012", ifsc: "SBIN0001234" });
  await t.db.update(payoutAccounts).set({ state: "verified" }).where(eq(payoutAccounts.hostId, h));
  assert.equal((await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 1 })).body.error, "tooMuch");

  t.tick(start + HOUR + MIN - t.now());
  const played = (await as(a)("GET", `/hosts/${h}/money`)).body.venue;
  assert.deepEqual([played.waitingPaise, played.availablePaise, played.opensAt], [v.earningsPaise, 0, new Date(start + HOUR + 3 * DAY).toISOString()]);
  t.tick(3 * DAY);
  const ready = (await as(a)("GET", `/hosts/${h}/money`)).body.venue;
  assert.deepEqual([ready.waitingPaise, ready.availablePaise], [0, v.earningsPaise]);
  assert.equal((await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: ready.availablePaise - 100 })).status, 201);
  const week = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 100 });
  assert.deepEqual([week.status, week.body.error], [409, "weekly"]);
  assert.ok((await as(a)("GET", `/hosts/${h}/money`)).body.venue.nextAskAt);

  // Galaxy isn't held to the week, and pays a Venue by host with no event.
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { hostId: h, amountPaise: 101, reason: "Slots" })).body.error, "tooMuch");
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { hostId: h, eventId: claimId, amountPaise: 1, reason: "Both" })).status, 400);
  const staff = await as(boss)("POST", "/galaxy/money/payouts", { hostId: h, amountPaise: 100, reason: "Slots" });
  assert.equal(staff.status, 201, JSON.stringify(staff.body));
  const g = (await as(boss)("GET", "/galaxy/money/payouts")).body;
  const rows = g.payouts.filter((x: { hostId: string }) => x.hostId === h);
  assert.deepEqual(rows.map((x: { eventId: string | null; fromHost: boolean }) => [x.eventId, x.fromHost]).sort(), [[null, false], [null, true]]);
  assert.equal(g.venues.find((x: { hostId: string }) => x.hostId === h).availablePaise, 0);

  t.tick(8 * DAY);
  assert.equal((await as(a)("GET", `/hosts/${h}/money`)).body.venue.nextAskAt, null);
});

// Orbit's host agreement holds back a host's own payout asks, not staff's. The agreement goes again at the end, so
// the tests after this one ask as before.
test("host agreement: no payout ask till the owner signs, then it goes; a version that asks again closes it again; staff still pay", async () => {
  const a = await join(), b = await join(), staff = await join(), boss = await join();
  await give(staff, "hosts");
  await give(boss, "money");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  await account(e.hostId);
  t.tick(DAY + 2 * HOUR + 3 * DAY + MIN);
  const publishAgreement = async (resign: boolean, body: string) => {
    assert.equal((await as(staff)("PUT", "/galaxy/documents/host-agreement", { title: "Host agreement", body })).status, 200);
    assert.equal((await as(staff)("POST", "/galaxy/documents/host-agreement/publish", { resign })).status, 200);
  };
  const ask = () => as(a)("POST", `/hosts/${e.hostId}/payouts`, { eventId: e.id, amountPaise: 100 });
  const signIt = async () => {
    const paper = (await as(a)("GET", `/hosts/${e.hostId}/agreement`)).body.paper;
    t.tick(31_000);
    assert.equal((await as(a)("POST", `/me/papers/${paper.id}/code`)).status, 200);
    assert.equal((await as(a)("POST", `/me/papers/${paper.id}`, { name: "Riya Kapoor", code: t.lastCode(`+91${a.p}`) })).status, 200);
  };
  try {
    assert.equal((await as(staff)("POST", "/galaxy/documents", { slug: "host-agreement", audience: "host", title: "Host agreement", body: "x" })).status, 201);
    await publishAgreement(false, "{{host}} agrees.");

    assert.deepEqual([(await ask()).status, (await ask()).body.error], [409, "agreementNeeded"]);
    assert.equal((await as(a)("POST", `/hosts/${e.hostId}/payouts`, { amountPaise: 100 })).body.error, "agreementNeeded"); // one ask across events too
    await signIt();
    const yes = await ask();
    assert.equal(yes.status, 201, JSON.stringify(yes.body));

    await publishAgreement(true, "{{host}} agrees to the new terms.");
    assert.equal((await ask()).body.error, "agreementNeeded");
    // Staff paying from Galaxy aren't held back: only the host's own ask is.
    const byStaff = await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: 100, reason: "Paid by Orbit" });
    assert.equal(byStaff.status, 201, JSON.stringify(byStaff.body));
    await signIt();
    assert.equal((await ask()).body.error, "askOpen"); // past the agreement, held by the open ask
  } finally {
    const docs = t.db.select({ id: documents.id }).from(documents).where(eq(documents.slug, HOST_AGREEMENT));
    await t.db.delete(signatures).where(inArray(signatures.documentId, docs));
    await t.db.delete(documents).where(eq(documents.slug, HOST_AGREEMENT));
  }
});

// ---------- X4 review: what a host or staff can't do ----------

const earnedOn = async (boss: P, eventId: string) =>
  (await as(boss)("GET", "/galaxy/money/payouts")).body.earnings.find((x: { eventId: string }) => x.eventId === eventId);

test("host asks: two at once, one wins; Crew, ended seats and other hosts' Admins get 404; an open ask blocks archive; only a cancel's reason shows", async () => {
  const a = await join(), b = await join(), boss = await join(), crew = await join(), gone = await join();
  await give(boss, "money");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const h = e.hostId;
  await account(h);
  const other = await publish(b);
  await account(other.hostId);
  const now = new Date(t.now());
  await t.db.insert(teamRoles).values([
    { hostId: h, role: "crew", contact: `+91${crew.p}`, userId: crew.me.id, addedBy: a.me.id, addedAt: now, acceptedAt: now, startedAt: now },
    { hostId: h, role: "admin", contact: `+91${gone.p}`, userId: gone.me.id, addedBy: a.me.id, addedAt: now, acceptedAt: now, startedAt: now, endedAt: now, endedBy: a.me.id, endReason: "removed" },
  ]);
  t.tick(DAY + 2 * HOUR + 3 * DAY + MIN);

  for (const u of [crew, gone]) {
    assert.equal((await as(u)("GET", `/hosts/${h}/money`)).status, 404);
    assert.equal((await as(u)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: 100 })).status, 404);
    assert.equal((await as(u)("PUT", `/hosts/${h}/payout-account`, { upi: "crew@okhdfc" })).status, 404);
  }
  // Another host's Admin naming this host's event, through their own host.
  assert.equal((await as(b)("POST", `/hosts/${other.hostId}/payouts`, { eventId: e.id, amountPaise: 100 })).status, 404);

  const [x, y] = await Promise.all([1, 2].map(() => as(a)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: 100 })));
  assert.deepEqual([x!.status, y!.status].sort(), [201, 409]);
  const [won, lost] = x!.status === 201 ? [x!, y!] : [y!, x!];
  assert.equal(lost.body.error, "askOpen");

  const busy = await as(a)("POST", `/hosts/${h}/archive`);
  assert.deepEqual([busy.status, busy.body.error], [409, "busy"]);

  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${won.body.id}/cancel`, { reason: "Ask for all of it" })).status, 200);
  const staff = await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: 100, reason: "Internal: split payment" });
  assert.equal(staff.status, 201);
  const listed = (await as(a)("GET", `/hosts/${h}/money`)).body.payouts as { id: string; reason: string | null }[];
  assert.equal(listed.find((p) => p.id === won.body.id)!.reason, "Ask for all of it");
  assert.equal(listed.find((p) => p.id === staff.body.id)!.reason, null);
});

test("staff never refund, send a refund again, cancel a booking or a payout, or change fees on a host they're on", async () => {
  const boss = await join(), b = await join(), other = await join();
  await give(boss, "money");
  await give(other, "money");
  const { e, o } = await bought(boss, b); // boss's own host
  const pay = await paymentOf(o.orderId);
  const refused = async (m: string, path: string, body: object) => {
    const r = await as(boss)(m, path, body);
    assert.deepEqual([r.status, r.body.error], [403, "ownHost"], path);
  };
  await refused("POST", `/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Mine" });
  assert.deepEqual(await t.db.select().from(refunds).where(eq(refunds.paymentId, pay.id)), []);
  await refused("POST", `/galaxy/bookings/${pay.bookingId}/cancel`, { reason: "Mine" });
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, pay.bookingId!)))[0]!.status, "confirmed");
  const fees = () => t.db.select({ plan: hosts.feePlan, included: hosts.feeIncluded }).from(hosts).where(eq(hosts.id, e.hostId));
  const had = await fees();
  await refused("PUT", `/galaxy/money/fees/${e.hostId}`, { plan: had[0]!.plan === "3+2" ? "5+0" : "3+2", feeIncluded: !had[0]!.included, reason: "Mine" });
  assert.deepEqual(await fees(), had);
  // A refund staff off the host made, then failed.
  const made = await as(other)("POST", `/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
  assert.equal(made.status, 201);
  await t.db.update(refunds).set({ status: "failed", nextAttemptAt: null }).where(eq(refunds.id, made.body.id));
  await refused("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Mine" });
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, made.body.id)))[0]!.nextAttemptAt, null);
  const [po] = await t.db
    .insert(payouts)
    .values({ hostId: e.hostId, eventId: e.id, amountPaise: 1, askedBy: other.me.id, fromHost: false, by: other.me.id, at: new Date(t.now()), createdAt: new Date(t.now()) })
    .returning();
  await refused("POST", `/galaxy/money/payouts/${po!.id}/cancel`, { reason: "Mine" });
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.id, po!.id)))[0]!.status, "requested");
  // Staff off the host still act.
  assert.equal((await as(other)("POST", `/galaxy/money/payouts/${po!.id}/cancel`, { reason: "Ask again" })).status, 200);
  assert.equal((await as(other)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Again" })).status, 200);
  assert.equal((await as(other)("PUT", `/galaxy/money/fees/${e.hostId}`, { plan: "5+0", feeIncluded: false, reason: "Host asked" })).status, 200);
});

test("staff never refund, send a refund again on, or cancel their own payment or booking, or an event they paid for; the platform owner can", async () => {
  const a = await join(), boss = await join(), other = await join();
  await give(boss, "money");
  await give(other, "money");
  const { o } = await bought(a, boss); // boss's own ticket, on a host they're not on
  const pay = await paymentOf(o.orderId);
  const refused = async (path: string, body: object) => {
    const r = await as(boss)("POST", path, body);
    assert.deepEqual([r.status, r.body.error], [403, "ownBooking"], path);
  };
  const actedBy = async () => (await t.db.select().from(auditLog).where(eq(auditLog.actorId, boss.me.id))).filter((x) => x.action !== "bookings.search");
  // A part refund would keep the seat and hand the money back.
  await refused(`/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Mine" });
  assert.deepEqual(await t.db.select().from(refunds).where(eq(refunds.paymentId, pay.id)), []);
  assert.equal((await paymentOf(o.orderId)).status, "paid");
  await refused(`/galaxy/bookings/${pay.bookingId}/cancel`, { reason: "Mine" });
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, pay.bookingId!)))[0]!.status, "confirmed");
  // A refund someone else made on it, then failed.
  const made = await as(other)("POST", `/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
  assert.equal(made.status, 201);
  await t.db.update(refunds).set({ status: "failed", nextAttemptAt: null }).where(eq(refunds.id, made.body.id));
  await refused(`/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Mine" });
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, made.body.id)))[0]!.nextAttemptAt, null);
  // Nor cancel an event they hold a paid ticket to: it would send all of theirs back, fee included.
  await give(boss, "hosts");
  await refused(`/galaxy/events/${pay.eventId}/cancel`, { reason: "Mine" });
  assert.equal((await t.db.select({ s: events.status }).from(events).where(eq(events.id, pay.eventId!)))[0]!.s, "published");
  assert.deepEqual(await actedBy(), []);
  // Staff it isn't theirs still act.
  assert.equal((await as(other)("POST", `/galaxy/money/refunds/${made.body.id}/retry`, { reason: "Again" })).status, 200);
  // The platform owner is never locked out, as on a host they're on.
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, boss.me.id));
  try {
    assert.equal((await as(boss)("POST", `/galaxy/bookings/${pay.bookingId}/cancel`, { reason: "Test ticket" })).status, 200);
  } finally {
    await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, boss.me.id));
  }
});

// API33: an account of theirs is one that has signed in on a device they have too, ended or not (isOwn, ownBy).
test("staff never refund, cancel or cancel the event of a booking on another account of theirs, one signed in on their device; another device's account is theirs to act on", async () => {
  const a = await join(), boss = await join(), alt = await join();
  await give(boss, "money");
  await give(boss, "hosts");
  const { o } = await bought(a, alt); // alt's ticket
  const pay = await paymentOf(o.orderId);
  const refused = async (path: string, body: object) => {
    const r = await as(boss)("POST", path, body);
    assert.deepEqual([r.status, r.body.error], [403, "ownBooking"], path);
  };
  // alt signed in once on boss's phone, and has signed out there since.
  const [phoneOf] = await t.db.select({ h: sessions.deviceHash }).from(sessions).where(eq(sessions.userId, boss.me.id));
  const [shared] = await t.db
    .insert(sessions)
    .values({ userId: alt.me.id, deviceHash: phoneOf!.h, client: "app", name: "iPhone", refreshHash: "gone", expiresAt: new Date(t.now() + DAY), endedAt: new Date(t.now()) })
    .returning({ id: sessions.id });
  await refused(`/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Mine" });
  await refused(`/galaxy/bookings/${pay.bookingId}/cancel`, { reason: "Mine" });
  await refused(`/galaxy/events/${pay.eventId}/cancel`, { reason: "Mine" });
  assert.deepEqual(await t.db.select().from(refunds).where(eq(refunds.paymentId, pay.id)), []);
  assert.equal((await paymentOf(o.orderId)).status, "paid");
  // Only ever on their own phones: another person's account to boss, who acts on it.
  await t.db.delete(sessions).where(eq(sessions.id, shared!.id));
  const r = await as(boss)("POST", `/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // The platform owner is never locked out: their own paid ticket doesn't stop their event cancel (ownBy).
  const own = await bought(a, boss);
  await t.db.update(users).set({ platformOwner: false }).where(eq(users.platformOwner, true));
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, boss.me.id));
  try {
    assert.equal((await as(boss)("POST", `/galaxy/events/${own.e.id}/cancel`, { reason: "Test event" })).status, 200);
  } finally {
    await t.db.update(users).set({ platformOwner: false }).where(eq(users.id, boss.me.id));
  }
});

// API34: and one signed in from another Orbit app on the same phone (phone_hash, from the vendor id the apps send).
test("staff never refund a booking on an account signed in from another Orbit app on their phone; another phone's, or one with no phone id, is theirs to act on", async () => {
  const ios = "6F9619FF-8B86-D011-B42D-00C04FC964FF", android = "9f2c4e61a0b3d785";
  const a = await join(), boss = await join(), plain = await join();
  const alt = await join(phone(), { [PHONE_HEADER]: ios }), other = await join(phone(), { [PHONE_HEADER]: android }); // the Orbit app
  await give(boss, "money");
  const refund = async (u: P) => {
    const pay = await paymentOf((await bought(a, u)).o.orderId);
    const r = await as(boss)("POST", `/galaxy/money/payments/${pay.id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
    return [r.status, r.body.error];
  };
  const phones = async (...us: P[]) => (await t.db.select({ h: sessions.phoneHash }).from(sessions).where(inArray(sessions.userId, us.map((u) => u.me.id)))).map((r) => r.h);
  // No phone id on either side: as before, not a match. Nor is alt yet: a device of their own each.
  assert.deepEqual(await refund(plain), [201, undefined]);
  assert.deepEqual(await refund(alt), [201, undefined]);
  // boss's HQ refreshes on the phone alt signed up on: still a device each, now one phone.
  const r = await t.call("POST", "/auth/refresh", { refresh: boss.refresh }, undefined, { [PHONE_HEADER]: ios });
  assert.equal(r.status, 200);
  boss.access = r.body.access;
  const [shared, again] = await phones(boss, alt);
  assert.ok(shared && shared === again && shared !== ios); // one hash on both, never the id
  const [android1] = await phones(other);
  assert.ok(android1 && android1 !== shared); // an Android id is kept too
  assert.deepEqual(await refund(alt), [403, "ownBooking"]);
  // Another phone's account, and one with no phone id, are still theirs to act on.
  assert.deepEqual(await refund(other), [201, undefined]);
  assert.deepEqual(await refund(plain), [201, undefined]);
  // An id that isn't one (all zeros) is ignored, and the phone kept; so is a sign-in again on the device with no id.
  const z = await t.call("POST", "/auth/refresh", { refresh: r.body.refresh }, undefined, { [PHONE_HEADER]: "00000000-0000-0000-0000-000000000000" });
  assert.equal(z.status, 200);
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: alt.p })).status, 200);
  const back = await t.call("POST", "/auth/code/verify", { to: alt.p, code: t.lastCode(`+91${alt.p}`), device: { ...device, id: alt.device } });
  assert.deepEqual([back.body.step, back.body.device], ["signedIn", alt.device]);
  assert.deepEqual(await phones(boss, alt), [shared, shared]);
});

test("marking paid: refused once refunds leave less than the ask; staff never act on a host they're on; the account view is audited", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const e = await publish(a);
  const o = (await pay(b, e)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  await account(e.hostId);
  const all = (await earnedOn(boss, e.id)).availablePaise;
  const po = await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: all, reason: "Payout" });
  assert.equal(po.status, 201);
  const id = (await paymentOf(o.orderId)).id;
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 20000, reason: "Seat was broken" })).status, 201);
  assert.ok((await earnedOn(boss, e.id)).availablePaise < 0);
  // The host sees nothing to ask for, not a debt.
  assert.equal((await as(a)("GET", `/hosts/${e.hostId}/money`)).body.events.find((x: { eventId: string }) => x.eventId === e.id).availablePaise, 0);
  const short = await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/paid`, { utr: "UTR000000000001" });
  assert.deepEqual([short.status, short.body.error], [409, "short"]);
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${po.body.id}/cancel`, { reason: "Refund since" })).status, 200);
  const left = (await earnedOn(boss, e.id)).availablePaise;
  const po2 = await as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: left, reason: "Payout" });
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${po2.body.id}/paid`, { utr: "UTR000000000001" })).status, 200);

  // Staff on a host: no verify, no payout, no paid, whoever made it.
  const mine = await publish(boss);
  await account(mine.hostId, "checking");
  const seen = (await t.db.select().from(payoutAccounts).where(eq(payoutAccounts.hostId, mine.hostId)))[0]!.updatedAt.toISOString();
  assert.equal((await as(boss)("POST", `/galaxy/money/payout-accounts/${mine.hostId}/verify`, { reason: "Mine", seen })).body.error, "ownHost");
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { eventId: mine.id, amountPaise: 1, reason: "Mine" })).body.error, "ownHost");
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { hostId: mine.hostId, amountPaise: 1, reason: "Mine" })).body.error, "ownHost");
  const [theirs] = await t.db
    .insert(payouts)
    .values({ hostId: mine.hostId, eventId: mine.id, amountPaise: 1, askedBy: a.me.id, fromHost: false, by: a.me.id, at: new Date(t.now()), createdAt: new Date(t.now()) })
    .returning();
  const own = await as(boss)("POST", `/galaxy/money/payouts/${theirs!.id}/paid`, { utr: "UTR000000000002" });
  assert.deepEqual([own.status, own.body.error], [403, "ownHost"]);

  // Every look at the full accounts leaves a row naming whose, never the numbers.
  const views = async () => (await t.db.select().from(auditLog).where(eq(auditLog.action, "money.accounts.view"))).filter((r) => r.actorId === boss.me.id);
  const before = (await views()).length;
  const list = (await as(boss)("GET", "/galaxy/money/payout-accounts")).body as { hostId: string; updatedAt: string }[];
  const rows = await views();
  assert.equal(rows.length, before + 1);
  assert.ok((rows.at(-1)!.data as { hosts: string[] }).hosts.includes(e.hostId));
  assert.ok(!JSON.stringify(rows).includes("123456789012"));

  // Replaced since staff looked: the old details can't be verified.
  const old = list.find((x) => x.hostId === e.hostId)!.updatedAt;
  t.tick(1000);
  assert.equal((await as(a)("PUT", `/hosts/${e.hostId}/payout-account`, { upi: "ab@okhdfc" })).body.last4, "b"); // a short name shows its last letter
  const stale = await as(boss)("POST", `/galaxy/money/payout-accounts/${e.hostId}/verify`, { reason: "Checked", seen: old });
  assert.deepEqual([stale.status, stale.body.error], [409, "changed"]);

  // UPI masking, then 5 changes a day.
  assert.equal((await as(a)("PUT", `/hosts/${e.hostId}/payout-account`, { upi: "abcd@ybl" })).body.last4, "d");
  assert.equal((await as(a)("PUT", `/hosts/${e.hostId}/payout-account`, { upi: "riyak@ybl" })).body.last4, "iyak");
  assert.equal((await as(a)("PUT", `/hosts/${e.hostId}/payout-account`, { upi: "riya.k@ybl" })).status, 200);
  assert.equal((await as(a)("PUT", `/hosts/${e.hostId}/payout-account`, { upi: "riya.kk@ybl" })).status, 200);
  const sixth = await as(a)("PUT", `/hosts/${e.hostId}/payout-account`, { upi: "riya.kkk@ybl" });
  assert.deepEqual([sixth.status, sixth.body.error], [429, "tooMany"]);
});

test("venue asks: two at once take one; a cancel frees the amount and the week; staff payouts don't start it; paid and cancelled", async () => {
  const boss = await join();
  await give(boss, "money");
  const { a, b, h, claimId, start } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  await account(h);
  t.tick(start + HOUR + 3 * DAY + MIN - t.now());
  const all = (await as(a)("GET", `/hosts/${h}/money`)).body.venue.availablePaise as number;

  const [x, y] = await Promise.all([1, 2].map(() => as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 100 })));
  assert.deepEqual([x!.status, y!.status].sort(), [201, 409]);
  const [won, lost] = x!.status === 201 ? [x!, y!] : [y!, x!];
  assert.equal(lost.body.error, "weekly");

  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${won.body.id}/cancel`, { reason: "Ask for all of it" })).status, 200);
  const freed = (await as(a)("GET", `/hosts/${h}/money`)).body.venue;
  assert.deepEqual([freed.availablePaise, freed.nextAskAt], [all, null]);

  const staff = await as(boss)("POST", "/galaxy/money/payouts", { hostId: h, amountPaise: 100, reason: "Slots" });
  assert.equal(staff.status, 201);
  assert.equal((await as(a)("GET", `/hosts/${h}/money`)).body.venue.nextAskAt, null);
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${staff.body.id}/paid`, { utr: "UTR000000000101" })).status, 200);
  const rest = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: all - 100 });
  assert.equal(rest.status, 201, JSON.stringify(rest.body));
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${rest.body.id}/paid`, { utr: "UTR000000000102" })).status, 200);
  const done = (await as(a)("GET", `/hosts/${h}/money`)).body.venue;
  assert.deepEqual([done.paidOutPaise, done.requestedPaise, done.availablePaise], [all, 0, 0]);
  assert.ok(done.nextAskAt);
});

test("API28 a Venue's slot-money ask with a key: a repeat answers the first, not weekly; keyUsed on another amount", async () => {
  const { a, b, h, claimId, start } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  await account(h);
  t.tick(start + HOUR + 3 * DAY + MIN - t.now());
  const key = randomUUID();
  const ask = (body: object) => as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 100, ...body });
  const first = await ask({ key });
  assert.equal(first.status, 201, JSON.stringify(first.body));
  const again = await ask({ key });
  assert.deepEqual([again.status, again.body], [200, { ...first.body, repeat: true }]);
  assert.equal((await ask({})).body.error, "weekly"); // no key: the week's rule, as before
  const other = await ask({ key, amountPaise: 101 });
  assert.deepEqual([other.status, other.body.error], [409, "keyUsed"]);
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.hostId, h))).length, 1);
});

test("venueEarningsOf: a partly refunded slot and one with the fee in the price", async () => {
  const boss = await join();
  await give(boss, "money");
  const { a, b, h, stationId, claimId, start } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const first = await paymentOf(o.orderId);
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${first.id}/refund`, { amountPaise: 10000, reason: "Lag" })).status, 201);
  assert.equal((await as(boss)("PUT", `/galaxy/money/fees/${h}`, { plan: "3+2", feeIncluded: true, reason: "Host asked" })).status, 200);
  const hold = await as(b)("POST", `/venues/${h}/holds`, { stationId, start: new Date(start + HOUR).toISOString(), hours: 1, count: 1 });
  assert.equal(hold.status, 201, JSON.stringify(hold.body));
  const o2 = (await payHold(b, h, hold.body.id)).body;
  await verify(b, o2.orderId, capture(o2.orderId, o2.amountPaise).id);
  const second = await paymentOf(o2.orderId);
  assert.ok(!first.feeIncluded && second.feeIncluded);

  t.tick(start + 2 * HOUR + 3 * DAY + MIN - t.now());
  const v = await venueEarningsOf(t.db, h, t.now());
  assert.equal(v.bookings, 2);
  assert.equal(v.refundedPaise, 10000);
  assert.ok(v.includedPaise > 0);
  assert.equal(v.earningsPaise, v.salesPaise - v.commissionPaise - v.includedPaise - v.refundedPaise);
  assert.equal(v.salesPaise, 100000); // two ₹500 hours, whatever the fee
  assert.deepEqual([v.availablePaise, v.waitingPaise], [v.earningsPaise, 0]);
});

test("once someone has paid, or is paying, an event's end only moves later", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const end = (await t.db.select().from(events).where(eq(events.id, e.id)))[0]!.endsAt!.getTime();
  const move = (ms: number) => as(a)("PATCH", `/events/${e.id}`, { endsAt: new Date(ms).toISOString() });
  assert.equal((await move(end - 30 * MIN)).status, 200); // nobody has paid
  const o = (await pay(b, e)).body;
  const open = await move(end - HOUR);
  assert.deepEqual([open.status, open.body.error], [409, "endLocked"]);
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  assert.equal((await move(end - HOUR)).body.error, "endLocked");
  assert.equal((await move(end + HOUR)).status, 200);
});

// A held slot, paid and settled: the player, the payment row.
const paidSlot = async (venue: Parameters<typeof heldSlot>[0] = {}) => {
  const x = await heldSlot(venue);
  const o = (await payHold(x.b, x.h, x.claimId)).body;
  assert.equal((await verify(x.b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");
  return { ...x, o, p: await paymentOf(o.orderId) };
};

test("slot pay: settled, the player gets slotConfirmed with the code; the payment counts as booked; names on the player's lists", async () => {
  const notices = t.notices.length;
  const { b, h, claimId, p } = await paidSlot();
  assert.equal(p.slotBooked, true);
  const mine = t.notices.slice(notices).filter((n) => n.kind === "slotConfirmed");
  assert.equal(mine.length, 1);
  assert.ok("userId" in mine[0]!.to && mine[0]!.to.userId === b.me.id);
  assert.equal((mine[0]!.data as { code?: string }).code, (await claimOf(claimId)).code);
  const [host] = await t.db.select().from(hosts).where(eq(hosts.id, h));
  const pays = (await as(b)("GET", "/me/payments")).body as { eventTitle: string | null; hostName: string }[];
  assert.deepEqual(pays.map((x) => [x.eventTitle, x.hostName]), [[null, host!.name]]);
});

test("slot pay: staff taking it all back frees the slot; a part refund keeps it", async () => {
  const boss = await join();
  await give(boss, "money");
  const { claimId, p } = await paidSlot();
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: 100, reason: "Part" })).status, 201);
  assert.equal((await claimOf(claimId)).status, "paid");
  const all = await as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: p.amountPaise - 100, reason: "Rest" });
  assert.equal(all.status, 201, JSON.stringify(all.body));
  assert.equal((await claimOf(claimId)).status, "refunded");
  assert.equal((await paymentOf(p.razorpayOrderId)).status, "refundPending");
});

test("slot pay: the venue's earnings and a venue payout; a player's cancel undoes the sale, Orbit's fee stays", async () => {
  const boss = await join();
  await give(boss, "money");
  const one = await paidSlot();
  const [e] = await earningsOf(t.db, { venue: one.h }, new Date(t.now()));
  assert.equal(e!.eventId, null);
  assert.equal(e!.salesPaise, 50000);
  assert.ok(e!.earningsPaise > 0 && e!.earningsPaise <= 50000);
  // Not played yet: the player can still cancel, so none of it is available.
  assert.equal(e!.availablePaise, 0);
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { hostId: one.h, amountPaise: 1, reason: "Early" })).status, 400);
  // Played, but slot money waits 3 days after the slot ends.
  t.tick(41 * MIN);
  assert.equal((await earningsOf(t.db, { venue: one.h }, new Date(t.now())))[0]!.availablePaise, 0);
  t.tick(one.start + HOUR + 3 * DAY - t.now());
  assert.equal((await earningsOf(t.db, { venue: one.h }, new Date(t.now())))[0]!.availablePaise, e!.earningsPaise);
  const g = (await as(boss)("GET", "/galaxy/money/payouts")).body;
  assert.ok(!g.earnings.some((x: { eventId: string | null }) => !x.eventId)); // venues show once, under venues
  assert.equal(g.venues.find((x: { hostId: string }) => x.hostId === one.h).availablePaise, e!.earningsPaise);
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { hostId: one.h, eventId: "00000000-0000-4000-8000-000000000000", amountPaise: 1, reason: "Both" })).status, 400);
  assert.equal((await as(boss)("POST", "/galaxy/money/payouts", { hostId: one.h, amountPaise: e!.earningsPaise + 1, reason: "Payout" })).status, 400);
  const po = await as(boss)("POST", "/galaxy/money/payouts", { hostId: one.h, amountPaise: e!.earningsPaise, reason: "Payout" });
  assert.equal(po.status, 201, JSON.stringify(po.body));
  assert.equal((await earningsOf(t.db, { venue: one.h }, new Date(t.now())))[0]!.availablePaise, 0);

  // Cancel: someone else can't; the player gets the price back, the fee stays; the venue earns nothing from it.
  const two = await paidSlot({ cutoffMinutes: 0 }); // cancels till the start
  const cancel = (u: P) => as(u)("POST", `/venues/${two.h}/holds/${two.claimId}/cancel`);
  assert.equal((await cancel(two.a)).status, 404);
  const r = await cancel(two.b);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.refundPaise, two.p.amountPaise - two.p.buyerFeePaise);
  assert.equal((await claimOf(two.claimId)).status, "refunded");
  assert.equal((await paymentOf(two.o.orderId)).status, "refundPending");
  const [rf] = await t.db.select().from(refunds).where(eq(refunds.paymentId, two.p.id));
  assert.deepEqual([rf!.kind, rf!.amountPaise], ["request", r.body.refundPaise]);
  assert.equal((await earningsOf(t.db, { venue: two.h }, new Date(t.now())))[0]!.earningsPaise, 0);
  const again = await cancel(two.b); // a retry: the same answer, nothing more sent
  assert.deepEqual([again.status, again.body.refundPaise], [200, r.body.refundPaise]);
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, two.p.id))).length, 1);
  // Processed: the payment is refunded though the fee never went back.
  const sent = rzState.refunds.find((x) => x.payment_id === two.p.razorpayPaymentId)!;
  assert.equal(await hook("refund.processed", { refund: { entity: { ...sent, status: "processed" } } }), 200);
  assert.equal((await paymentOf(two.o.orderId)).status, "refunded");
  const back = (await as(two.b)("GET", "/me/refunds")).body as { hostName: string }[];
  assert.equal(back.length, 1);
  assert.ok(back[0]!.hostName);

  // After the start: too late.
  const three = await paidSlot();
  t.tick(41 * MIN);
  assert.equal((await as(three.b)("POST", `/venues/${three.h}/holds/${three.claimId}/cancel`)).body.error, "cantCancel");
});

test("slot cancel: every one on the venue's team, Admin and Desk, gets one slotCancelled in Play Partner; a retry sends nothing", async () => {
  const x = await paidSlot({ cutoffMinutes: 0 });
  const desk = await join();
  const at = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId: x.h, role: "crew", contact: `+91${desk.p}`, userId: desk.me.id, addedBy: x.a.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  const cancelled = (u: P) => t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, u.me.id), eq(inboxItems.kind, "slotCancelled")));
  assert.equal((await as(x.b)("POST", `/venues/${x.h}/holds/${x.claimId}/cancel`)).status, 200);
  const [host] = await t.db.select().from(hosts).where(eq(hosts.id, x.h));
  for (const u of [x.a, desk]) {
    const items = await cancelled(u);
    assert.equal(items.length, 1);
    assert.deepEqual([items[0]!.app, items[0]!.fromName], ["station", host!.name]);
    assert.match(items[0]!.text, /^1 × Gaming PC, /);
  }
  assert.equal((await cancelled(x.b)).length, 0);
  const notices = t.notices.length;
  assert.equal((await as(x.b)("POST", `/venues/${x.h}/holds/${x.claimId}/cancel`)).status, 200);
  assert.ok(!t.notices.slice(notices).some((n) => n.kind === "slotCancelled"));
  for (const u of [x.a, desk]) assert.equal((await cancelled(u)).length, 1);
});

test("slot cancel: the venue's cut-off: before it the price back; at it and after, refused and nothing moves; a retry keeps its answer", async () => {
  const refundsOf = (paymentId: string) => t.db.select().from(refunds).where(eq(refunds.paymentId, paymentId));
  const cancel = (x: Awaited<ReturnType<typeof paidSlot>>) => as(x.b)("POST", `/venues/${x.h}/holds/${x.claimId}/cancel`);
  const CLOSED = "Cancelling closed at 7:00 PM. Ask the venue: they refund by hand.";
  // A 9 PM slot, cut-off 2 hours (the default): 1 ms before 7 PM the price comes back, the fee stays.
  const one = await paidSlot({ ahead: 160 * MIN });
  t.tick(one.start - 2 * HOUR - 1 - t.now());
  const r = await cancel(one);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.refundPaise, one.p.amountPaise - one.p.buyerFeePaise);
  assert.deepEqual((await refundsOf(one.p.id)).map((x) => [x.kind, x.amountPaise]), [["request", r.body.refundPaise]]);
  // Retried after the cut-off (the first answer lost): the same answer, nothing more.
  t.tick(HOUR);
  const again = await cancel(one);
  assert.deepEqual([again.status, again.body.refundPaise], [200, r.body.refundPaise]);
  assert.equal((await refundsOf(one.p.id)).length, 1);

  // At 7 PM exactly, and after it: refused in its own words; still booked and paid, nothing refunded.
  const two = await paidSlot({ ahead: 160 * MIN });
  const told = async () => (await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, two.a.me.id), eq(inboxItems.kind, "slotCancelled")))).length;
  const toldBefore = await told();
  for (const at of [two.start - 2 * HOUR, two.start - 1]) {
    t.tick(at - t.now());
    const no = await cancel(two);
    assert.deepEqual([no.status, no.body.error, no.body.message], [409, "pastCutoff", CLOSED]);
    assert.equal((await claimOf(two.claimId)).status, "paid");
    assert.equal((await paymentOf(two.o.orderId)).status, "paid");
    assert.equal((await refundsOf(two.p.id)).length, 0);
    assert.equal(await told(), toldBefore); // the venue's team isn't told of a cancel that didn't happen
  }
  // From the start, as before: can't be cancelled.
  t.tick(1);
  assert.equal((await cancel(two)).body.error, "cantCancel");

  // Tomorrow's 9 PM with a day's cut-off: refused at 11 PM today it's 9 PM; at 2 AM, the next India day, yesterday's.
  const day = await paidSlot({ ahead: DAY + 160 * MIN, cutoffMinutes: 24 * 60 });
  t.tick(day.start - 22 * HOUR - t.now());
  assert.equal((await cancel(day)).body.message, "Cancelling closed at 9:00 PM. Ask the venue: they refund by hand.");
  t.tick(3 * HOUR);
  assert.equal((await cancel(day)).body.message, "Cancelling closed yesterday at 9:00 PM. Ask the venue: they refund by hand.");

  // No cut-off (0): cancels 1 ms before the start; at the start, can't.
  const zero = await paidSlot({ cutoffMinutes: 0 });
  t.tick(zero.start - 1 - t.now());
  assert.equal((await cancel(zero)).status, 200);
  const late = await paidSlot({ cutoffMinutes: 0 });
  t.tick(late.start - t.now());
  const at = await cancel(late);
  assert.deepEqual([at.status, at.body.error], [409, "cantCancel"]);
  assert.equal((await claimOf(late.claimId)).status, "paid");

  // A ₹0 booking has nothing to refund: past the cut-off it still lets go, till the start.
  const free = await heldSlot({ pricePaise: 0 });
  assert.equal((await as(free.b)("POST", `/venues/${free.h}/holds/${free.claimId}/confirm`)).status, 200);
  t.tick(free.start - 1 - t.now()); // the cut-off was 5 PM
  const gone = await as(free.b)("POST", `/venues/${free.h}/holds/${free.claimId}/cancel`);
  assert.deepEqual([gone.status, gone.body.refundPaise], [200, 0]);
  assert.equal((await claimOf(free.claimId)).status, "released");
});

// ---------- A player's own hold or booking (API36): GET /venues/:hostId/holds/:claimId ----------

type Slot = Awaited<ReturnType<typeof heldSlot>>;
// The read, with its proof that it only reads: the claim and its payments as they were, Razorpay never asked.
// Once booked, the app's ticket (GET /me/slots/:id) says the same of it, whatever became of it.
const readSlot = async (x: Slot, claimId = x.claimId) => {
  const rows = async () => [await claimOf(claimId), await t.db.select().from(payments).where(eq(payments.claimId, claimId)).orderBy(payments.id)];
  const was = await rows(), calls = rzState.calls.length;
  const r = await as(x.b)("GET", `/venues/${x.h}/holds/${claimId}`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(await rows(), was);
  assert.equal(rzState.calls.length, calls);
  const mine = MySlot.parse(r.body);
  const ticket = await as(x.b)("GET", `/me/slots/${claimId}`);
  assert.equal(ticket.status, (await claimOf(claimId)).qr ? 200 : 404);
  if (ticket.status === 200) {
    const k = ticket.body as SlotTicket;
    const open = k.cancel && Date.parse(k.cancel.until) > t.now() ? k.cancel : null; // the ticket still says a cut-off that has passed
    assert.deepEqual(
      [mine.status, mine.noShow, mine.qr, mine.code, mine.cancelUntil, mine.paid?.backPaise ?? 0, mine.paid?.askedBackPaise ?? 0, mine.paid?.amountPaise, mine.paid?.feePaise],
      [k.status, k.noShow, k.qr, k.code, open?.until ?? null, open?.backPaise ?? 0, k.refundPaise, k.paid?.amountPaise, k.paid?.feePaise],
    );
  }
  return mine;
};
const cancelSlot = (x: Slot) => as(x.b)("POST", `/venues/${x.h}/holds/${x.claimId}/cancel`);
const at = (ms: number) => new Date(ms).toISOString();

test("own slot: a live hold, its order, inside the cut-off, lapsed, let go, replaced", async () => {
  const x = await heldSlot({ ahead: 160 * MIN });
  const r = await readSlot(x);
  assert.deepEqual(r, {
    id: x.claimId, stationId: x.stationId, start: at(x.start), end: at(x.start + HOUR), count: 1, status: "held", qr: null, code: null,
    holdEndsAt: (await claimOf(x.claimId)).holdEndsAt!.toISOString(), now: at(t.now()), letGo: false, noShow: false,
    station: { name: "Gaming PC", unit: "PC", whole: false }, totalPaise: 50000, order: null, paid: null, cancelUntil: at(x.start - 2 * HOUR),
  });
  const o = (await payHold(x.b, x.h, x.claimId)).body;
  const ordered = await readSlot(x);
  assert.deepEqual([ordered.order, ordered.paid, ordered.cancelUntil], [{ orderId: o.orderId, amountPaise: o.amountPaise }, null, r.cancelUntil]);
  t.tick(Date.parse(r.holdEndsAt!) - t.now()); // lapsed, at its end exactly
  const lapsed = await readSlot(x);
  assert.deepEqual([lapsed.status, lapsed.now, lapsed.letGo, lapsed.cancelUntil], ["held", r.holdEndsAt, false, null]);

  // 7 PM with a 2-hour cut-off, held at 6:20 PM: once booked it couldn't be cancelled.
  const near = await heldSlot();
  assert.equal((await readSlot(near)).cancelUntil, null);
  assert.equal((await as(near.b)("DELETE", `/venues/${near.h}/holds/${near.claimId}`)).status, 204);

  const gone = await heldSlot({ ahead: 160 * MIN });
  assert.equal((await as(gone.b)("DELETE", `/venues/${gone.h}/holds/${gone.claimId}`)).status, 204);
  const g = await readSlot(gone);
  assert.deepEqual([g.status, g.letGo, g.noShow, g.cancelUntil], ["held", true, false, null]);

  // A second hold at the venue lapses the first: nobody let it go.
  const two = await heldSlot({ ahead: 160 * MIN });
  const next = await as(two.b)("POST", `/venues/${two.h}/holds`, { stationId: two.stationId, start: at(two.start + HOUR), hours: 1, count: 1 });
  assert.equal(next.status, 201, JSON.stringify(next.body));
  const old = await readSlot(two);
  assert.deepEqual([old.status, old.holdEndsAt, old.letGo, old.cancelUntil], ["held", at(t.now()), false, null]);
  assert.equal((await readSlot(two, next.body.id)).cancelUntil, at(two.start - HOUR));
});

test("own slot: paid, the read and the cancel agree up to the cut-off and at it, on any cut-off; after the cancel", async () => {
  for (const [ahead, cutoffMinutes] of [[160 * MIN, undefined], [40 * MIN, 0], [DAY + 160 * MIN, 24 * 60]] as const) {
    const cut = (x: Slot) => x.start - (cutoffMinutes ?? 120) * MIN;
    const x = await paidSlot({ ahead, cutoffMinutes });
    t.tick(cut(x) - 1 - t.now());
    const c = await claimOf(x.claimId);
    const r = await readSlot(x);
    assert.deepEqual([r.status, r.holdEndsAt, r.qr, r.code, r.cancelUntil], ["paid", null, c.qr, c.code, at(cut(x))]);
    assert.ok(r.qr && r.code);
    assert.deepEqual(r.order, { orderId: x.o.orderId, amountPaise: x.p.amountPaise });
    assert.deepEqual(r.paid, { amountPaise: x.p.amountPaise, feePaise: x.p.buyerFeePaise, backPaise: 50000, askedBackPaise: 0 });
    const did = await cancelSlot(x);
    assert.deepEqual([did.status, did.body.refundPaise], [200, r.paid!.backPaise]);
    const after = await readSlot(x);
    assert.deepEqual([after.status, after.qr, after.code, after.letGo, after.cancelUntil], ["refunded", null, null, false, null]);
    assert.deepEqual(after.paid, { ...r.paid, backPaise: 0, askedBackPaise: did.body.refundPaise });
    assert.equal((await cancelSlot(x)).body.refundPaise, after.paid!.askedBackPaise);

    const y = await paidSlot({ ahead, cutoffMinutes });
    t.tick(cut(y) - t.now());
    const late = await readSlot(y);
    assert.deepEqual([late.status, late.cancelUntil, late.paid!.backPaise], ["paid", null, 0]);
    // With no cut-off this instant is the start, which the cancel route refuses first, in its own words.
    assert.equal((await cancelSlot(y)).body.error, cutoffMinutes === 0 ? "cantCancel" : "pastCutoff");
  }
});

test("own slot: a staff refund before the cancel, money landing too late, and checked in", async () => {
  const boss = await join();
  await give(boss, "money");
  // Less than the fee back already: the whole price still comes back. More: what's left.
  for (const amountPaise of [100, 20000]) {
    const x = await paidSlot({ cutoffMinutes: 0 });
    assert.equal((await as(boss)("POST", `/galaxy/money/payments/${x.p.id}/refund`, { amountPaise, reason: "Part" })).status, 201);
    const r = await readSlot(x);
    assert.deepEqual([r.paid!.askedBackPaise, r.paid!.backPaise], [amountPaise, Math.min(50000, x.p.amountPaise - amountPaise)]);
    assert.equal((await cancelSlot(x)).body.refundPaise, r.paid!.backPaise);
    assert.equal((await readSlot(x)).paid!.askedBackPaise, amountPaise + r.paid!.backPaise);
  }

  // The hold ran out, someone else booked the one PC, then the money landed: all of it goes back.
  const l = await heldSlot({ ahead: 160 * MIN });
  const o = (await payHold(l.b, l.h, l.claimId)).body;
  t.tick(11 * MIN);
  await t.db.insert(stationClaims).values({ stationId: l.stationId, kind: "booking", status: "paid", count: 1, startsAt: new Date(l.start), endsAt: new Date(l.start + HOUR), userId: l.a.me.id });
  assert.equal((await verify(l.b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "refundPending");
  const late = await readSlot(l);
  assert.deepEqual([late.status, late.cancelUntil], ["held", null]);
  assert.deepEqual(late.paid, { amountPaise: o.amountPaise, feePaise: o.breakdown.feePaise, backPaise: 0, askedBackPaise: o.amountPaise });

  const inn = await paidSlot({ cutoffMinutes: 0 });
  await t.db.update(stationClaims).set({ status: "checked_in", admitted: 1 }).where(eq(stationClaims.id, inn.claimId));
  const here = await readSlot(inn);
  assert.deepEqual([here.status, here.cancelUntil, here.paid!.backPaise], ["checked_in", null, 0]);
  assert.ok(here.qr);
  assert.equal((await cancelSlot(inn)).body.error, "cantCancel");
});

test("own slot: a free one cancels till its start, whatever the cut-off, and nothing is charged; a no-show is told apart", async () => {
  const x = await heldSlot({ pricePaise: 0 }); // 7 PM, so the 2-hour cut-off has passed already
  const held = await readSlot(x);
  assert.deepEqual([held.totalPaise, held.order, held.paid, held.cancelUntil], [0, null, null, at(x.start)]);
  assert.equal((await as(x.b)("POST", `/venues/${x.h}/holds/${x.claimId}/confirm`)).status, 200);
  t.tick(x.start - 1 - t.now());
  const r = await readSlot(x);
  assert.deepEqual([r.status, r.paid, r.cancelUntil], ["paid", null, at(x.start)]);
  assert.ok(r.qr);
  assert.deepEqual((await cancelSlot(x)).body, { refundPaise: 0 });
  const gone = await readSlot(x);
  assert.deepEqual([gone.status, gone.letGo, gone.noShow, gone.qr, gone.paid, gone.cancelUntil], ["released", false, false, null, null, null]);

  // The venue lets a paid one go as nobody came: released too, but a no-show, and nothing comes back.
  const y = await paidSlot();
  t.tick(y.start + 15 * MIN - t.now());
  const let_go = await as(y.a)("POST", `/venues/${y.h}/claims/${y.claimId}/release`);
  assert.equal(let_go.status, 200, JSON.stringify(let_go.body));
  const none = await readSlot(y);
  assert.deepEqual([none.status, none.letGo, none.noShow, none.qr, none.cancelUntil], ["released", false, true, null, null]);
  assert.deepEqual([none.paid!.backPaise, none.paid!.askedBackPaise], [0, 0]);
});

test("own slot: only its player's, at its own venue, a booking; signed in; it answers with payments off", async () => {
  const x = await paidSlot(), other = await heldSlot();
  const status = async (u: P, h: string, id: string) => (await as(u)("GET", `/venues/${h}/holds/${id}`)).status;
  assert.equal(await status(x.b, x.h, x.claimId), 200);
  assert.equal(await status(x.a, x.h, x.claimId), 404); // the venue's own admin
  assert.equal(await status(x.b, other.h, x.claimId), 404); // another real venue
  assert.equal(await status(x.b, x.h, randomUUID()), 404);
  assert.equal(await status(x.b, x.h, "nope"), 404);
  assert.equal(await status(x.b, "nope", x.claimId), 404);
  assert.equal((await t.call("GET", `/venues/${x.h}/holds/${x.claimId}`)).status, 401);
  const app = paymentsRoutes({ db: t.db, secret: t.secret, notify: t.notify, now: t.now } as never);
  const off = await app.request(`/venues/${x.h}/holds/${x.claimId}`, { headers: { authorization: `Bearer ${x.b.access}` } });
  assert.equal(off.status, 200);
  assert.equal(MySlot.parse(await off.json()).status, "paid");
  for (const kind of ["walkin", "block"] as const) {
    await t.db.update(stationClaims).set({ kind }).where(eq(stationClaims.id, x.claimId));
    assert.equal(await status(x.b, x.h, x.claimId), 404, kind);
  }
});

test("own slot: the price changed mid-hold and both orders paid: the one that booked it is the money, whatever came after", async () => {
  const x = await heldSlot({ ahead: 160 * MIN });
  const first = (await payHold(x.b, x.h, x.claimId)).body;
  await t.db.update(stations).set({ pricePaise: 60000 }).where(eq(stations.id, x.stationId));
  t.tick(1000);
  const second = (await payHold(x.b, x.h, x.claimId)).body;
  assert.notEqual(second.orderId, first.orderId);
  const held = await readSlot(x);
  assert.deepEqual([held.totalPaise, held.order!.orderId, held.paid], [60000, second.orderId, null]);
  assert.equal((await verify(x.b, first.orderId, capture(first.orderId, first.amountPaise).id)).body.status, "paid");
  assert.equal((await verify(x.b, second.orderId, capture(second.orderId, second.amountPaise).id)).body.status, "refundPending");
  const r = await readSlot(x);
  assert.deepEqual([r.status, r.order!.orderId, r.cancelUntil], ["paid", second.orderId, at(x.start - 2 * HOUR)]);
  assert.deepEqual(r.paid, { amountPaise: first.amountPaise, feePaise: first.breakdown.feePaise, backPaise: 50000, askedBackPaise: 0 });
  assert.equal((await cancelSlot(x)).body.refundPaise, 50000);
});

test("venueEarningsOf: slot money waits 3 days after the slot ends; a player's cancel undoes the whole sale", async () => {
  const one = await paidSlot();
  const earned = (await venueEarningsOf(t.db, one.h, t.now())).earningsPaise;
  t.tick(one.start + HOUR + DAY - t.now()); // played a day ago
  const day = await venueEarningsOf(t.db, one.h, t.now());
  assert.deepEqual([day.waitingPaise, day.availablePaise], [earned, 0]);
  t.tick(3 * DAY); // played 4 days ago
  const four = await venueEarningsOf(t.db, one.h, t.now());
  assert.deepEqual([four.waitingPaise, four.availablePaise], [0, earned]);
  assert.equal(four.availablePaise, (await earningsOf(t.db, { venue: one.h }, new Date(t.now())))[0]!.availablePaise);

  const two = await paidSlot({ cutoffMinutes: 0 });
  assert.equal((await as(two.b)("POST", `/venues/${two.h}/holds/${two.claimId}/cancel`)).status, 200);
  const v = await venueEarningsOf(t.db, two.h, t.now());
  assert.deepEqual([v.bookings, v.refundedPaise, v.commissionPaise, v.includedPaise, v.earningsPaise, v.waitingPaise], [1, 50000, 0, 0, 0, 0]);
});

// B3: Play Partner's Money by day, and the counter's cash.
const indiaDate = (ms: number) => new Date(ms + IST).toISOString().slice(0, 10);
const indiaMidnight = (ms: number) => ms - ((ms + IST) % DAY);

test("venue money by day: 30 India days, today last, adding up to the earnings; a slot's sale goes on its day", async () => {
  const boss = await join();
  await give(boss, "money");
  const { a, b, h, stationId, claimId, start } = await heldSlot();
  const paid = async (id: string) => {
    const o = (await payHold(b, h, id)).body;
    assert.equal((await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");
    return paymentOf(o.orderId);
  };
  const slot = async (at: number, hours = 1) => {
    const r = await as(b)("POST", `/venues/${h}/holds`, { stationId, start: new Date(at).toISOString(), hours, count: 1 });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  const venue = async () => (await as(a)("GET", `/hosts/${h}/money`)).body.venue as { earningsPaise: number; days: { day: string; earningsPaise: number }[] };
  await paid(claimId); // on day 0: 33 days back by the end
  const old = (await venue()).earningsPaise;
  assert.ok(old > 0);

  t.tick(20 * DAY);
  const d = (k: number) => start + (20 + k) * DAY;
  await paid(await slot(d(0)));
  const part = await paid(await slot(d(1)));
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${part.id}/refund`, { amountPaise: 10000, reason: "Lag" })).status, 201);
  const gone = await slot(d(2));
  await paid(gone);
  assert.equal((await as(b)("POST", `/venues/${h}/holds/${gone}/cancel`)).status, 200);
  t.tick(HOUR); // three holds an hour
  await paid(await slot(d(3) + HOUR, 2));
  const night = d(3) + 5.5 * HOUR; // 12:30 AM in India, still the day before in UTC
  assert.notEqual(new Date(night).toISOString().slice(0, 10), indiaDate(night));
  await paid(await slot(night));
  t.tick(13 * DAY);
  // Booked for tomorrow, not played: earned, on no day yet.
  const ahead = (await venue()).earningsPaise;
  t.tick(HOUR);
  await paid(await slot(start + 34 * DAY));

  const v = await venue();
  const future = v.earningsPaise - ahead;
  assert.ok(future > 0);
  assert.equal(v.days.length, 30);
  assert.equal(v.days.at(-1)!.day, indiaDate(t.now()));
  assert.equal(v.days[0]!.day, indiaDate(t.now() - 29 * DAY));
  assert.equal(v.days.reduce((n, x) => n + x.earningsPaise, 0), v.earningsPaise - old - future);
  assert.ok(!v.days.some((x) => x.day === indiaDate(start)));
  const on = (k: number) => v.days.find((x) => x.day === indiaDate(d(k)))!.earningsPaise;
  assert.ok(on(0) > 0 && on(1) > 0 && on(1) < on(0) && on(3) > on(0));
  assert.equal(on(2), 0); // the player's cancel undid it
  assert.equal(v.days.find((x) => x.day === indiaDate(night))!.earningsPaise, on(0));
  assert.equal(v.days.filter((x) => x.earningsPaise !== 0).length, 4);
});

test("counter cash: this India week's walk-ins, never in earnings or payouts", async () => {
  const boss = await join();
  await give(boss, "money");
  const { a, b, h, claimId, start } = await heldSlot();
  const o = (await payHold(b, h, claimId)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  await account(h);
  const pcs = await as(a)("POST", `/venues/${h}/stations`, { name: "Console", unit: "PS5", count: 5, pricePaise: 20000, tile: "gaming" });
  assert.equal(pcs.status, 201);
  const walk = (hours: number, count: number, stationId = pcs.body.id, host = h) => as(a)("POST", `/venues/${host}/walk-ins`, { stationId, hours, count });
  assert.equal((await walk(1, 1)).status, 201); // last week by the time we read
  t.tick(start + 7 * DAY - 20 * MIN - t.now()); // 6:40 PM, a week on; the slot's money is ready
  const money = async () => (await as(a)("GET", `/hosts/${h}/money`)).body.venue;
  const staffSees = async () => (await as(boss)("GET", "/galaxy/money/payouts")).body.venues.find((x: { hostId: string }) => x.hostId === h);
  const before = await money();
  const galaxyBefore = await staffSees();
  assert.deepEqual([before.cash.walkIns, before.cash.totalPaise], [0, 0]);
  assert.ok(before.availablePaise > 0);

  assert.equal((await walk(1, 3)).status, 201); // 3 × ₹200
  assert.equal((await walk(0.5, 1)).status, 201); // ₹100
  const free = await as(a)("POST", `/venues/${h}/stations`, { name: "Board games", unit: "table", count: 2, pricePaise: 0, tile: "gaming" });
  assert.equal((await walk(1, 1, free.body.id)).status, 201); // ₹0 is still a walk-in
  // Another venue's walk-ins are its own.
  const h2 = (await as(a)("POST", "/hosts", { name: `Slot Club ${++hn}`, kind: "venue", city: "Hyderabad" })).body.id as string;
  assert.equal((await as(a)("PUT", `/venues/${h2}`, { address: "1 Road", area: "Madhapur", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week: Array(7).fill([11, 26]) })).status, 201);
  const other = await as(a)("POST", `/venues/${h2}/stations`, { name: "PC", unit: "PC", count: 2, pricePaise: 30000, tile: "gaming" });
  assert.equal((await walk(1, 1, other.body.id, h2)).status, 201);
  const after = await money();
  assert.deepEqual([after.cash.walkIns, after.cash.totalPaise], [3, 70000]);
  // A minus leaves the takings as they were.
  assert.equal((await as(a)("POST", `/venues/${h}/walk-ins/free`, { stationId: pcs.body.id })).status, 200);
  assert.deepEqual((await money()).cash, after.cash);
  const from = Date.parse(after.cash.from);
  assert.deepEqual([new Date(from + IST).getUTCDay(), (from + IST) % DAY], [1, 0]); // a Monday, at midnight
  assert.ok(from <= t.now() && t.now() < from + 7 * DAY);
  assert.deepEqual([after.earningsPaise, after.availablePaise, after.salesPaise, after.bookings], [before.earningsPaise, before.availablePaise, before.salesPaise, before.bookings]);
  assert.deepEqual(await staffSees(), galaxyBefore);
  const ask = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: after.availablePaise + 1 });
  assert.deepEqual([ask.status, ask.body.error], [400, "tooMuch"]);

  // The week's edge: 11:30 PM on a Sunday is last week once Monday has begun; midnight is this week's.
  const sunday = indiaMidnight(t.now()) + ((7 - new Date(t.now() + IST).getUTCDay()) % 7) * DAY + 23.5 * HOUR;
  t.tick(sunday - t.now() + (sunday <= t.now() ? 7 * DAY : 0));
  assert.equal((await walk(0.5, 1)).status, 201);
  t.tick(30 * MIN);
  assert.equal((await walk(0.5, 1)).status, 201);
  const monday = (await money()).cash;
  assert.deepEqual([Date.parse(monday.from), monday.walkIns, monday.totalPaise], [t.now(), 1, 10000]);
});

test("venue payout: refunded in full after the ask, marking it paid is refused as short", async () => {
  const boss = await join();
  await give(boss, "money");
  const one = await paidSlot();
  await account(one.h);
  t.tick(one.start + HOUR + 3 * DAY + MIN - t.now());
  const all = (await venueEarningsOf(t.db, one.h, t.now())).availablePaise;
  assert.ok(all > 0);
  const ask = await as(one.a)("POST", `/hosts/${one.h}/payouts`, { amountPaise: all });
  assert.equal(ask.status, 201, JSON.stringify(ask.body));
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${one.p.id}/refund`, { amountPaise: one.p.amountPaise, reason: "Venue closed" })).status, 201);
  const short = await as(boss)("POST", `/galaxy/money/payouts/${ask.body.id}/paid`, { utr: "UTR000000000201" });
  assert.deepEqual([short.status, short.body.error], [409, "short"]);
});

// ---------- HQ PR 17: staff queue notices for money ----------

const mail = (u: P) => t.db.update(users).set({ email: `${u.p}@example.com`, emailVerifiedAt: new Date(t.now()) }).where(eq(users.id, u.me.id));
// The one HQ review account (review is unique), holding Money.
let rev: P | undefined;
const reviewer = async () => {
  if (rev) return rev;
  rev = await join();
  await give(rev, "money");
  await t.db.update(users).set({ review: "hq" }).where(eq(users.id, rev.me.id));
  return rev;
};

test("a payout ask tells each holder of Money once (never the asker, or anyone on the host), not as a staff action", async () => {
  const a = await join(), b = await join(), boss = await join(), onIt = await join(), hostsOnly = await join(), plain = await join(), review = await reviewer();
  for (const u of [a, boss, onIt]) await give(u, "money");
  await give(hostsOnly, "hosts");
  for (const u of [a, boss, onIt, hostsOnly, plain, review]) await mail(u);
  const askable = async () => {
    const e = await publish(a);
    const o = (await pay(b, e)).body;
    await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
    await account(e.hostId);
    return e;
  };
  const broken = await askable(), e = await askable();
  const at = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId: e.hostId, role: "crew", contact: `+91${onIt.p}`, userId: onIt.me.id, addedBy: a.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  t.tick(DAY + 2 * HOUR + 3 * DAY + MIN);

  // A notice that can't be written: the ask still stands.
  const undo = await t.breakStaffInbox();
  try {
    const ask = await as(a)("POST", `/hosts/${broken.hostId}/payouts`, { eventId: broken.id, amountPaise: 100 });
    assert.equal(ask.status, 201, JSON.stringify(ask.body));
    assert.equal((await t.db.select().from(payouts).where(eq(payouts.id, ask.body.id))).length, 1);
  } finally {
    await undo();
  }
  assert.equal((await t.got(boss.me.id, "staffPayoutAsked")).inbox, 0);

  const before = t.notices.length;
  const ask = await as(a)("POST", `/hosts/${e.hostId}/payouts`, { eventId: e.id, amountPaise: 12_500 });
  assert.equal(ask.status, 201, JSON.stringify(ask.body));
  const [h] = await t.db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, e.hostId));
  assert.deepEqual(await t.got(boss.me.id, "staffPayoutAsked"), { inbox: 1, email: 1, rows: 2, text: [`${h!.name} asked for a payout of ₹125 for Open Mic Night.`] });
  for (const u of [a, onIt, hostsOnly, plain, review]) assert.equal((await t.got(u.me.id, "staffPayoutAsked")).rows, 0);
  assert.ok(!t.notices.slice(before).some((x) => x.kind === "staffRiskyAction"));
  assert.ok((await audits("payouts.request")).includes(ask.body.id)); // the audit row stays
});

test("a failed refund tells each holder of Money once a day per event, and a send's first throw not at all", async () => {
  // From 10:00 India time, so the hours below stay inside one India day.
  t.tick(DAY - ((t.now() + 330 * MIN) % DAY) + 10 * HOUR);
  const a = await join(), b = await join(), boss = await join(), other = await join(), hostsOnly = await join(), review = await reviewer();
  for (const u of [boss, other]) await give(u, "money");
  await give(hostsOnly, "hosts");
  for (const u of [boss, other, hostsOnly, b, review]) await mail(u);
  const { o } = await bought(a, b);
  const pay = await paymentOf(o.orderId);
  const id = pay.id;
  // This event's notices for `other` (the poller may retry older tests' refunds too, each new to this holder).
  const mine = async () =>
    (await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, other.me.id), eq(inboxItems.kind, "staffRefundFailed"))))
      .filter((i) => i.dedupeKey.includes(`:refund:${pay.eventId}:`))
      .map((i) => i.text);

  // Razorpay says it failed (markRefund), twice: one notice.
  const made = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 500, reason: "Seat was broken" });
  const first = rzState.refunds.find((x) => x.receipt === made.body.id)!;
  first.status = "failed";
  assert.equal(await hook("refund.failed", { refund: { entity: first } }), 200);
  assert.equal(await hook("refund.failed", { refund: { entity: first } }), 200);
  const got = await t.got(other.me.id, "staffRefundFailed");
  assert.deepEqual([got.inbox, got.email, got.rows], [1, 1, 2]);
  assert.deepEqual(got.text, ["Refunds on Open Mic Night are failing."]);
  assert.equal((await t.got(boss.me.id, "staffRefundFailed")).inbox, 1);
  for (const u of [hostsOnly, b, review, a]) assert.equal((await t.got(u.me.id, "staffRefundFailed")).rows, 0);

  // Another refund on the same event failing the same day: still one.
  const second = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 400, reason: "Seat was broken" });
  const rz2 = rzState.refunds.find((x) => x.receipt === second.body.id)!;
  rz2.status = "failed";
  assert.equal(await hook("refund.failed", { refund: { entity: rz2 } }), 200);
  assert.deepEqual(await mine(), ["Refunds on Open Mic Night are failing."]);

  // The next India day, the send itself throws (sendRefund's catch): nothing on the first try, one notice once the
  // hourly retry fails too, and no more after that.
  t.tick(DAY);
  rzState.refundFails = true;
  try {
    const down = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 300, reason: "Seat was broken" });
    assert.equal(down.body.status, "failed");
    assert.equal((await mine()).length, 1);
    t.tick(HOUR + MIN);
    await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
    assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, down.body.id)))[0]!.attempts, 2);
    assert.equal((await mine()).length, 2);
    t.tick(HOUR + MIN);
    await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
    assert.equal((await mine()).length, 2);

    // A failed notice: the refund is still made and marked failed.
    const undo = await t.breakStaffInbox();
    try {
      const broke = await as(boss)("POST", `/galaxy/money/payments/${id}/refund`, { amountPaise: 200, reason: "Seat was broken" });
      assert.equal(broke.status, 201);
      assert.equal((await t.db.select().from(refunds).where(eq(refunds.id, broke.body.id)))[0]!.status, "failed");
    } finally {
      await undo();
    }
  } finally {
    rzState.refundFails = false;
  }
});

// ---------- B8: one ask across an event host's ready events ----------

test("spread: oldest first, each up to what it has, adding up to the amount; an event below 0 counts as 0; more than there is takes nothing", () => {
  const pots = [{ eventId: "a", availablePaise: 500 }, { eventId: "b", availablePaise: -200 }, { eventId: "c", availablePaise: 0 }, { eventId: "d", availablePaise: 301 }];
  assert.equal(askable(pots), 801);
  assert.deepEqual(spread(pots, 499), [{ eventId: "a", availablePaise: 499 }]);
  assert.deepEqual(spread(pots, 501), [{ eventId: "a", availablePaise: 500 }, { eventId: "d", availablePaise: 1 }]);
  assert.deepEqual(spread(pots, 801), [{ eventId: "a", availablePaise: 500 }, { eventId: "d", availablePaise: 301 }]);
  assert.equal(spread(pots, 802), null);
  assert.equal(spread([], 1), null);
});

// Events on one host, each ending a day after the one before, with one paid ticket each.
const hostWithEvents = async (a: P, b: P, count: number) => {
  const made: E[] = [];
  for (let i = 0; i < count; i++) {
    if (i) t.tick(DAY);
    const e = await publish(a, {}, made[0]?.hostId);
    const o = (await pay(b, e)).body;
    assert.equal((await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");
    made.push(e);
  }
  return made;
};
const moneyOf = async (a: P, h: string) => (await as(a)("GET", `/hosts/${h}/money`)).body;

test("one ask across events: nothing ready, the bank first, oldest first in one payout each, a part amount, an event already asked left out, staff told once", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  await mail(boss);
  const [first, second, third] = await hostWithEvents(a, b, 3);
  const h = first!.hostId;
  await account(h, "checking");
  const ask = (amountPaise: number) => as(a)("POST", `/hosts/${h}/payouts`, { amountPaise });

  // The bank first, as for an event's own ask; then none has ended 3 days ago.
  assert.equal((await moneyOf(a, h)).readyPaise, 0);
  assert.equal((await ask(100)).body.error, "accountNotVerified");
  await t.db.update(payoutAccounts).set({ state: "verified" }).where(eq(payoutAccounts.hostId, h));
  const early = await ask(100);
  assert.deepEqual([early.status, early.body.error], [409, "nothingReady"]);

  // The first two are ready, the third isn't; each earned 1,200 less the 2% commission.
  t.tick(3 * DAY + 2 * HOUR + MIN);
  const m = await moneyOf(a, h);
  const each = m.events.find((x: { eventId: string }) => x.eventId === first!.id).availablePaise;
  assert.equal(each, 117_600);
  assert.equal(m.readyPaise, 2 * each);

  // An event with its own ask open is left out.
  const own = await as(a)("POST", `/hosts/${h}/payouts`, { eventId: second!.id, amountPaise: 100 });
  assert.equal(own.status, 201, JSON.stringify(own.body));
  assert.equal((await moneyOf(a, h)).readyPaise, each);
  const over = await ask(each + 1);
  assert.deepEqual([over.status, over.body.error, over.body.availablePaise], [400, "tooMuch", each]);
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${own.body.id}/cancel`, { reason: "Ask for both" })).status, 200);

  // A part amount: all of the oldest, the rest from the next. One payout each, one audit row each, staff hear once.
  const sent = t.notices.length;
  const part = await ask(150_000);
  assert.equal(part.status, 201, JSON.stringify(part.body));
  assert.deepEqual(
    part.body.payouts.map((p: { eventId: string; eventTitle: string; amountPaise: number; status: string }) => [p.eventId, p.eventTitle, p.amountPaise, p.status]),
    [[first!.id, "Open Mic Night", each, "requested"], [second!.id, "Open Mic Night", 150_000 - each, "requested"]],
  );
  assert.equal(part.body.id, part.body.payouts[0].id);
  const rows = await t.db.select().from(payouts).where(inArray(payouts.id, part.body.payouts.map((p: { id: string }) => p.id)));
  assert.ok(rows.every((r) => r.hostId === h && r.fromHost && r.askedBy === a.me.id && r.status === "requested"));
  for (const p of part.body.payouts) assert.ok((await audits("payouts.request")).includes(p.id));
  const [named] = await t.db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, h));
  assert.ok((await t.got(boss.me.id, "staffPayoutAsked")).text.includes(`${named!.name} asked for a payout of ₹1,500 for 2 events.`));
  assert.equal(t.notices.slice(sent).filter((x) => x.kind === "staffPayoutAsked" && (x.to as any).userId === boss.me.id).length, 1);

  // Both now have an ask open, and the third isn't ready: nothing to ask for, though the second has money left.
  assert.equal((await moneyOf(a, h)).readyPaise, 0);
  assert.equal((await ask(1)).body.error, "nothingReady");
  assert.equal(await earnedOn(boss, second!.id).then((x) => x.availablePaise), 2 * each - 150_000);

  // The third once ready: all of it, as one payout named for its event. No weekly limit (Q2).
  t.tick(2 * DAY);
  assert.equal((await moneyOf(a, h)).readyPaise, each);
  const all = await ask(each);
  assert.deepEqual(all.body.payouts.map((p: { eventId: string; amountPaise: number }) => [p.eventId, p.amountPaise]), [[third!.id, each]]);
  const told = (await t.got(boss.me.id, "staffPayoutAsked")).text;
  assert.equal(told.length, 3); // the event's own ask, the part amount, this
  assert.ok(told.includes(`${named!.name} asked for a payout of ₹1,176 for Open Mic Night.`));
});

test("one ask across events: two at once take the money once; with Galaxy paying an event, or the host asking for one, at once, no event is asked for past what it has", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const [first, second] = await hostWithEvents(a, b, 2);
  const h = first!.hostId;
  await account(h);
  t.tick(4 * DAY + 2 * HOUR + MIN); // both ended 3 days ago
  const all = (await moneyOf(a, h)).readyPaise as number;
  assert.ok(all > 0);

  const [x, y] = await Promise.all([1, 2].map(() => as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: all })));
  assert.deepEqual([x!.status, y!.status].sort(), [201, 409]);
  const [won, lost] = x!.status === 201 ? [x!, y!] : [y!, x!];
  assert.equal(lost.body.error, "nothingReady");
  assert.equal(won.body.payouts.length, 2);
  for (const p of won.body.payouts) assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${p.id}/cancel`, { reason: "Race test" })).status, 200);

  // Staff paying the oldest event and the host asking across both, at once: one of them gets it, never both.
  const [s, o] = await Promise.all([
    as(boss)("POST", "/galaxy/money/payouts", { eventId: first!.id, amountPaise: all / 2, reason: "Paid by Orbit" }),
    as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: all }),
  ]);
  assert.deepEqual([s!.status, o!.status].sort(), [201, 400]);
  for (const e of [first!, second!]) assert.ok((await earnedOn(boss, e.id)).availablePaise >= 0);
  const open = await t.db.select().from(payouts).where(and(eq(payouts.hostId, h), eq(payouts.status, "requested")));
  assert.equal(open.reduce((n, p) => n + p.amountPaise, 0), s!.status === 201 ? all / 2 : all);
  for (const p of open) assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${p.id}/cancel`, { reason: "Race test" })).status, 200);

  // The host asking for the oldest event's money and across both, at once: the other refused (askOpen, or tooMuch).
  const [one, both] = await Promise.all([
    as(a)("POST", `/hosts/${h}/payouts`, { eventId: first!.id, amountPaise: 100 }),
    as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: all }),
  ]);
  assert.deepEqual(one!.status === 201 ? [both!.status, both!.body.error] : [one!.status, one!.body.error], one!.status === 201 ? [400, "tooMuch"] : [409, "askOpen"]);
  assert.equal([one!.status, both!.status].filter((x) => x === 201).length, 1);
  for (const e of [first!, second!]) assert.ok((await earnedOn(boss, e.id)).availablePaise >= 0);
});

test("API28 (API26) a host's ask with a key: a repeat across two events answers both payouts as they are now; nothing asked, logged or told again; keyUsed; two at once, one ask", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const [first, second] = await hostWithEvents(a, b, 2);
  const h = first!.hostId;
  await account(h);
  t.tick(4 * DAY + 2 * HOUR + MIN); // both ended 3 days ago
  const each = (await moneyOf(a, h)).events.find((x: { eventId: string }) => x.eventId === first!.id).availablePaise as number;
  const key = randomUUID();
  const ask = (body: object) => as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: each + 100, ...body });
  const told = () => t.notices.filter((x) => x.kind === "staffPayoutAsked").length;
  const before = told();

  // All of the oldest and 100 paise of the next: a lost answer pressed again would have taken the next event's.
  const asked = await ask({ key });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  assert.deepEqual(asked.body.payouts.map((p: { eventId: string; amountPaise: number }) => [p.eventId, p.amountPaise]), [[first!.id, each], [second!.id, 100]]);
  const sent = told() - before;
  assert.ok(sent > 0);
  const again = await ask({ key });
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.deepEqual(again.body, { ...asked.body, repeat: true });
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.hostId, h))).length, 2);
  for (const p of asked.body.payouts) assert.equal(await auditsOf("payouts.request", "payoutId", p.id), 1);
  assert.equal(told() - before, sent);

  // No key: a second press is refused as before (both events have an ask open).
  assert.equal((await ask({})).body.error, "nothingReady");
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.hostId, h))).length, 2);

  // As it is now: the second paid since.
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${asked.body.payouts[1].id}/paid`, { utr: "HDFCN52026122500001" })).status, 200);
  const now = await ask({ key });
  assert.equal(now.status, 200);
  assert.deepEqual(now.body.payouts.map((p: { id: string; status: string; utr: string | null }) => [p.id, p.status, p.utr]), [
    [asked.body.payouts[0].id, "requested", null],
    [asked.body.payouts[1].id, "paid", "HDFCN52026122500001"],
  ]);

  // The key on another amount, or for one event: keyUsed.
  for (const body of [{ key, amountPaise: each }, { key, eventId: first!.id }]) {
    const r = await ask(body);
    assert.deepEqual([r.status, r.body.error], [409, "keyUsed"], JSON.stringify(body));
  }
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.hostId, h))).length, 2);

  // Two at once with a new key, once the first ask is cancelled: one ask (its two payouts), both answers the same but
  // the second's repeat.
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${asked.body.payouts[0].id}/cancel`, { reason: "Ask again" })).status, 200);
  t.tick(MIN); // an ask's payouts are found by their created_at
  const k2 = randomUUID();
  const [x, y] = await Promise.all([1, 2].map(() => ask({ key: k2, amountPaise: each })));
  assert.deepEqual([x!.status, y!.status].sort(), [200, 201], JSON.stringify([x!.body, y!.body]));
  const [made, repeat] = x!.status === 201 ? [x!.body, y!.body] : [y!.body, x!.body];
  assert.deepEqual(repeat, { ...made, repeat: true });
  assert.equal(x!.body.payouts.length, 1);
  assert.equal((await t.db.select().from(payouts).where(and(eq(payouts.hostId, h), eq(payouts.status, "requested")))).length, 1);
});

test("a host's own ask reads its host again under the lock: archived since the route looked, every kind of ask is refused", async () => {
  const a = await join(), b = await join();
  const [e] = await hostWithEvents(a, b, 1);
  await account(e!.hostId);
  t.tick(3 * DAY + 2 * HOUR + MIN);
  await t.db.update(hosts).set({ status: "archived" }).where(eq(hosts.id, e!.hostId));
  for (const ask of [{ amountPaise: 100 }, { eventId: e!.id, amountPaise: 100 }]) {
    const r = await t.db.transaction((tx) => askPayout(tx, { ...ask, hostId: e!.hostId }, { id: a.me.id, fromHost: true }, t.now()));
    assert.deepEqual("no" in r ? r.no.slice(0, 2) : r, [409, "hostClosed"]);
  }
  assert.equal((await t.db.select().from(payouts).where(eq(payouts.hostId, e!.hostId))).length, 0);
});

// ---------- B50: a cancel's charge (plan NB31, API2) ----------

test("B50 cancelCharge: The Late Show's 86 tickets charge ₹1,905.70 on either plan (CancelFeeKept); fee included, Orbit's fee and commission; whole paise", () => {
  const lateShow = [[40, 29_900], [38, 49_900], [8, 89_900]] as const; // Early bird, General, Front row
  const rows = (plan: "3+2" | "5+0", included: boolean, tiers: readonly (readonly [number, number])[] = lateShow) =>
    tiers.map(([q, unit], i) => ({ id: `p${i}`, ...feeTerms(unit, q, plan, included) }));
  const orbits = (r: ReturnType<typeof rows>) => r.reduce((n, p) => n + p.buyerFeePaise + p.commissionPaise, 0);
  assert.equal(cancelCharge(rows("3+2", false), new Map()), 190_570); // ₹1,143.42 fee + ₹762.28 commission
  assert.equal(cancelCharge(rows("5+0", false), new Map()), 190_570);
  // The fee in the price: what Orbit took out of it, fee and commission, each rounded per seat as the sale was.
  for (const plan of ["3+2", "5+0"] as const) {
    const r = rows(plan, true);
    assert.equal(cancelCharge(r, new Map()), orbits(r));
  }
  // Prices that round: ₹333.33 × 3, each seat half up, then summed.
  for (const [plan, included] of [["3+2", false], ["3+2", true], ["5+0", false], ["5+0", true]] as const) {
    const r = rows(plan, included, [[3, 33_333]]);
    assert.ok(Number.isInteger(cancelCharge(r, new Map())));
    assert.equal(cancelCharge(r, new Map()), orbits(r));
  }
  // Nothing left to send back, nothing charged.
  const [p] = rows("3+2", false, [[1, 10_000]]);
  assert.equal(cancelCharge([p!], new Map([[p!.id, { n: p!.amountPaise, cancel: false }]])), 0);
});

// A host Admin's event on `plan`, `quantity` tickets of ₹299 paid for by `b`.
const sold = async (a: P, b: P, plan: "3+2" | "5+0", included: boolean, hostId?: string, quantity = 3) => {
  const e = await publish(a, { pricePaise: 29_900 }, hostId);
  await t.db.update(hosts).set({ feePlan: plan, feeIncluded: included }).where(eq(hosts.id, e.hostId));
  const o = (await pay(b, e, quantity)).body;
  assert.equal((await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id)).body.status, "paid");
  return e;
};
const cancelOf = async (id: string) => (await t.db.select({ as: events.cancelledAs, charge: events.cancelChargePaise }).from(events).where(eq(events.id, id)))[0]!;

test("B50: a host's cancel charges Orbit's 5% on both plans, fee on top or included, as Stats showed it first; Money and Galaxy show it", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  let h: string | undefined, charged = 0;
  for (const [plan, included] of [["3+2", false], ["3+2", true], ["5+0", false], ["5+0", true]] as const) {
    const e = await sold(a, b, plan, included, h);
    h = e.hostId;
    const terms = feeTerms(29_900, 3, plan, included);
    const charge = terms.buyerFeePaise + terms.commissionPaise;
    charged += charge;
    const earned = terms.pricePaise - terms.commissionPaise - (included ? terms.buyerFeePaise : 0);
    // The Cancel sheet's numbers, from the server: every ticket back in full, and what it costs the host.
    const st = (await as(a)("GET", `/events/${e.id}/stats`)).body.paid;
    assert.deepEqual(
      [st.backPaise, st.earningsPaise, st.chargePaise, st.earningsAfterPaise],
      [terms.amountPaise, earned, charge, -charge],
      `${plan} ${included ? "included" : "on top"}`,
    );
    assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
    assert.deepEqual(await cancelOf(e.id), { as: "host", charge: st.chargePaise });
    const [m] = await earningsOf(t.db, { eventIds: [e.id] }, new Date(t.now()));
    assert.deepEqual([m!.refundedPaise, m!.commissionPaise, m!.includedPaise, m!.chargePaise, m!.earningsPaise], [terms.pricePaise, 0, 0, charge, st.earningsAfterPaise]);
    // The statement adds up: sales − commission − included − refunded − the charge.
    assert.equal(m!.salesPaise - m!.commissionPaise - m!.includedPaise - m!.refundedPaise - m!.chargePaise!, m!.earningsPaise);
    // Cancelled now, so nothing more would go back.
    assert.deepEqual(((await as(a)("GET", `/events/${e.id}/stats`)).body.paid), { tickets: 0, pricesPaise: 0, buyerFeesPaise: 0, backPaise: 0, earningsPaise: -charge, chargePaise: 0, earningsAfterPaise: -charge });
  }
  const money = await moneyOf(a, h!);
  assert.ok(money.events.every((e: { chargePaise: number; cancelledAs: string; availablePaise: number }) => e.chargePaise > 0 && e.cancelledAs === "host" && e.availablePaise === 0));
  // Owed at once, with nothing ready to cover it: "You owe Orbit" (MoneyOwes).
  assert.deepEqual([money.readyPaise, money.heldPaise, money.owesPaise], [0, 0, charged]);
  const galaxy = (await as(boss)("GET", "/galaxy/money/payouts")).body;
  assert.equal(galaxy.earnings.filter((e: { hostId: string; chargePaise: number }) => e.hostId === h && e.chargePaise > 0).length, 4);
  // Every row Payouts draws adds up, the charge in it (HQ30).
  for (const e of galaxy.earnings as EventEarnings[])
    assert.deepEqual(
      [e.salesPaise - e.commissionPaise - e.includedPaise - e.refundedPaise - (e.chargePaise ?? 0), e.earningsPaise - e.paidOutPaise - e.requestedPaise],
      [e.earningsPaise, e.availablePaise],
      e.eventTitle ?? "",
    );
});

test("B50: Orbit's cancel charges the same and says so; an event cancelled before B50 stays at ₹0; a part refund before the cancel; two cancels at once charge once", async () => {
  const a = await join(), b = await join(), staff = await join(), boss = await join();
  await give(staff, "hosts");
  await give(boss, "money");

  // By Orbit's staff: the same charge, and Money says "cancelled by Orbit".
  const byOrbit = await sold(a, b, "5+0", false);
  const h = byOrbit.hostId;
  assert.equal((await as(staff)("POST", `/galaxy/events/${byOrbit.id}/cancel`, { reason: "Unsafe venue" })).status, 200);
  assert.deepEqual(await cancelOf(byOrbit.id), { as: "orbit", charge: 3 * 1_495 }); // 5% of ₹299, three times
  const mine = (await moneyOf(a, h)).events.find((e: { eventId: string }) => e.eventId === byOrbit.id);
  assert.deepEqual([mine.cancelledAs, mine.chargePaise, mine.earningsPaise], ["orbit", 4_485, -4_485]);

  // Cancelled before B50: no charge was written, so none is taken now (its host was shown none).
  const before = await sold(a, b, "3+2", false, h);
  assert.equal((await as(a)("POST", `/events/${before.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  await t.db.update(events).set({ cancelledAs: null, cancelChargePaise: 0 }).where(eq(events.id, before.id));
  const [old] = await earningsOf(t.db, { eventIds: [before.id] }, new Date(t.now()));
  assert.deepEqual([old!.earningsPaise, old!.chargePaise, old!.cancelledAs], [0, 0, null]);

  // A part refund first (₹300 of ₹1,200 + ₹36 fee): its share of the commission went back with it, so the host bears
  // the fee and the ₹18 of commission left. The preview is what the cancel writes.
  const part = await publish(a, {}, h);
  await t.db.update(hosts).set({ feePlan: "3+2", feeIncluded: false }).where(eq(hosts.id, h));
  const o = (await pay(b, part)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const p = await paymentOf(o.orderId);
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: 30_000, reason: "Seat was broken" })).status, 201);
  const st = (await as(a)("GET", `/events/${part.id}/stats`)).body.paid;
  assert.deepEqual([st.backPaise, st.earningsPaise, st.chargePaise, st.earningsAfterPaise], [93_600, 88_200, 5_400, -5_400]);
  assert.equal((await as(a)("POST", `/events/${part.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  assert.deepEqual(await cancelOf(part.id), { as: "host", charge: 5_400 });
  assert.equal((await earningsOf(t.db, { eventIds: [part.id] }, new Date(t.now())))[0]!.earningsPaise, -5_400);
  assert.deepEqual((await t.db.select().from(refunds).where(eq(refunds.paymentId, p.id))).map((r) => r.amountPaise).sort(), [30_000, 93_600]);

  // The host and Orbit cancelling at once: one wins, one refund, one charge.
  const race = await sold(a, b, "3+2", false, h);
  const res = await Promise.all([
    as(a)("POST", `/events/${race.id}/cancel`, { reason: "Venue flooded" }),
    as(staff)("POST", `/galaxy/events/${race.id}/cancel`, { reason: "Unsafe venue" }),
  ]);
  assert.deepEqual(res.map((r) => r.status).sort(), [200, 409]);
  const won = res[0]!.status === 200 ? "host" : "orbit";
  assert.deepEqual(await cancelOf(race.id), { as: won, charge: 3 * (897 + 598) });
  const [rp] = await t.db.select().from(payments).where(eq(payments.eventId, race.id));
  assert.equal((await t.db.select().from(refunds).where(eq(refunds.paymentId, rp!.id))).length, 1);
});

test("B50: owing comes off ready money and nets against a later event's; no ask, the host's or staff's, takes what's owed", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  // Two events that ended 3 days ago, ₹1,176 ready on each (3+2 on ₹1,200), and one cancelled: ₹60 charged.
  const [first, second] = await hostWithEvents(a, b, 2);
  const h = first!.hostId;
  await account(h);
  t.tick(4 * DAY + 2 * HOUR + MIN);
  const each = 117_600;
  const late = await publish(a, {}, h);
  const lo = (await pay(b, late)).body;
  await verify(b, lo.orderId, capture(lo.orderId, lo.amountPaise).id);
  assert.equal((await as(a)("POST", `/events/${late.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  const m = await moneyOf(a, h);
  // MoneyNetted: Ready is less the charge, which is held for it.
  assert.deepEqual([m.readyPaise, m.heldPaise, m.owesPaise], [2 * each - 6_000, 6_000, 0]);
  // It shows on what one ask takes last, the newest ready event, so the events' Available adds up to Ready.
  assert.deepEqual([first!, second!, late].map((e) => m.events.find((x: { eventId: string }) => x.eventId === e.id).availablePaise), [each, each - 6_000, 0]);
  assert.equal((await as(boss)("GET", "/galaxy/money/payouts")).body.owes[h], undefined);

  // Nothing asks past it: across events, for one event, or staff for one.
  const over = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 2 * each });
  assert.deepEqual([over.status, over.body.error, over.body.availablePaise], [400, "tooMuch", 2 * each - 6_000]);
  // Two of the host's own event asks at once queue on its ready events: together never past what's left.
  const both = await Promise.all([first!, second!].map((e) => as(a)("POST", `/hosts/${h}/payouts`, { eventId: e.id, amountPaise: each })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 400]);
  const lost = both.find((r) => r.status === 400)!;
  assert.deepEqual([lost.body.error, lost.body.availablePaise], ["tooMuch", each - 6_000]);
  const staffOver = await as(boss)("POST", "/galaxy/money/payouts", { eventId: lost === both[0] ? first!.id : second!.id, amountPaise: each, reason: "Paid by Orbit" });
  assert.deepEqual([staffOver.status, staffOver.body.availablePaise], [400, each - 6_000]);
  // The rest: what's left after the charge. Asked, then paid, the held ₹60 stays on its event and keeps covering it.
  const rest = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: each - 6_000 });
  assert.equal(rest.status, 201, JSON.stringify(rest.body));
  assert.deepEqual(await moneyOf(a, h).then((x) => [x.readyPaise, x.heldPaise, x.owesPaise]), [0, 0, 0]);
  for (const o of [both.find((r) => r.status === 201)!.body, rest.body])
    for (const p of o.payouts) assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${p.id}/paid`, { utr: `UTR${p.id.slice(0, 8)}`.toUpperCase().replace(/-/g, "") })).status, 200);
  assert.deepEqual(await moneyOf(a, h).then((x) => [x.readyPaise, x.heldPaise, x.owesPaise]), [0, 6_000, 0]);
  assert.equal((await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 1 })).body.error, "nothingReady");

  // MoneyOwes: a second cancel with nothing ready to cover it. The host owes Orbit, and Galaxy sees it.
  const again = await publish(a, {}, h);
  const ao = (await pay(b, again)).body;
  await verify(b, ao.orderId, capture(ao.orderId, ao.amountPaise).id);
  assert.equal((await as(a)("POST", `/events/${again.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  assert.deepEqual(await moneyOf(a, h).then((x) => [x.readyPaise, x.heldPaise, x.owesPaise]), [0, 6_000, 6_000]);
  assert.equal((await as(boss)("GET", "/galaxy/money/payouts")).body.owes[h], 6_000);
  const owing = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 1 });
  assert.deepEqual([owing.status, owing.body.error], [409, "nothingReady"]);
  assert.match(owing.body.message, /owe Orbit/);

  // It comes off what opens next: a later event's ₹1,176, once ready, less the ₹60 still owed.
  const next = await publish(a, {}, h);
  const no = (await pay(b, next)).body;
  await verify(b, no.orderId, capture(no.orderId, no.amountPaise).id);
  assert.equal((await moneyOf(a, h)).owesPaise, 6_000); // not ready yet: still owed
  t.tick(4 * DAY + 2 * HOUR + MIN);
  assert.deepEqual(await moneyOf(a, h).then((x) => [x.readyPaise, x.heldPaise, x.owesPaise]), [each - 6_000, 12_000, 0]);
  assert.equal((await as(boss)("GET", "/galaxy/money/payouts")).body.owes[h], undefined);
  const netted = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: each - 6_000 });
  assert.equal(netted.status, 201, JSON.stringify(netted.body));
  assert.equal((await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: 1 })).body.error, "nothingReady");
});

test("B50: staff paying early count only that event; two staff asks at once take once; a Venue's slot money covers its cancel's charge", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const each = 117_600;
  // Two upcoming events with ₹1,176 each, and a cancel's ₹60 owed with nothing ready to cover it.
  const [up, up2] = await hostWithEvents(a, b, 2);
  const h = up!.hostId;
  await account(h);
  const gone = await publish(a, {}, h);
  const go = (await pay(b, gone)).body;
  await verify(b, go.orderId, capture(go.orderId, go.amountPaise).id);
  assert.equal((await as(a)("POST", `/events/${gone.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  assert.deepEqual(await moneyOf(a, h).then((x) => [x.readyPaise, x.heldPaise, x.owesPaise]), [0, 0, 6_000]);
  // Staff paying one early: that event covers what's owed, never the host's other upcoming money.
  const early = await as(boss)("POST", "/galaxy/money/payouts", { eventId: up!.id, amountPaise: each, reason: "Paid early" });
  assert.deepEqual([early.status, early.body.error, early.body.availablePaise], [400, "tooMuch", each - 6_000]);

  // Both ready: two staff asks at once, one per event, queue on the host's ready events and never take what's owed.
  t.tick(4 * DAY + 2 * HOUR + MIN);
  assert.deepEqual(await moneyOf(a, h).then((x) => [x.readyPaise, x.heldPaise, x.owesPaise]), [2 * each - 6_000, 6_000, 0]);
  const both = await Promise.all([up!, up2!].map((e) => as(boss)("POST", "/galaxy/money/payouts", { eventId: e.id, amountPaise: each, reason: "Payout" })));
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 400]);
  assert.equal(both.find((r) => r.status === 400)!.body.availablePaise, each - 6_000);

  // A Venue: its slot money, once ready, covers its own event's cancel, so its ask (and staff's) is less the charge.
  const { a: va, b: vb, h: vh, start } = await paidSlot();
  await account(vh);
  const ev = await publish(va, {}, vh);
  const vo = (await pay(vb, ev)).body;
  await verify(vb, vo.orderId, capture(vo.orderId, vo.amountPaise).id);
  assert.equal((await as(va)("POST", `/events/${ev.id}/cancel`, { reason: "Power cut" })).status, 200);
  t.tick(start + HOUR + 3 * DAY + MIN - t.now());
  const vm = await moneyOf(va, vh);
  const full = vm.venue.earningsPaise as number;
  assert.deepEqual([vm.venue.availablePaise, vm.readyPaise, vm.heldPaise, vm.owesPaise], [full - 6_000, null, 6_000, 0]);
  const whole = await as(va)("POST", `/hosts/${vh}/payouts`, { amountPaise: full });
  assert.deepEqual([whole.status, whole.body.error, whole.body.availablePaise], [400, "tooMuch", full - 6_000]);
  const staffWhole = await as(boss)("POST", "/galaxy/money/payouts", { hostId: vh, amountPaise: full, reason: "Slots" });
  assert.deepEqual([staffWhole.status, staffWhole.body.availablePaise], [400, full - 6_000]);
  assert.equal((await as(va)("POST", `/hosts/${vh}/payouts`, { amountPaise: full - 6_000 })).status, 201);
  // The ₹60 left stays held: the venue's Available shows 0.
  assert.deepEqual(await moneyOf(va, vh).then((x) => [x.venue.availablePaise, x.heldPaise, x.owesPaise]), [0, 6_000, 0]);
});

test("B50: before the cancel, a refund past the price leaves the host only the fee it sends back; a buyer's own approved refund isn't charged", async () => {
  const a = await join(), b = await join(), c = await join(), boss = await join();
  await give(boss, "money");
  // ₹1,210 back of ₹1,236 (3+2, fee on top): the price and ₹10 of fee. Nothing earned is left; the cancel sends ₹26 of
  // fee back, and the host bears it.
  const past = await publish(a);
  const h = past.hostId;
  const o = (await pay(b, past)).body;
  await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
  const p = await paymentOf(o.orderId);
  assert.equal((await as(boss)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: 121_000, reason: "Seat was broken" })).status, 201);
  const st = (await as(a)("GET", `/events/${past.id}/stats`)).body.paid;
  assert.deepEqual([st.backPaise, st.earningsPaise, st.chargePaise, st.earningsAfterPaise], [2_600, 0, 2_600, -2_600]);
  assert.equal((await as(a)("POST", `/events/${past.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  assert.deepEqual(await cancelOf(past.id), { as: "host", charge: 2_600 });

  // Two buyers; one's own refund ask approved first. That sale is gone already (Orbit kept its fee), so the cancel
  // charges only the other's ₹60.
  const two = await publish(a, {}, h);
  const ob = (await pay(b, two)).body, oc = (await pay(c, two)).body;
  await verify(b, ob.orderId, capture(ob.orderId, ob.amountPaise).id);
  await verify(c, oc.orderId, capture(oc.orderId, oc.amountPaise).id);
  const bookingId = (await paymentOf(ob.orderId)).bookingId!;
  const asked = await as(b)("POST", `/me/tickets/${bookingId}/refund-request`, { reason: "I can't make it that day" });
  assert.equal(asked.status, 201, JSON.stringify(asked.body));
  const [ask] = await t.db.select({ id: refundRequests.id }).from(refundRequests).where(eq(refundRequests.bookingId, bookingId));
  const ok = await as(boss)("POST", `/galaxy/money/refund-requests/${ask!.id}/approve`, { reason: "Couldn't make it" });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const st2 = (await as(a)("GET", `/events/${two.id}/stats`)).body.paid;
  assert.deepEqual([st2.tickets, st2.backPaise, st2.earningsPaise, st2.chargePaise, st2.earningsAfterPaise], [1, 123_600, 117_600, 6_000, -6_000]);
  assert.equal((await as(a)("POST", `/events/${two.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  assert.deepEqual(await cancelOf(two.id), { as: "host", charge: 6_000 });
  assert.equal((await earningsOf(t.db, { eventIds: [two.id] }, new Date(t.now())))[0]!.earningsPaise, -6_000);
});

test("API29 holdOf: the hold is min(owed, cover) with no `also`; what rose since the last standing ask, at most what the ask left behind, for the events whose owed rose, the largest first", () => {
  const T = Date.parse("2026-12-25T06:30:00Z");
  const row = (eventId: string | null, availablePaise: number, chargePaise = 0, endsAt: Date | null = new Date(T - 4 * DAY)) => ({ hostId: "h", eventId, availablePaise, chargePaise, endsAt });
  const ready = row("a", 100_000);
  // The first ask after Sunday Jam's ₹60: all of it, for it. An upcoming event's money (`also` aside) isn't cover.
  const first = holdOf([ready, row("jam", -6_000, 6_000), row("up", 50_000, 0, new Date(T + DAY))], T, null);
  assert.deepEqual(first, { snapshot: { paise: 6_000, owed: { jam: 6_000 } }, heldPaise: 6_000, heldFor: ["jam"] });
  // Nothing new since: 0, for none.
  assert.deepEqual(holdOf([ready, row("jam", -6_000, 6_000)], T, first.snapshot), { snapshot: first.snapshot, heldPaise: 0, heldFor: [] });
  // Two new charges: only they, the larger rise first. An event's own refunds after its payout (no charge) aren't owed.
  const three = holdOf([ready, row("jam", -6_000, 6_000), row("small", -1_000, 1_000), row("big", -9_000, 9_000), row("late", -500)], T, first.snapshot);
  assert.deepEqual(three, { snapshot: { paise: 16_000, owed: { jam: 6_000, small: 1_000, big: 9_000 } }, heldPaise: 10_000, heldFor: ["big", "small"] });
  // Owed past the cover: the hold is the cover. Slot money (no event) covers. Then cover catches up with no new charge:
  // the rise is for the events still owed, the largest first.
  const short = holdOf([row("a", 3_000), row(null, 1_000), row("jam", -6_000, 6_000), row("big", -9_000, 9_000)], T, null);
  assert.deepEqual([short.snapshot.paise, short.heldPaise, short.heldFor], [4_000, 4_000, ["big", "jam"]]);
  const caught = holdOf([row("a", 300_000), row("jam", -6_000, 6_000), row("big", -9_000, 9_000)], T, short.snapshot);
  assert.deepEqual([caught.snapshot.paise, caught.heldPaise, caught.heldFor], [15_000, 11_000, ["big", "jam"]]);
  // A charge earned back: the hold falls, nothing newly held.
  assert.deepEqual(holdOf([ready], T, first.snapshot), { snapshot: { paise: 0, owed: {} }, heldPaise: 0, heldFor: [] });
  assert.deepEqual(holdOf([], T, null), { snapshot: { paise: 0, owed: {} }, heldPaise: 0, heldFor: [] });
  // B1: an ask records at most what it left behind on its own pots (`left`). One that took them in full records nothing,
  // and nothing is accounted for, its owed too; the next, short by ₹60, records it, for Sunday Jam.
  const full = holdOf([ready, row("b", 100_000), row("jam", -6_000, 6_000)], T, null, 0);
  assert.deepEqual(full, { snapshot: { paise: 0, owed: {} }, heldPaise: 0, heldFor: [] });
  assert.deepEqual(holdOf([row("a", 0), row("b", 100_000), row("jam", -6_000, 6_000)], T, full.snapshot, 6_000), { snapshot: { paise: 6_000, owed: { jam: 6_000 } }, heldPaise: 6_000, heldFor: ["jam"] });
  // Short by less than the rise: that part, and the next short ask the rest.
  const some = holdOf([ready, row("jam", -6_000, 6_000)], T, null, 2_000);
  assert.deepEqual([some.snapshot.paise, some.heldPaise, some.heldFor], [2_000, 2_000, ["jam"]]);
  const rest = holdOf([ready, row("jam", -6_000, 6_000)], T, some.snapshot, 50_000);
  assert.deepEqual([rest.snapshot.paise, rest.heldPaise, rest.heldFor], [6_000, 4_000, ["jam"]]);
  // A new charge after a full ask left Sunday Jam's unrecorded: both rose since what's accounted for, so the short ask
  // names both, the larger rise first, whether it records all of it or part.
  const three2 = [row("b", 100_000), row("jam", -6_000, 6_000), row("late", -4_000, 4_000)];
  const late = holdOf(three2, T, full.snapshot, 50_000);
  assert.deepEqual([late.snapshot.paise, late.heldPaise, late.heldFor], [10_000, 10_000, ["jam", "late"]]);
  assert.deepEqual(holdOf(three2, T, full.snapshot, 3_000).heldFor, ["jam", "late"]);
  // Sunday Jam accounted for, then Late Show's ₹40 and a full ask: it records nothing and keeps the owed it was given, so
  // the next short ask names Late Show alone, never "2 events".
  const kept = holdOf(three2, T, first.snapshot, 0);
  assert.deepEqual([kept.snapshot, kept.heldPaise], [{ paise: 6_000, owed: { jam: 6_000 } }, 0]);
  assert.deepEqual(holdOf(three2, T, kept.snapshot, 50_000).heldFor, ["late"]);
});

test("API29: each ask records what it newly held back for a charge, as GET money previewed it; a repeat records nothing; a cancelled ask isn't the baseline; staff's asks count", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const each = 117_600;
  // Three events ended 3 days ago, ₹1,176 ready on each.
  const [first, second, third] = await hostWithEvents(a, b, 3);
  const h = first!.hostId;
  await account(h);
  t.tick(4 * DAY + 2 * HOUR + MIN);
  const cancelled = async () => {
    const e = await publish(a, {}, h);
    const o = (await pay(b, e)).body;
    await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
    assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
    return e.id;
  };
  const preview = async () => moneyOf(a, h).then((m) => [m.newHeldPaise, m.heldFor]);
  const recorded = async (id: string) => (await t.db.select().from(payouts).where(eq(payouts.id, id))).map((o) => [o.heldPaise, o.heldFor, o.hold])[0];

  // Sunday Jam's ₹60: the preview says it, and the first ask records it, on its last payout, as the preview had it.
  const jam = await cancelled();
  assert.deepEqual(await preview(), [6_000, [jam]]);
  const key = randomUUID();
  const one = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: each + 100, key });
  assert.equal(one.status, 201, JSON.stringify(one.body));
  assert.deepEqual(one.body.payouts.map((p: { eventId: string; heldPaise: number; heldFor: string[] }) => [p.eventId, p.heldPaise, p.heldFor]), [[first!.id, 0, []], [second!.id, 6_000, [jam]]]);
  assert.deepEqual(await recorded(one.body.id), [0, [], null]);
  assert.deepEqual(await recorded(one.body.payouts[1].id), [6_000, [jam], { paise: 6_000, owed: { [jam]: 6_000 } }]);
  // GET money's payouts say it too; the preview is now nothing new, though ₹60 stays held (on the second, whose ask is
  // open, so none of it comes off what's ready: heldPaise 0).
  const m = await moneyOf(a, h);
  assert.deepEqual(m.payouts.find((p: { id: string }) => p.id === one.body.payouts[1].id).heldFor, [jam]);
  assert.deepEqual([m.events.find((e: { eventId: string }) => e.eventId === second!.id).availablePaise, m.heldPaise, m.newHeldPaise, m.heldFor], [each - 100 - 6_000, 0, 0, []]);

  // A repeat of the key: the first ask as it is, nothing recorded again.
  t.tick(MIN);
  const again = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: each + 100, key });
  assert.deepEqual([again.status, again.body], [200, { ...one.body, repeat: true }]);
  assert.equal((await t.db.select().from(payouts).where(and(eq(payouts.hostId, h), sql`${payouts.hold} is not null`))).length, 1);

  // A second ask with no new charge: 0, for none (all of the third; the others have an ask open).
  t.tick(MIN);
  const two = await as(a)("POST", `/hosts/${h}/payouts`, { amountPaise: each });
  assert.equal(two.status, 201, JSON.stringify(two.body));
  assert.deepEqual(two.body.payouts.map((p: { eventId: string }) => p.eventId), [third!.id]);
  assert.deepEqual(await recorded(two.body.id), [0, [], { paise: 6_000, owed: { [jam]: 6_000 } }]);

  // Jam Two between asks: only it. Staff's ask (Galaxy) on what's left of the second records it as the preview said.
  const jam2 = await cancelled();
  assert.deepEqual(await preview(), [6_000, [jam2]]);
  const both = { paise: 12_000, owed: { [jam]: 6_000, [jam2]: 6_000 } };
  const staffAsk = () => as(boss)("POST", "/galaxy/money/payouts", { eventId: second!.id, amountPaise: each - 100 - 12_000, reason: "Payout" });
  t.tick(MIN);
  const staff = await staffAsk();
  assert.equal(staff.status, 201, JSON.stringify(staff.body));
  assert.deepEqual(await recorded(staff.body.id), [6_000, [jam2], both]);
  assert.deepEqual(await preview(), [0, []]);

  // That ask cancelled: it isn't the baseline, so Jam Two's ₹60 is new again, and the next ask records it.
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${staff.body.id}/cancel`, { reason: "Ask again" })).status, 200);
  assert.deepEqual(await preview(), [6_000, [jam2]]);
  t.tick(MIN);
  const next = await staffAsk();
  assert.equal(next.status, 201, JSON.stringify(next.body));
  assert.deepEqual(await recorded(next.body.id), [6_000, [jam2], both]);
  assert.deepEqual(await preview(), [0, []]);
});

test("API29: the ask that was short records the hold, on its short row; staff cancelling that row or a full one; staff paying early records none; payouts from before API29", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const each = 117_600;
  const cancelled = async (h: string) => {
    const e = await publish(a, {}, h);
    const o = (await pay(b, e)).body;
    await verify(b, o.orderId, capture(o.orderId, o.amountPaise).id);
    assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
    return e.id;
  };
  const preview = async (h: string) => moneyOf(a, h).then((m) => [m.newHeldPaise, m.heldFor]);
  const recorded = async (id: string) => (await t.db.select().from(payouts).where(eq(payouts.id, id))).map((o) => [o.heldPaise, o.heldFor, o.hold])[0];
  const ask = async (h: string, body: object) => {
    t.tick(MIN);
    const r = await as(a)("POST", `/hosts/${h}/payouts`, body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body;
  };

  // B1: Laughs and Open Mic ready at ₹1,176 each, Open Mic the newer, and Sunday Jam's ₹60, which GET holds on Open Mic.
  const [laughs, mic] = await hostWithEvents(a, b, 2);
  const h = laughs!.hostId;
  await account(h);
  t.tick(4 * DAY + 2 * HOUR + MIN);
  const jam = await cancelled(h);
  const m = await moneyOf(a, h);
  assert.deepEqual([laughs!, mic!].map((e) => m.events.find((x: { eventId: string }) => x.eventId === e.id).availablePaise), [each, each - 6_000]);
  // Laughs alone, in full: it left nothing behind, so it records nothing, and nothing is accounted for yet.
  const alone = await ask(h, { eventId: laughs!.id, amountPaise: each });
  assert.deepEqual(await recorded(alone.id), [0, [], { paise: 0, owed: {} }]);
  assert.deepEqual(await preview(h), [6_000, [jam]]);
  // Open Mic, ₹1,116 of its ₹1,176: the ask that was short records the ₹60.
  const short = await ask(h, { eventId: mic!.id, amountPaise: each - 6_000 });
  assert.deepEqual(await recorded(short.id), [6_000, [jam], { paise: 6_000, owed: { [jam]: 6_000 } }]);
  assert.deepEqual(await preview(h), [0, []]);

  // M1: staff paying an upcoming event early, on a host with a charge and nothing ready. The ask leaves ₹60 on it, but the
  // hold leaves out `also`: none is recorded, and none accounted for.
  const [up] = await hostWithEvents(a, b, 1);
  const gone = await cancelled(up!.hostId);
  const early = await as(boss)("POST", "/galaxy/money/payouts", { eventId: up!.id, amountPaise: each - 6_000, reason: "Paid early" });
  assert.equal(early.status, 201, JSON.stringify(early.body));
  assert.deepEqual(await recorded(early.body.id), [0, [], { paise: 0, owed: { [gone]: 6_000 } }]);

  // Payouts from before API29 have no hold. The first ask after them, of all that's ready over three events, records the
  // standing ₹60 once, on its last row, the one that was short.
  const [old, first, second, third] = await hostWithEvents(a, b, 4);
  const h2 = old!.hostId;
  await account(h2);
  t.tick(4 * DAY + 2 * HOUR + MIN);
  await ask(h2, { eventId: old!.id, amountPaise: each });
  await t.db.update(payouts).set({ hold: null }).where(eq(payouts.hostId, h2));
  const jam2 = await cancelled(h2);
  assert.deepEqual(await preview(h2), [6_000, [jam2]]);
  const all = await ask(h2, { amountPaise: 3 * each - 6_000 });
  const rows = all.payouts.map((p: { id: string; eventId: string; amountPaise: number; heldPaise: number }) => [p.eventId, p.amountPaise, p.heldPaise]);
  assert.deepEqual(rows, [[first!.id, each, 0], [second!.id, each, 0], [third!.id, each - 6_000, 6_000]]);
  const held = { paise: 6_000, owed: { [jam2]: 6_000 } };
  const shortRow = all.payouts[2].id as string;
  assert.deepEqual(await recorded(all.id), [0, [], null]);
  assert.deepEqual(await recorded(shortRow), [6_000, [jam2], held]);
  assert.deepEqual(await preview(h2), [0, []]);
  // Staff cancel the short last row: the hold leaves the baseline, so it's new again, and the event asked again for
  // what's ready records it. The rows taken in full say nothing.
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${shortRow}/cancel`, { reason: "Wrong amount" })).status, 200);
  assert.deepEqual(await preview(h2), [6_000, [jam2]]);
  const reask = await ask(h2, { eventId: third!.id, amountPaise: each - 6_000 });
  assert.deepEqual(await recorded(reask.id), [6_000, [jam2], held]);
  assert.deepEqual(await preview(h2), [0, []]);

  // Staff cancel the first row of a three-event ask, taken in full: the short last row still carries the hold, so nothing
  // is new, and the first event asked again in full records nothing.
  const [p1, p2, p3] = await hostWithEvents(a, b, 3);
  const h3 = p1!.hostId;
  await account(h3);
  t.tick(4 * DAY + 2 * HOUR + MIN);
  const jam3 = await cancelled(h3);
  const whole = await ask(h3, { amountPaise: 3 * each - 6_000 });
  assert.deepEqual(whole.payouts.map((p: { eventId: string }) => p.eventId), [p1!.id, p2!.id, p3!.id]);
  const held3 = { paise: 6_000, owed: { [jam3]: 6_000 } };
  assert.equal((await as(boss)("POST", `/galaxy/money/payouts/${whole.id}/cancel`, { reason: "Wrong account" })).status, 200);
  assert.deepEqual(await recorded(whole.payouts[2].id), [6_000, [jam3], held3]);
  assert.deepEqual(await preview(h3), [0, []]);
  const again = await ask(h3, { eventId: p1!.id, amountPaise: each });
  assert.deepEqual(await recorded(again.id), [0, [], held3]);
  assert.deepEqual(await preview(h3), [0, []]);
});

test("Galaxy Bookings pages: true totals past 100, no overlap; found by booking id; each read logged; without page the newest 100 as an array", async () => {
  const a = await join(), b = await join(), boss = await join(), people = await join();
  await give(boss, "money");
  await give(boss, "people");
  await give(people, "people");
  const { e, o } = await bought(a, b);
  const paid = (await paymentOf(o.orderId)).bookingId!;
  const bulk = await t.db.insert(users).values(Array.from({ length: 130 }, () => ({ name: "Bulk Booker" }))).returning({ id: users.id });
  const createdAt = new Date(t.now() + DAY); // the newest, all at one moment: the id breaks the tie
  await t.db.insert(bookings).values(bulk.map((u) => ({ userId: u.id, eventId: e.id, ticketTypeId: e.tier, quantity: 1, qr: randomUUID(), code: randomUUID(), createdAt })));
  const read = async (qs: string) => (await as(boss)("GET", `/galaxy/bookings?${qs}`)).body;
  const logs = async () => (await t.db.select().from(auditLog).where(and(eq(auditLog.action, "bookings.search"), eq(auditLog.actorId, boss.me.id)))).length;
  const all = (await t.db.select({ id: bookings.id }).from(bookings)).length;
  for (const [qs, total] of [["", all], [`event=${e.id}&`, 131], ["person=bulk%20booker&", 130], ["person=bulk%20booker&event=open%20mic&", 130]] as const) {
    const seen: string[] = [], before = await logs(), pages = Math.ceil(total / 50);
    for (let page = 1; page <= pages; page++) {
      const r = await read(`${qs}page=${page}`);
      assert.deepEqual([r.total, r.page, r.pageSize], [total, page, 50], qs);
      seen.push(...r.bookings.map((x: { id: string }) => x.id));
    }
    assert.equal((await logs()) - before, pages);
    assert.deepEqual([seen.length, new Set(seen).size], [total, total], qs);
    assert.deepEqual((await read(qs)).map((x: { id: string }) => x.id), seen.slice(0, 100), qs);
  }
  assert.deepEqual((await read(`event=${paid}`)).map((x: { id: string }) => x.id), [paid]);
  const one = await read(`event=${paid}&page=1`);
  assert.deepEqual([one.total, one.bookings[0].id, one.bookings[0].payment.status], [1, paid, "paid"]);
  assert.deepEqual(await read(`event=${randomUUID()}&page=1`), { bookings: [], total: 0, page: 1, pageSize: 50 });
  assert.equal((await as(people)("GET", "/galaxy/bookings?page=1")).status, 404);
  const money = await join();
  await give(money, "money");
  assert.equal((await as(money)("GET", "/galaxy/bookings?person=bulk%20booker&page=1")).body.error, "needsPeople");
});

test("Galaxy Payments search: the event's title, the host's name, the payment's or booking's id, never the buyer's name; pages don't overlap", async () => {
  const a = await join(), b = await join(), boss = await join();
  await give(boss, "money");
  const { e, o } = await bought(a, b);
  const p = await paymentOf(o.orderId);
  await t.db.update(events).set({ title: "Zither 50%_Night" }).where(eq(events.id, e.id));
  await t.db.update(hosts).set({ name: "Quokka Hall" }).where(eq(hosts.id, e.hostId));
  await t.db.update(users).set({ name: "Wombat Buyer" }).where(eq(users.id, b.me.id));
  const find = async (q: string, more = "") => {
    const r = (await as(boss)("GET", `/galaxy/money/payments?q=${encodeURIComponent(q)}${more}`)).body;
    assert.equal(r.total, r.payments.length);
    return r.payments.map((x: { id: string }) => x.id);
  };
  for (const q of ["zither", "50%_n", "quokka", p.id, p.bookingId!, p.razorpayOrderId, p.razorpayPaymentId!]) assert.deepEqual(await find(q), [p.id], q);
  for (const q of ["wombat", "Wombat Buyer", "50%n", "zither%", "z", randomUUID()]) assert.deepEqual(await find(q), [], q);
  assert.deepEqual(await find("zither", "&status=failed"), []);

  await t.db.insert(payments).values(
    Array.from({ length: 70 }, () => ({
      kind: "ticket" as const, userId: b.me.id, hostId: e.hostId, eventId: e.id, ticketTypeId: e.tier, quantity: 1, unitPricePaise: 100, plan: "3+2" as const, buyerFeeBps: 300, buyerFeePaise: 3,
      commissionBps: 200, commissionPaise: 2, feeIncluded: false, amountPaise: 103, razorpayOrderId: `order_${randomUUID()}`, status: "failed" as const, createdAt: p.createdAt, updatedAt: p.createdAt,
    })),
  );
  const pages = [];
  for (const page of [1, 2]) pages.push((await as(boss)("GET", `/galaxy/money/payments?q=quokka&page=${page}`)).body);
  assert.deepEqual(pages.map((r) => [r.payments.length, r.total]), [[50, 71], [21, 71]]);
  assert.equal(new Set(pages.flatMap((r) => r.payments.map((x: { id: string }) => x.id))).size, 71);
});
