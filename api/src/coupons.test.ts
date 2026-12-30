import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { EventMoney, PaymentDetail, PayOrder, TeamCoupon, Ticket } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { runDeletions } from "./auth/deletion.ts";
import { bookings, events, hosts, payments, refunds, staffGrants, teamRoles, users } from "./db/schema.ts";
import { eventsRoutes } from "./events/routes.ts";
import { pollPayments } from "./payments/routes.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";

// Coupons (EVENT19): made, applied, counted, stopped and copied. Razorpay is a fake fetch, as in questions.test.ts.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");
const rzState = { orders: 0, refunds: [] as RzRefund[], captured: new Map<string, RzPayment[]>(), ordering: null as null | (() => Promise<unknown>) }; // `ordering` runs once, while an order is being made
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const method = init?.method ?? "GET";
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (method === "POST" && path === "/orders" && rzState.ordering) {
    const run = rzState.ordering;
    rzState.ordering = null;
    await run();
  }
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

const rz = razorpay({ ...KEY, fetch: fakeFetch });
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: rz, coupons: true, festNames: true })));
after(() => t.close());

const MIN = 60_000, HOUR = 3600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async (name = "Riya Kapoor", dob = "2000-05-01") => {
  const p = `8${String(7_700_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob, device })).body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
let hn = 0;
const publish = async (pricePaise = 39_900, startIn = 5 * DAY, quantity: number | null = null, more: object = {}) => {
  const u = await join("Hosty Host");
  const hostId = ((await as(u)("POST", "/hosts", { name: `Coupon Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", ...more, startsAt: iso(startIn), endsAt: iso(startIn + 2 * HOUR), place })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise, quantity });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, slug: e.slug, hostId, host: u, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;

type C = Partial<{ code: string; percent: number; offPaise: number; uses: number | null; endsAt: string | null; tickets: string[] | null; later: boolean }>;
let pn = 0;
const CODE = "ROAST20";
const make = (u: P, eventId: string, k: C = {}) => as(u)("POST", `/events/${eventId}/coupons`, { code: CODE, ...(k.offPaise === undefined && { percent: 20 }), ...k });
const coupon = async (e: { id: string; host: P }, k: C = {}) => {
  const r = await make(e.host, e.id, k);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as TeamCoupon;
};
const list = async (u: P, eventId: string) => (await as(u)("GET", `/events/${eventId}/coupons`)).body as TeamCoupon[];
const only = async (e: { id: string; host: P }) => (await list(e.host, e.id))[0]!;
const change = (u: P, eventId: string, id: string, body: object) => as(u)("PATCH", `/events/${eventId}/coupons/${id}`, body);
const stop = (u: P, eventId: string, id: string, later = false) => as(u)("POST", `/events/${eventId}/coupons/${id}/stop`, { later });
const start = (u: P, eventId: string, id: string) => as(u)("POST", `/events/${eventId}/coupons/${id}/start`);
const order = (u: P, e: E, quantity = 1, code: string | undefined = CODE, tier = e.tier) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: tier, quantity, coupon: code });
const book = (u: P, e: E, quantity = 1, code: string | undefined = GUEST, more: object = {}) => as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity, coupon: code, ...more });
const GUEST = "GUEST"; // makes it free
const free = (e: { id: string; host: P }, k: C = {}) => coupon(e, { code: GUEST, percent: 100, ...k });
const mineOf = async (u: P) => (await t.db.select().from(bookings).where(eq(bookings.userId, u.me.id))).map((b) => [b.status, b.quantity, b.couponId !== null]);
const full = (u: P, e: E, quantity = 1) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity });
const no = (r: { status: number; body: { error: string; message: string } }) => [r.status, r.body.error, r.body.message];
const land = (o: { orderId: string; amountPaise: number }) => {
  const paid = { id: `pay_f${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  return paid;
};
// The money lands on an order: the app's verify.
const pay = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const paid = land(o);
  return (await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) })).body as { status: string; bookingId: string; reason?: string };
};
const ordered = async (orderId: string) => (await t.db.select().from(payments).where(eq(payments.razorpayOrderId, orderId)))[0]!;
let en = 0;
const failed = async (orderId: string) => {
  const body = JSON.stringify({ entity: "event", event: "payment.failed", payload: { payment: { entity: { id: `pay_x${++en}`, order_id: orderId, status: "failed" } } } });
  const r = await t.app.request("/razorpay/webhook", { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sign(KEY.webhookSecret, body), "x-razorpay-event-id": `evt_c${en}` }, body });
  assert.equal(r.status, 200);
};
const staff = async () => {
  const s = await join("Staff Person");
  for (const f of ["hosts", "money"] as const) await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[f], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
const seat = async (hostId: string, by: P, role: "lead" | "crew", eventId: string) => {
  const u = await join();
  const at = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId, role, eventId, contact: `+91${++n}`, userId: u.me.id, addedBy: by.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  return u;
};
const page = async (slug: string) => (await t.call("GET", `/public/events/${slug}`)).body;

test("the sums on each plan, frozen on the order, on the reused one, in the host's statement and in HQ", async () => {
  const s = await staff();
  for (const [plan, included, fee, amount, commission, host] of [["5+0", false, 3_192, 67_032, 0, 63_840], ["3+2", false, 1_916, 65_756, 1_276, 62_564], ["5+0", true, 3_040, 63_840, 0, 60_800], ["3+2", true, 1_860, 63_840, 1_240, 60_740]] as const) {
    const e = await publish();
    await t.db.update(hosts).set({ feePlan: plan, feeIncluded: included }).where(eq(hosts.id, e.hostId));
    await coupon(e);
    const a = await join();
    const o = await order(a, e, 2, " roast20 ");
    const breakdown: PayOrder["breakdown"] = { pricePaise: 63_840, feePaise: included ? 0 : fee, feeIncluded: included, amountPaise: amount, fullPaise: 79_800, coupon: { code: CODE, offPaise: 15_960, percent: 20 } };
    assert.deepEqual([o.status, o.body.already, o.body.breakdown], [201, false, breakdown]);
    const again = await order(a, e, 2);
    assert.deepEqual([again.status, again.body.orderId, again.body.already, again.body.breakdown], [200, o.body.orderId, true, breakdown]);
    const p = await ordered(o.body.orderId);
    assert.deepEqual([p.unitPricePaise, p.couponOffPaise, p.buyerFeePaise, p.commissionPaise, p.amountPaise], [31_920, 7_980, fee, commission, amount]);
    assert.equal((await pay(a, o.body)).status, "paid");
    const m = (await as(e.host)("GET", `/events/${e.id}/money`)).body as EventMoney;
    assert.deepEqual([m.salesPaise, m.tickets, m.couponPaise, m.commissionPaise, m.includedPaise, m.earningsPaise], [63_840, 2, 15_960, commission, included ? fee : 0, host]);
    assert.equal((await as(e.host)("GET", `/hosts/${e.hostId}/money`)).body.events[0].couponPaise, 15_960);
    const hq = (await as(s)("GET", `/galaxy/money/payments/${p.id}`)).body as PaymentDetail;
    assert.deepEqual([hq.payment.couponCode, hq.payment.couponOffPaise, "couponId" in hq.payment], [CODE, 7_980, false]);
    assert.deepEqual([(await only(e)).used, (await only(e)).tookOffPaise], [2, 15_960]);
    const [row] = (await as(s)("GET", `/galaxy/bookings?event=${e.id}`)).body;
    assert.deepEqual([row.couponCode, row.pricePaise, row.payment.amountPaise], [CODE, 39_900, amount]); // the price is before the code
  }
  const plain = await publish(), b = await join();
  const o = (await full(b, plain)).body;
  assert.deepEqual(Object.keys(o.breakdown).sort(), ["amountPaise", "feeIncluded", "feePaise", "pricePaise"]);
  await pay(b, o);
  assert.equal("couponPaise" in (await as(b)("GET", "/me/payments")).body[0] || "couponPaise" in (await as(plain.host)("GET", `/events/${plain.id}/money`)).body, false);
  assert.equal("couponCode" in (await as(s)("GET", `/galaxy/money/payments/${(await ordered(o.orderId)).id}`)).body.payment, false);
  assert.equal("couponCode" in (await as(s)("GET", `/galaxy/bookings?event=${plain.id}`)).body[0], false);
});

test("an amount off stops at ₹1", async () => {
  const e = await publish(15_000);
  await coupon(e, { offPaise: 14_900 });
  const o = (await order(await join(), e)).body;
  assert.deepEqual([o.breakdown.pricePaise, o.breakdown.fullPaise, o.breakdown.coupon.offPaise, o.breakdown.coupon.percent], [100, 15_000, 14_900, null]);
});

test("a refused code says why and leaves the open order as it was", async () => {
  const e = await publish();
  const front = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Front row", pricePaise: 90_000 })).body.id as string;
  await coupon(e, { code: "FEW2", uses: 2, tickets: [e.tier] });
  await coupon(e, { code: "ENDS", endsAt: iso(HOUR) });
  const gone = await coupon(e, { code: "STOPPED" });
  assert.equal((await stop(e.host, e.id, gone.id)).body.stopped, true);
  await coupon(e, { code: "ONCE", uses: 1 });
  assert.equal((await order(await join(), e, 1, "ONCE")).status, 201);
  t.tick(29 * MIN);
  const a = await join();
  const was = (await full(a, e, 4)).body;
  t.tick(31 * MIN); // ENDS has ended; ONCE's hold has run out, so someone else takes it
  assert.equal((await order(await join(), e, 1, "ONCE")).status, 201);
  assert.deepEqual(no(await order(a, e, 4, "NOPE")), [409, "couponUnknown", "That code doesn't work here."]);
  assert.deepEqual(no(await order(a, e, 4, "ENDS")), [409, "couponEnded", "That code has ended."]);
  assert.deepEqual(no(await order(a, e, 4, "stopped")), [409, "couponEnded", "That code has ended."]);
  assert.deepEqual(no(await order(a, e, 4, "ONCE")), [409, "couponUsedUp", "That code is used up."]);
  const few = await order(a, e, 4, "FEW2");
  assert.deepEqual([...no(few), few.body.left], [409, "couponFew", "Only 2 left on this code.", 2]);
  assert.deepEqual(no(await order(a, e, 1, "FEW2", front)), [409, "couponNotFor", "That code isn't for Front row."]);
  assert.equal((await ordered(was.orderId)).status, "created");
  assert.deepEqual([(await full(a, e, 4)).body.orderId, (await full(a, e, 4)).body.already], [was.orderId, true]);
  assert.equal((await order(a, e, 2, "FEW2")).status, 201);
});

test("two buyers for the last use: one between the other's check and its order; and all at once", async () => {
  const e = await publish();
  await coupon(e, { uses: 1 });
  const [a, b] = [await join(), await join()];
  const was = (await full(a, e)).body;
  let theirs: { status: number } | undefined;
  rzState.ordering = async () => void (theirs = await order(b, e));
  const r = await order(a, e);
  assert.deepEqual([theirs!.status, ...no(r)], [201, 409, "couponUsedUp", "That code is used up."]);
  assert.equal((await ordered(was.orderId)).status, "created"); // refused as it was written: their old order stays
  assert.deepEqual([(await full(a, e)).body.orderId, (await only(e)).used], [was.orderId, 1]);

  const f = await publish();
  await coupon(f, { uses: 3 });
  const many = [];
  for (let i = 0; i < 6; i++) many.push(await join());
  const got = await Promise.all(many.map((u) => order(u, f)));
  assert.deepEqual([got.filter((x) => x.status === 201).length, got.filter((x) => x.body.error === "couponUsedUp").length, (await only(f)).used], [3, 3, 3]);
});

test("the old order is paid, or another order made, while a new one is on its way: 409, never a second order", async () => {
  const e = await publish();
  await coupon(e);
  const [a, b, c] = [await join(), await join(), await join()];
  const mine = async (u: P) => (await t.db.select().from(payments).where(eq(payments.userId, u.me.id))).map((p) => [p.status, p.couponOffPaise]);
  const was = (await full(a, e)).body;
  rzState.ordering = () => pay(a, was);
  assert.deepEqual(no(await order(a, e)), [409, "changed", "Your order just changed. Try again."]);
  assert.deepEqual([await mine(a), no(await order(a, e))[1]], [[["paid", 0]], "booked"]);
  // One tap with the code and one without, with no order open and then with one.
  rzState.ordering = () => full(b, e);
  assert.equal(no(await order(b, e))[1], "changed");
  assert.deepEqual(await mine(b), [["created", 0]]);
  rzState.ordering = () => order(b, e);
  assert.equal(no(await full(b, e, 2))[1], "changed");
  assert.deepEqual((await mine(b)).sort(), [["created", 7_980], ["expired", 0]]);
  // The same tap twice gets the one order.
  await full(c, e, 2);
  let twin: { body: PayOrder } | undefined;
  rzState.ordering = async () => void (twin = await order(c, e));
  const r = await order(c, e);
  assert.deepEqual([r.status, r.body.orderId, r.body.already, r.body.breakdown], [200, twin!.body.orderId, true, twin!.body.breakdown]);
});

test("a change-refund and an order by the same person at once: neither deadlocks, with a code or with answers", async () => {
  const e = await publish();
  const vip = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "VIP", pricePaise: 90_000 })).body.id as string;
  await coupon(e);
  const q = "0b8f6f0e-1111-4111-8111-111111111111";
  await t.db.update(events).set({ questions: [{ id: q, kind: "text", ask: "T-shirt size", must: false, tickets: null }] }).where(eq(events.id, e.id));
  for (let round = 0; round < 48; round++) {
    const a = await join();
    const { bookingId } = await pay(a, (await full(a, e)).body);
    t.tick(1000);
    await t.db.update(events).set({ movedAt: new Date(t.now()) }).where(eq(events.id, e.id));
    t.tick(1000);
    let refund: Promise<{ status: number }> | undefined;
    rzState.ordering = async () => {
      refund = as(a)("POST", `/me/tickets/${bookingId}/change-refund`);
      await new Promise((r) => setTimeout(r, Math.floor(round / 2) % 12)); // so the refund gets through sign-in first
    };
    const o = await as(a)("POST", `/events/${e.id}/pay`, { ticketTypeId: vip, quantity: 1, ...(round % 2 ? { coupon: CODE } : { answers: [{ q, answer: "L" }] }) });
    assert.deepEqual([o.status, (await refund!).status], [201, 200], `round ${round}`);
  }
});

test("an Admin makes a coupon while paying at the same event: neither deadlocks", async () => {
  const e = await publish();
  for (let round = 0; round < 240; round++) {
    const [made, paid] = await Promise.all([
      as(e.host)("POST", `/events/${e.id}/coupons`, { code: `CODE${round}`, percent: 20 }),
      (async () => {
        for (let i = 0; i < round % 60; i++) await new Promise((r) => setImmediate(r)); // so each step of one meets each of the other
        return full(e.host, e, 1 + (round % 3));
      })(),
    ]);
    assert.ok(made.status === 201 && paid.status < 500, `round ${round}: ${made.status} ${paid.status}`);
    assert.equal((await as(e.host)("DELETE", `/events/${e.id}/coupons/${made.body.id}`)).status, 204);
  }
});

test("the host's fee plan changes between two taps for the same price: 409, never an order on terms it wasn't checked on", async () => {
  const e = await publish();
  await t.db.update(hosts).set({ feePlan: "5+0", feeIncluded: true }).where(eq(hosts.id, e.hostId));
  const a = await join();
  let twin: { body: PayOrder } | undefined;
  rzState.ordering = async () => {
    await t.db.update(hosts).set({ feePlan: "3+2" }).where(eq(hosts.id, e.hostId));
    twin = await full(a, e);
  };
  assert.deepEqual(no(await full(a, e)).slice(0, 2), [409, "changed"]);
  const next = await full(a, e);
  assert.deepEqual([next.status, next.body.orderId, next.body.amountPaise], [200, twin!.body.orderId, 39_900]);
});

test("the host changes or deletes an unused code while the order is being made: no order at the old price", async () => {
  const e = await publish();
  const k = await coupon(e);
  const a = await join();
  rzState.ordering = () => change(e.host, e.id, k.id, { percent: 10 });
  assert.deepEqual(no(await order(a, e)).slice(0, 2), [409, "couponChanged"]);
  rzState.ordering = () => as(e.host)("DELETE", `/events/${e.id}/coupons/${k.id}`);
  assert.deepEqual(no(await order(a, e)).slice(0, 2), [409, "couponChanged"]);
  assert.equal((await t.db.select().from(payments).where(eq(payments.eventId, e.id))).length, 0);
});

test("a hold: kept by a failed try, back after 30 minutes, moved to the order that replaces it", async () => {
  const e = await publish();
  await coupon(e, { uses: 2 });
  const [a, b] = [await join(), await join()];
  const one = (await order(a, e, 2)).body;
  await failed(one.orderId);
  assert.deepEqual([(await only(e)).used, no(await order(b, e))[1]], [2, "couponUsedUp"]);
  const two = await order(a, e, 1); // their own failed try doesn't count against them
  assert.equal(two.status, 201);
  assert.equal((await only(e)).used, 3); // both can still be paid
  t.tick(30 * MIN);
  assert.equal((await only(e)).used, 0);
  const three = await order(a, e, 1); // open, but its 30 minutes are up: a new one
  assert.deepEqual([three.status, three.body.orderId === two.body.orderId, (await ordered(two.body.orderId)).status], [201, false, "expired"]);
  assert.equal((await order(a, e, 2)).status, 201); // for more seats: replaced
  assert.deepEqual([(await ordered(three.body.orderId)).status, (await only(e)).used], ["expired", 2]);
  t.tick(31 * MIN);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  assert.equal((await order(b, e, 2)).status, 201);
});

test("late money books at the price paid, past the code's last use and after it stops", async () => {
  const e = await publish();
  const k = await coupon(e, { uses: 1 });
  const [a, b] = [await join(), await join()];
  const late = (await order(a, e)).body;
  t.tick(31 * MIN);
  assert.equal((await pay(b, (await order(b, e)).body)).status, "paid");
  await stop(e.host, e.id, k.id);
  land(late);
  await pollPayments({ db: t.db, rz, notify: t.notify, now: t.now() });
  const p = await ordered(late.orderId);
  assert.deepEqual([p.status, p.bookingId !== null, p.unitPricePaise], ["paid", true, 31_920]);
  const now = await only(e);
  assert.deepEqual([now.used, now.uses], [2, 1]);
  assert.equal((await change(e.host, e.id, k.id, { uses: 1, endsAt: iso(DAY) })).status, 200); // the same uses, sent back
  assert.equal((await change(e.host, e.id, k.id, { uses: 3 })).body.uses, 3);
});

test("uses come back with a refund or a cancel, and stay with a part refund", async () => {
  const s = await staff();
  const e = await publish();
  await coupon(e, { uses: 1 });
  const refund = async (orderId: string, amountPaise: number) => assert.equal((await as(s)("POST", `/galaxy/money/payments/${(await ordered(orderId)).id}/refund`, { amountPaise, reason: "Asked for it" })).status, 201);
  const a = await join(), b = await join(), c = await join();
  const o = (await order(a, e)).body;
  await pay(a, o);
  await refund(o.orderId, 5_000);
  assert.deepEqual([(await only(e)).used, no(await order(b, e))[1]], [1, "couponUsedUp"]);
  await refund(o.orderId, o.amountPaise - 5_000);
  assert.deepEqual([(await only(e)).used, (await only(e)).tookOffPaise, (await only(e)).locked], [0, 0, true]);
  const { bookingId } = await pay(b, (await order(b, e)).body);
  assert.equal((await as(s)("POST", `/galaxy/bookings/${bookingId}/cancel`, { reason: "Asked for it" })).status, 200);
  assert.equal((await order(c, e)).status, 201);
  // A refund ask gives back the price after the coupon, never the full price or the fee.
  const f = await publish();
  await coupon(f);
  const d = await join();
  const t2 = await pay(d, (await order(d, f, 2)).body);
  assert.deepEqual((await as(d)("GET", `/me/tickets/${t2.bookingId}`)).body.paid, { amountPaise: 65_756, feePaise: 1_916, backPaise: 63_840 });
});

test("a coupon order through the host's cancel, an approved refund ask and a change-refund: exact paise", async () => {
  const sold = async () => {
    const e = await publish();
    await coupon(e, { uses: 2 });
    const a = await join();
    const o = (await order(a, e, 2)).body;
    assert.equal(o.amountPaise, 65_756);
    return { e, a, o, bookingId: (await pay(a, o)).bookingId };
  };
  // What went back, then the statement: sales, coupons, commission, refunded, charge, earnings; and the uses.
  const after = async ({ e, o }: Awaited<ReturnType<typeof sold>>) => {
    const m = (await as(e.host)("GET", `/events/${e.id}/money`)).body as EventMoney;
    const back = await t.db.select().from(refunds).where(eq(refunds.paymentId, (await ordered(o.orderId)).id));
    return [back.map((r) => r.amountPaise), m.salesPaise, m.couponPaise, m.commissionPaise, m.refundedPaise, m.chargePaise, m.earningsPaise, (await only(e)).used];
  };
  const whole = [[65_756], 63_840, 15_960, 0, 63_840, 3_192, -3_192, 0]; // the buyer's 1,916 fee and the 1,276 commission, on the host
  const x = await sold();
  assert.equal((await as(x.e.host)("POST", `/events/${x.e.id}/cancel`, { reason: "Rain all day", backPaise: 65_756, chargePaise: 3_192 })).status, 200);
  assert.deepEqual(await after(x), whole);

  const y = await sold();
  t.tick(1000); // the move comes after the order
  assert.equal((await as(y.e.host)("PATCH", `/events/${y.e.id}`, { startsAt: iso(6 * DAY), endsAt: iso(6 * DAY + HOUR) })).status, 200);
  const moved = await as(y.a)("POST", `/me/tickets/${y.bookingId}/change-refund`);
  assert.deepEqual([moved.status, moved.body], [200, { amountPaise: 65_756 }]);
  assert.deepEqual(await after(y), whole);

  const z = await sold();
  assert.equal((await as(z.a)("POST", `/me/tickets/${z.bookingId}/refund-request`, { reason: "Can't make it" })).status, 201);
  const [ask] = (await as(z.e.host)("GET", `/hosts/${z.e.hostId}/refund-requests`)).body as { id: string; amountPaise: number; paidPaise: number }[];
  assert.deepEqual([ask!.paidPaise, ask!.amountPaise], [65_756, 63_840]);
  assert.equal((await as(z.e.host)("POST", `/hosts/${z.e.hostId}/refund-requests/${ask!.id}/approve`, {})).status, 200);
  assert.deepEqual(await after(z), [[63_840], 63_840, 15_960, 0, 63_840, 0, 0, 0]);
});

test("a hackathon team of 4 takes 4 uses, and a teammate's claim none", async () => {
  const e = await publish(39_900, 5 * DAY, null, { category: "hackathons", details: { teamMin: 2, teamMax: 4 } });
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}/tickets/${e.tier}`, { team: true })).status, 200);
  await coupon(e, { uses: 5 });
  const [a, b] = [await join(), await join()];
  const team = (u: P, quantity: number, teamName: string) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity, teamName, coupon: CODE });
  const o = await team(a, 4, "Null Pointers");
  assert.deepEqual([o.status, o.body.breakdown.pricePaise, o.body.breakdown.coupon.offPaise], [201, 127_680, 31_920]);
  const { bookingId } = await pay(a, o.body);
  assert.equal((await only(e)).used, 4);
  const few = await team(b, 2, "Late Night");
  assert.deepEqual([few.body.error, few.body.left], ["couponFew", 1]);
  await t.db.update(bookings).set({ quantity: 3 }).where(eq(bookings.id, bookingId)); // as a claimed seat leaves it (claims.ts)
  assert.equal((await only(e)).used, 4);
});

test("someone already paying keeps their price when it's stopped; a new price makes a new order with the same code", async () => {
  const e = await publish();
  const k = await coupon(e);
  const [a, b] = [await join(), await join()];
  const o = (await order(a, e)).body;
  await stop(e.host, e.id, k.id);
  const again = await order(a, e);
  assert.deepEqual([again.body.orderId, again.body.breakdown.coupon], [o.orderId, { code: CODE, offPaise: 7_980, percent: 20 }]);
  assert.equal(no(await order(b, e))[1], "couponEnded");
  assert.equal((await start(e.host, e.id, k.id)).body.stopped, false);
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}/tickets/${e.tier}`, { pricePaise: 50_000 })).status, 200);
  const next = await order(a, e);
  assert.deepEqual([next.status, next.body.breakdown.pricePaise, next.body.breakdown.fullPaise, (await ordered(o.orderId)).status], [201, 40_000, 50_000, "expired"]);
  // An app from before coupons sends no code: full price, a new order, never a mix. And back again.
  const old = await full(a, e);
  assert.deepEqual([old.status, old.body.breakdown.pricePaise, old.body.breakdown.coupon, (await ordered(next.body.orderId)).status], [201, 50_000, undefined, "expired"]);
  assert.deepEqual([(await order(a, e)).body.breakdown.pricePaise, (await pay(a, old.body)).status], [40_000, "paid"]);
});

test("ten wrong codes an hour, then none is looked up; paying without one, and codes that are real, never count", async () => {
  const e = await publish();
  await coupon(e);
  const k = await coupon(e, { code: "STOPPED" });
  await stop(e.host, e.id, k.id);
  const a = await join();
  for (let i = 0; i < 12; i++) assert.equal(no(await order(a, e, 1, i % 2 ? "STOPPED" : CODE))[1], i % 2 ? "couponEnded" : undefined);
  const nine = await Promise.all(Array.from({ length: 9 }, (_, i) => order(a, e, 1, `GUESS${i}`)));
  assert.ok(nine.every((r) => r.body.error === "couponUnknown"));
  assert.equal((await order(a, e)).body.already, true);
  assert.equal((await order(a, e, 1, "x")).body.error, "couponUnknown"); // the tenth
  for (let i = 0; i < 3; i++) assert.deepEqual(no(await order(a, e)), [429, "tooManyCodes", "Too many codes. Try again in an hour."]);
  assert.equal((await full(a, e)).status, 201);
  assert.equal((await order(await join(), e)).status, 201);
  t.tick(HOUR);
  assert.equal((await order(a, e)).status, 201);
  // Many at once can't pass the limit, and real ones among them neither count nor give any back.
  const b = await join();
  const many = await Promise.all(Array.from({ length: 24 }, (_, i) => order(b, e, 1, i % 2 ? CODE : `GUESS${i}`)));
  assert.equal(many.filter((r) => r.body.error === "couponUnknown").length, 10);
  assert.equal(await t.store.get(`coupon:${b.me.id}`), "10");
  t.tick(HOUR);
  assert.deepEqual([(await order(b, e)).status < 300, await t.store.get(`coupon:${b.me.id}`)], [true, null]);
});

test("the host's rules: fixed once used, uses never below used, one code, 20 at most, words, deleting", async () => {
  const e = await publish();
  const k = await coupon(e, { code: "early", offPaise: 10_000, uses: 5 });
  assert.deepEqual({ ...k, id: "", createdAt: "" }, { id: "", code: "EARLY", percent: null, offPaise: 10_000, uses: 5, endsAt: null, tickets: null, stopped: false, used: 0, tookOffPaise: 0, locked: false, createdAt: "" });
  assert.deepEqual(no(await make(e.host, e.id, { code: "Early" })).slice(0, 2), [409, "codeTaken"]);
  for (const code of ["FUCK", "FUCK20", "20FUCK"]) assert.equal(no(await make(e.host, e.id, { code }))[1], "notAllowed");
  assert.equal(no(await make(e.host, e.id, { endsAt: iso(-HOUR) }))[1], "endInPast");
  assert.equal(no(await make(e.host, e.id, { tickets: ["0b8f6f0e-1111-4111-8111-111111111111"] }))[1], "ticketsChanged");
  const was = (await change(e.host, e.id, k.id, { code: "early25", percent: 25 })).body as TeamCoupon;
  assert.deepEqual([was.code, was.percent, was.offPaise, was.uses], ["EARLY25", 25, null, 5]);

  const a = await join();
  const o = (await order(a, e, 2, "EARLY25")).body;
  for (const b of [{ code: "OTHER" }, { percent: 30 }, { offPaise: 10_000 }]) assert.equal(no(await change(e.host, e.id, k.id, b))[1], "couponUsed");
  assert.deepEqual(no(await change(e.host, e.id, k.id, { uses: 1 })), [409, "belowUsed", "2 are already used, so it can't go below that."]);
  const same = (await change(e.host, e.id, k.id, { code: "EARLY25", percent: 25, uses: 2, endsAt: iso(DAY), tickets: [e.tier] })).body as TeamCoupon;
  assert.deepEqual([same.uses, same.tickets, same.used, same.locked], [2, [e.tier], 2, true]);
  t.tick(31 * MIN);
  assert.equal(no(await as(e.host)("DELETE", `/events/${e.id}/coupons/${k.id}`))[1], "couponUsed"); // money can still land on that order
  assert.equal((await pay(a, o)).status, "paid");

  for (let i = 0; i < 19; i++) await coupon(e, { code: `CODE${i}` });
  assert.equal(no(await make(e.host, e.id))[1], "tooManyCoupons");
  const spare = (await list(e.host, e.id)).find((x) => x.code === "CODE0")!;
  assert.equal(no(await change(e.host, e.id, spare.id, { code: "code1" }))[1], "codeTaken");
  assert.equal((await as(e.host)("DELETE", `/events/${e.id}/coupons/${spare.id}`)).status, 204);
  assert.equal((await list(e.host, e.id)).length, 19);
  assert.equal((await as(e.host)("POST", `/events/${e.id}/cancel`, { reason: "Rain all day" })).status, 200);
  assert.equal(no(await make(e.host, e.id))[1], "cancelled");
});

test("Admins and the event's lead only; the page says one works and nothing else; off, hosts can't and buyers still can", async () => {
  const e = await publish(), other = await publish();
  assert.equal("coupons" in (await page(e.slug)), false);
  const k = await coupon(e, { uses: 1 });
  const lead = await seat(e.hostId, e.host, "lead", e.id), crew = await seat(e.hostId, e.host, "crew", e.id);
  assert.deepEqual([(await list(lead, e.id))[0]!.code, (await make(lead, e.id, { code: "LEADS" })).status, (await stop(lead, e.id, k.id)).status, (await start(lead, e.id, k.id)).status], [CODE, 201, 200, 200]);
  assert.equal((await stop(lead, e.id, (await list(lead, e.id))[1]!.id)).status, 200);
  for (const u of [crew, other.host, await join()])
    for (const r of [await as(u)("GET", `/events/${e.id}/coupons`), await make(u, e.id, { code: "MINE" }), await change(u, e.id, k.id, { uses: 5 }), await stop(u, e.id, k.id), await start(u, e.id, k.id), await as(u)("DELETE", `/events/${e.id}/coupons/${k.id}`)])
      assert.equal(r.status, 404);
  assert.equal((await change(other.host, other.id, k.id, { uses: 5 })).status, 404); // another event's coupon

  const shown = await page(e.slug);
  assert.equal(shown.coupons, true);
  const a = await join();
  await pay(a, (await order(a, e)).body);
  const reads = [shown, await page(e.slug), (await t.call("GET", "/public/discover")).body, (await as(crew)("GET", `/hosts/${e.hostId}/events/${e.id}/guests`)).body, (await as(a)("GET", "/me/tickets")).body, (await as(a)("GET", "/me/payments")).body, t.notices];
  for (const r of reads) assert.doesNotMatch(JSON.stringify(r), /ROAST20|LEADS|"uses"|coupon(Id|Off)/);
  assert.equal("coupons" in reads[1], false); // used up

  assert.equal((await as(e.host)("GET", `/events/${e.id}`)).body.coupons, true);
  const off = eventsRoutes({ db: t.db, store: t.store, secret: t.secret, notify: t.notify, now: t.now });
  const ask = async (m: string, path: string, body?: object) => (await off.request(path, { method: m, headers: { "content-type": "application/json", authorization: `Bearer ${e.host.access}` }, body: body && JSON.stringify(body) })).json() as Promise<Record<string, unknown>>;
  assert.equal("coupons" in (await ask("GET", `/events/${e.id}`)), false);
  for (const r of [await ask("GET", `/events/${e.id}/coupons`), await ask("POST", `/events/${e.id}/coupons`, { code: "OFFS", percent: 5 }), await ask("POST", `/events/${e.id}/coupons/${k.id}/stop`, {})]) assert.equal(r.error, "couponsOff");
});

test("the page says one works only while its ticket is selling", async () => {
  const e = await publish(39_900, 5 * DAY, 2);
  await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Front row", pricePaise: 90_000 });
  const k = await coupon(e, { tickets: [e.tier] });
  const says = async () => (await page(e.slug)).coupons;
  const window = (salesStartAt: string | null, salesEndAt: string | null) => as(e.host)("PATCH", `/events/${e.id}/tickets/${e.tier}`, { salesStartAt, salesEndAt });
  assert.equal(await says(), true);
  await window(iso(HOUR), null);
  assert.equal(await says(), undefined);
  await window(null, iso(HOUR));
  assert.equal(await says(), true);
  t.tick(2 * HOUR);
  assert.equal(await says(), undefined);
  await window(null, null);
  assert.equal(await says(), true);
  const a = await join();
  await pay(a, (await full(a, e, 2)).body); // sold out
  assert.equal(await says(), undefined);
  await change(e.host, e.id, k.id, { tickets: null }); // Front row still sells
  assert.equal(await says(), true);
});

test("a deleted ticket type drops out; a coupon left with none stops, never every type", async () => {
  const e = await publish();
  const add = async (name: string) => (await as(e.host)("POST", `/events/${e.id}/tickets`, { name, pricePaise: 90_000 })).body.id as string;
  const [vip, front] = [await add("VIP"), await add("Front row")];
  const one = await coupon(e, { code: "VIPS", tickets: [vip] }), two = await coupon(e, { code: "BOTH", tickets: [vip, front] });
  await coupon(e);
  assert.equal((await as(e.host)("DELETE", `/events/${e.id}/tickets/${vip}`)).status, 204);
  assert.deepEqual((await list(e.host, e.id)).map((k) => [k.code, k.tickets, k.stopped]), [["BOTH", [front], false], [CODE, null, false], ["VIPS", [], true]]);
  assert.equal(no(await order(await join(), e, 1, "VIPS"))[1], "couponEnded");
  assert.equal(no(await start(e.host, e.id, one.id))[1], "noTickets");
  assert.equal((await change(e.host, e.id, one.id, { tickets: [front] })).status, 200);
  assert.equal((await start(e.host, e.id, one.id)).body.stopped, false);
  assert.equal((await change(e.host, e.id, two.id, { tickets: null })).body.tickets, null);
});

test("a series: new dates take them, their own uses, the end moved, their own tickets; later dates too; a copy takes none", async () => {
  const src = await publish();
  await coupon(src);
  const d = (await as(src.host)("POST", `/events/${src.id}/copy`)).body as { id: string };
  assert.deepEqual(await list(src.host, d.id), []);
  const e = { id: d.id, host: src.host };
  const form = new FormData();
  form.set("image", new File([(await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer()) as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${d.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${e.host.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(e.host)("PATCH", `/events/${d.id}`, { startsAt: iso(5 * DAY), endsAt: iso(5 * DAY + HOUR) })).status, 200);
  const vip = (await as(e.host)("POST", `/events/${d.id}/tickets`, { name: "VIP", pricePaise: 90_000 })).body.id as string;
  const ends = iso(4 * DAY);
  await coupon(e, { uses: 1, tickets: [vip], endsAt: ends });
  const off = await coupon(e, { code: "STOPPED" });
  await stop(e.host, d.id, off.id);
  assert.equal((await as(e.host)("PUT", `/events/${d.id}/repeat`, { every: "week", count: 4 })).status, 200);
  assert.equal((await as(e.host)("POST", `/events/${d.id}/publish`)).status, 200);
  const [{ seriesId }] = (await t.db.select().from(events).where(eq(events.id, d.id))) as [typeof events.$inferSelect];
  const dates = await t.db.select().from(events).where(eq(events.seriesId, seriesId!)).orderBy(events.seriesIndex);
  assert.equal(dates.length, 4);
  const vips = await Promise.all(dates.map(async (x) => ((await as(e.host)("GET", `/events/${x.id}/tickets`)).body as { id: string; name: string }[]).find((k) => k.name === "VIP")!.id));
  const all = () => Promise.all(dates.map((x) => list(e.host, x.id)));
  assert.deepEqual((await all()).slice(1).map((l) => l.map((k) => [k.code, k.uses, k.tickets, k.endsAt])), [1, 2, 3].map((i) => [[CODE, 1, [vips[i]], new Date(Date.parse(ends) + i * 7 * DAY).toISOString()]]));

  const at = (i: number) => ({ id: dates[i]!.id, tier: vips[i]!, host: e.host }) as E;
  assert.deepEqual([(await order(await join(), at(0))).status, (await order(await join(), at(1))).status, no(await order(await join(), at(1)))[1]], [201, 201, "couponUsedUp"]);

  // Made from the second date on, its end moved with each; a date without the ticket gets none.
  assert.equal((await as(e.host)("PATCH", `/events/${dates[2]!.id}/tickets/${vips[2]}`, { name: "Front row" })).status, 200);
  await coupon(at(1), { code: "LATER", tickets: [vips[1]!], endsAt: iso(11 * DAY), later: true });
  const has = async (code: string) => (await all()).map((l) => l.filter((k) => k.code === code).map((k) => [k.tickets?.[0], k.stopped]));
  assert.deepEqual(await has("LATER"), [[], [[vips[1], false]], [], [[vips[3], false]]]);
  const day = (await list(e.host, dates[3]!.id)).find((k) => k.code === "LATER")!.endsAt!;
  assert.equal(Date.parse(day), Date.parse((await list(e.host, dates[1]!.id)).find((k) => k.code === "LATER")!.endsAt!) + 14 * DAY);
  // One date has the code: none is made, and the day is named.
  const clash = await make(e.host, d.id, { code: "LATER", later: true });
  assert.deepEqual([clash.body.error, (await has("LATER"))[0]], ["codeTaken", []]);
  assert.match(clash.body.message, /^\w{3}, \d+ \w+: You already have LATER/);
  // A lead of one date can't reach the others.
  const lead = await seat(src.hostId, e.host, "lead", d.id);
  assert.deepEqual([(await make(lead, d.id, { code: "LEADS", later: true })).status, (await make(lead, d.id, { code: "LEADS" })).status], [404, 201]);

  // Each date has its own 5 free ones.
  await coupon(at(0), { code: "GUEST", percent: 100, later: true });
  const guest = async (i: number, quantity: number) => (await book(await join(), at(i), quantity, "GUEST")).status;
  assert.deepEqual([await guest(0, 5), await guest(0, 1), await guest(1, 4), await guest(3, 5)], [201, 409, 201, 201]);

  const mid = (await list(e.host, dates[2]!.id)).find((k) => k.code === CODE)!;
  assert.equal((await stop(e.host, dates[2]!.id, mid.id, true)).body.stopped, true);
  assert.deepEqual((await has(CODE)).map((l) => l[0]![1]), [false, false, true, true]);
});

test("free by a code: /pay says so with the sums and writes nothing, /book books it, and money late on the old order goes back whole", async () => {
  const s = await staff();
  for (const [included, k] of [[false, { percent: 100 }], [true, { percent: undefined, offPaise: 39_900 }], [false, { percent: undefined, offPaise: 50_000 }]] as const) {
    const e = await publish();
    await t.db.update(hosts).set({ feeIncluded: included }).where(eq(hosts.id, e.hostId));
    assert.equal((await page(e.slug)).coupons, undefined);
    await free(e, k);
    assert.equal((await page(e.slug)).coupons, true);
    const a = await join();
    const was = (await full(a, e, 2)).body;
    const orders = rzState.orders;
    const r = await order(a, e, 2, "guest");
    assert.deepEqual([r.status, r.body], [200, { free: true, breakdown: { pricePaise: 0, feePaise: 0, feeIncluded: included, amountPaise: 0, fullPaise: 79_800, coupon: { code: GUEST, offPaise: 79_800, percent: k.percent ?? null } } }]);
    assert.deepEqual([rzState.orders, (await ordered(was.orderId)).status, await mineOf(a), (await only(e)).used], [orders, "created", [], 0]);

    const tk = await book(a, e, 2, "guest");
    assert.equal(tk.status, 201, JSON.stringify(tk.body));
    assert.deepEqual([tk.body.ticketType.pricePaise, tk.body.paid, tk.body.refundAsk, tk.body.claimable, tk.body.quantity], [0, null, null, 1, 2]);
    assert.doesNotMatch(JSON.stringify([tk.body, (await t.call("POST", "/public/ticket", { link: tk.body.link })).body]), /GUEST|coupon(Id|Off)/);
    assert.deepEqual([(await ordered(was.orderId)).status, (await book(a, e, 2)).body.error], ["expired", "booked"]);
    const late = await pay(a, was);
    assert.deepEqual([late.status, late.bookingId, late.reason, await mineOf(a)], ["refundPending", null, "booked", [["confirmed", 2, true]]]);
    assert.deepEqual((await t.db.select().from(refunds).where(eq(refunds.paymentId, (await ordered(was.orderId)).id))).map((x) => x.amountPaise), [was.amountPaise]);

    const now = await only(e);
    assert.deepEqual([now.used, now.tookOffPaise, now.locked], [2, 79_800, true]);
    const m = (await as(e.host)("GET", `/events/${e.id}/money`)).body as EventMoney;
    assert.deepEqual([m.salesPaise, m.earningsPaise, "couponPaise" in m], [0, 0, false]);
    const [hq] = (await as(s)("GET", `/galaxy/bookings?event=${e.id}`)).body;
    assert.deepEqual([hq.pricePaise, hq.payment, hq.couponCode], [0, null, GUEST]);
  }
});

test("money on the old order around a free booking: refunded whole while they hold it, a paid ticket once they've cancelled it", async () => {
  const e = await publish();
  await free(e);
  const a = await join();
  const was = (await full(a, e)).body;
  await failed(was.orderId); // a failed try can still be paid
  const tk = (await book(a, e)).body as Ticket;
  assert.deepEqual([(await pay(a, was)).reason, await mineOf(a)], ["booked", [["confirmed", 1, true]]]);

  const b = await join();
  const old = (await full(b, e)).body;
  const freed = (await book(b, e)).body as Ticket;
  assert.equal((await as(b)("POST", `/me/tickets/${freed.id}/cancel`)).status, 200);
  assert.equal((await pay(b, old)).status, "paid");
  assert.deepEqual((await mineOf(b)).filter(([s]) => s === "confirmed"), [["confirmed", 1, false]]);
  assert.equal(tk.ticketType.pricePaise, 0);
});

test("a ticket type removed while its order is being made: 409, nothing written", async () => {
  const e = await publish();
  await coupon(e);
  const vip = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "VIP", pricePaise: 90_000 })).body.id as string;
  const a = await join();
  rzState.ordering = async () => assert.equal((await as(e.host)("DELETE", `/events/${e.id}/tickets/${vip}`)).status, 204);
  assert.deepEqual(no(await order(a, e, 1, CODE, vip)).slice(0, 2), [409, "changed"]);
  assert.equal((await t.db.select().from(payments).where(eq(payments.userId, a.me.id))).length, 0);
});

test("booking free: refused without a code, with one that leaves something to pay, on a free type, and as /pay refuses a code", async () => {
  const e = await publish(), none = await publish(0);
  const front = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Front row", pricePaise: 90_000 })).body.id as string;
  await free(e, { percent: undefined, offPaise: 40_000, uses: 3 });
  await coupon(e);
  await coupon(e, { code: "FRONT", percent: 100, tickets: [front] });
  await coupon(e, { code: "ENDS", percent: 100, endsAt: iso(HOUR) });
  await free(none);
  t.tick(2 * HOUR);
  const a = await join();
  // An app from before coupons.
  assert.deepEqual(no(await as(a)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 1 })), [409, "paidLater", "Paying in the app is coming soon."]);
  assert.equal(no(await full(a, none))[1], "free");
  assert.equal("coupons" in (await page(none.slug)), false);
  assert.deepEqual(no(await book(a, none)).slice(0, 2), [400, "free"]);
  assert.equal((await as(a)("POST", `/events/${none.id}/book`, { ticketTypeId: none.tier, quantity: 1 })).status, 201);
  const says = async (code: string, more: object = {}, quantity = 1) => no(await book(a, e, quantity, code, more))[1];
  assert.deepEqual([await says(CODE), await says("ENDS"), await says("FRONT"), await says(GUEST, {}, 4)], ["couponPays", "couponEnded", "couponNotFor", "couponFew"]);
  // The amount covers General and not Front row.
  assert.deepEqual([await says(GUEST, { ticketTypeId: front }), (await order(a, e, 1, GUEST, front)).body.breakdown.pricePaise], ["couponPays", 50_000]);
  const q = "0b8f6f0e-1111-4111-8111-111111111111";
  await t.db.update(events).set({ questions: [{ id: q, kind: "text", ask: "T-shirt size", must: true, tickets: null }] }).where(eq(events.id, e.id));
  assert.equal(await says(GUEST, { answers: [] }), "answers");
  const ok = await book(a, e, 1, GUEST, { answers: [{ q, answer: "L" }] });
  assert.deepEqual([ok.status, ok.body.answers.length], [201, 1]);
  // The ten wrong codes are one count over both.
  const b = await join();
  for (let i = 0; i < 10; i++) assert.equal(no(await (i % 2 ? book(b, e, 1, `GUESS${i}`) : order(b, e, 1, `GUESS${i}`)))[1], "couponUnknown");
  assert.deepEqual([no(await book(b, e)), no(await order(b, e))[1]], [[429, "tooManyCodes", "Too many codes. Try again in an hour."], "tooManyCodes"]);
});

test("five free tickets an event, over all its codes: told how many are left, and two codes at once never pass it", async () => {
  const e = await publish();
  await free(e);
  await free(e, { code: "FRIENDS", percent: undefined, offPaise: 39_900 });
  const a = await join(), b = await join();
  const first = (await book(a, e, 3)).body as Ticket;
  for (const r of [await book(b, e, 3, "FRIENDS"), await order(b, e, 3, "FRIENDS")]) assert.deepEqual([...no(r), r.body.left], [409, "couponFreeFew", "Only 2 free tickets left at this event.", 2]);
  assert.equal((await book(b, e, 2, "FRIENDS")).status, 201);
  assert.deepEqual(no(await book(await join(), e)), [409, "couponFreeFew", "This event's free tickets are gone."]);
  assert.equal((await page(e.slug)).coupons, undefined);
  assert.equal((await as(a)("POST", `/me/tickets/${first.id}/cancel`)).status, 200);
  assert.deepEqual([(await page(e.slug)).coupons, (await list(e.host, e.id)).map((k) => k.used)], [true, [2, 0]]);
  assert.equal((await book(a, e, 2)).status, 201);
  // On two ticket types, so it isn't their lock that keeps the count.
  const front = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Front row", pricePaise: 39_900 })).body.id as string;
  for (let round = 0; round < 8; round++) {
    const two = [await join(), await join(), await join()];
    const got = await Promise.all(two.map((u, i) => book(u, e, 1, i % 2 ? GUEST : "FRIENDS", i % 2 ? {} : { ticketTypeId: front })));
    assert.deepEqual(got.map((r) => r.status).sort(), [201, 409, 409], `round ${round}`);
    const won = got.find((r) => r.status === 201)!.body.id as string;
    assert.equal((await as(two[got.findIndex((r) => r.status === 201)]!)("POST", `/me/tickets/${won}/cancel`)).status, 200);
  }
});

test("the last use: a free booking and a paid order at once, and one while the other's order is being made", async () => {
  t.tick(HOUR); // sign-ups are counted by the hour
  const e = await publish();
  const front = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Front row", pricePaise: 90_000 })).body.id as string;
  const k = await free(e, { percent: undefined, offPaise: 40_000, uses: 1 });
  const x = await join(), y = await join();
  rzState.ordering = () => book(x, e);
  assert.deepEqual([no(await order(y, e, 1, GUEST, front))[1], (await only(e)).used], ["couponUsedUp", 1]);
  for (let round = 0; round < 40; round++) {
    const a = await join(), b = await join();
    assert.equal((await change(e.host, e.id, k.id, { uses: (await only(e)).used + 1 })).status, 200);
    let f: Promise<{ status: number; body: { id: string } }> | undefined;
    rzState.ordering = async () => {
      f = book(a, e);
      await new Promise((r) => setTimeout(r, round % 10));
    };
    const o = await order(b, e, 1, GUEST, front);
    const r = await f!;
    assert.deepEqual([o.status, r.status].sort(), [201, 409], `round ${round}: ${o.status} ${r.status}`);
    if (r.status === 201) assert.equal((await as(a)("POST", `/me/tickets/${r.body.id}/cancel`)).status, 200);
  }
});

test("orders and free bookings on the same ticket type at once: neither deadlocks", async () => {
  t.tick(HOUR); // sign-ups are counted by the hour
  const e = await publish();
  await free(e);
  await coupon(e);
  for (let round = 0; round < 30; round++) {
    const a = await join(), b = await join();
    let f: Promise<{ status: number; body: { id: string } }> | undefined;
    rzState.ordering = async () => {
      f = book(a, e);
      await new Promise((r) => setTimeout(r, round % 10));
    };
    const o = await order(b, e);
    const r = await f!;
    assert.deepEqual([o.status, r.status], [201, 201], `round ${round}`);
    assert.equal((await as(a)("POST", `/me/tickets/${r.body.id}/cancel`)).status, 200);
  }
});

test("a free one goes by a free ticket's rules, but isn't passed on whole; its uses follow a claimed seat", async () => {
  t.tick(HOUR); // sign-ups are counted by the hour
  const e = await publish();
  await free(e, { uses: 5 });
  const a = await join(), b = await join(), c = await join();
  const one = (await book(a, e)).body as Ticket;
  assert.equal(one.claimable, 0);
  assert.deepEqual(no(await as(a)("POST", `/me/tickets/${one.id}/claim-link`)), [409, "notFree", "A ticket from a code can't be passed on."]);
  assert.equal(no(await as(a)("POST", `/me/tickets/${one.id}/refund-request`, { reason: "Can't make it" }))[1], "notPaid");
  const back = await as(a)("POST", `/me/tickets/${one.id}/cancel`);
  assert.deepEqual([back.status, back.body.status, (await only(e)).used, (await only(e)).tookOffPaise, (await only(e)).locked], [200, "cancelled", 0, 0, true]);

  const uses = async () => [(await only(e)).used, (await book(await join(), e, 5)).body.left];
  const tk = (await book(a, e, 3)).body as Ticket;
  assert.deepEqual(await uses(), [3, 2]);
  const claim = async (u: P) => (await as(u)("POST", "/me/claims", { link: (await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.claimLink })).body as Ticket;
  const seat1 = await claim(b), seat2 = await claim(c);
  assert.deepEqual([seat1.ticketType.pricePaise, seat1.claimable, await mineOf(b), await uses()], [0, 0, [["confirmed", 1, true]], [3, 2]]);
  assert.equal(no(await as(b)("POST", `/me/tickets/${seat1.id}/claim-link`))[1], "notFree");
  assert.equal(((await as(a)("GET", `/me/tickets/${tk.id}`)).body as Ticket).claimable, 0); // their own last seat
  assert.equal((await as(a)("POST", `/me/tickets/${tk.id}/claims/${seat1.id}/take-back`)).status, 200);
  assert.deepEqual([(await mineOf(a)).find(([s]) => s === "confirmed"), await uses()], [["confirmed", 2, true], [3, 2]]);
  // The booker goes: the friend keeps their seat and its use, then can cancel it themselves.
  assert.equal((await as(a)("POST", `/me/tickets/${tk.id}/cancel`)).status, 200);
  assert.deepEqual([await mineOf(c), await uses()], [[["confirmed", 1, true]], [1, 4]]);
  assert.equal((await as(c)("POST", `/me/tickets/${seat2.id}/cancel`)).status, 200);
  assert.equal((await only(e)).used, 0);
  // A claimed seat handed back goes to the booking it came off.
  const again = (await book(a, e, 2)).body as Ticket;
  const link = (await as(a)("POST", `/me/tickets/${again.id}/claim-link`)).body.claimLink;
  const seat3 = (await as(b)("POST", "/me/claims", { link })).body as Ticket;
  assert.equal((await as(b)("POST", `/me/tickets/${seat3.id}/cancel`)).status, 200);
  assert.deepEqual([(await mineOf(a)).find(([s]) => s === "confirmed"), await uses()], [["confirmed", 2, true], [2, 3]]);
});

test("a hackathon team and a fest's names, free by a code", async () => {
  const e = await publish(39_900, 5 * DAY, null, { category: "hackathons", details: { teamMin: 2, teamMax: 4 } });
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}/tickets/${e.tier}`, { team: true })).status, 200);
  await free(e);
  const a = await join(), b = await join();
  assert.equal(no(await book(a, e, 4))[1], "teamName");
  const tk = (await book(a, e, 4, GUEST, { teamName: "Null Pointers" })).body as Ticket;
  assert.equal(no(await book(b, e, 2, GUEST, { teamName: "null pointers" }))[1], "teamTaken");
  const link = (await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.claimLink;
  assert.equal((await as(b)("POST", "/me/claims", { link })).status, 201);
  assert.deepEqual([await mineOf(b), (await only(e)).used], [[["confirmed", 1, true]], 4]);
  assert.equal((await as(a)("POST", `/me/tickets/${tk.id}/cancel`)).status, 200); // the team goes with its lead
  assert.equal((await only(e)).used, 0);

  const f = await publish(39_900, 5 * DAY, null, { category: "fests" });
  await free(f);
  const g = (await book(a, f, 3, GUEST, { names: ["Riya", "Dev"] })).body as Ticket;
  assert.deepEqual(g.names, ["Riya", "Dev"]);
  assert.equal((await as(a)("PUT", `/me/tickets/${g.id}/names`, { names: ["Riya"] })).status, 200);
  assert.equal((await only(f)).used, 2);
});

test("a host's cancel, a moved date and a deleted account: as a free booking goes, with no refund and no lock on the event", async () => {
  const e = await publish(), f = await publish();
  await free(e);
  await free(f);
  const a = await join(), b = await join();
  const tk = (await book(a, e, 2)).body as Ticket;
  await book(b, e);
  await book(b, f);
  // No money on it, so the end can come earlier, where an order would hold it.
  t.tick(1000);
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { endsAt: iso(5 * DAY + HOUR) })).status, 200);
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { startsAt: iso(6 * DAY), endsAt: iso(6 * DAY + HOUR) })).status, 200);
  const moved = (await as(a)("GET", `/me/tickets/${tk.id}`)).body as Ticket;
  assert.deepEqual([moved.status, moved.changeRefund, no(await as(a)("POST", `/me/tickets/${tk.id}/change-refund`))[1]], ["confirmed", null, "notPaid"]);
  // B's account goes: both of theirs do too.
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now()) }).where(eq(users.id, b.me.id));
  t.tick(1000);
  await runDeletions(t.db, t.notify, t.now());
  assert.deepEqual([await mineOf(b), (await only(e)).used, (await only(f)).used], [[["cancelled", 1, true], ["cancelled", 1, true]], 2, 0]);
  assert.equal((await as(e.host)("POST", `/events/${e.id}/cancel`, { reason: "Rain all day", backPaise: 0, chargePaise: 0 })).status, 200);
  assert.deepEqual([(await mineOf(a))[0]![0], (await only(e)).used], ["cancelledByHost", 0]);
  assert.equal((await t.db.select().from(payments).where(eq(payments.eventId, e.id))).length, 0);
  assert.equal(((await as(e.host)("GET", `/events/${e.id}/money`)).body as EventMoney).earningsPaise, 0);
});
