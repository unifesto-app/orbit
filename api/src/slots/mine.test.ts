import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { feeTerms, type SlotTicket } from "@orbit/contract";
import { hosts, inboxItems, payments, refunds, stationClaims, stations } from "../db/schema.ts";
import { razorpay } from "../payments/razorpay.ts";
import { testApp } from "../testkit.ts";

// A player's own slots (mine.ts), against a real database, each cancel rule beside the cancel route's own answer.
// Razorpay is a fake that takes every refund.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR, IST = 330 * MIN;
const fetch = (async (url: string | URL, init?: RequestInit) => {
  const id = new URL(String(url)).pathname.split("/")[3];
  const b = init?.body ? JSON.parse(String(init.body)) : null;
  return new Response(JSON.stringify(b ? { id: `rfnd_${randomUUID()}`, payment_id: id, amount: b.amount, status: "pending", receipt: b.receipt, notes: b.notes } : { items: [] }), { headers: { "content-type": "application/json" } });
}) as typeof globalThis.fetch;

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: razorpay({ keyId: "k", keySecret: "s", webhookSecret: "w", fetch }) })));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
type P = { access: string; refresh: string; me: { id: string } };
const join = async (): Promise<P> => {
  const p = `8${String(6_000_000 + ++n * 13).padStart(9, "0")}`;
  t.tick(30_000);
  await t.call("POST", "/auth/code", { to: p });
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device })).body;
};
// An access token lasts 15 minutes and the clock moves by hours: renewed on a 401.
const as = async (u: P, m: string, path: string, body?: unknown) => {
  const r = await t.call(m, path, body, u.access);
  if (r.status !== 401) return r;
  Object.assign(u, (await t.call("POST", "/auth/refresh", { refresh: u.refresh })).body);
  return t.call(m, path, body, u.access);
};
const one = (u: P, id: string) => as(u, "GET", `/me/slots/${id}`);
const list = async (u: P) => {
  const r = await as(u, "GET", "/me/slots");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as SlotTicket[];
};
const at = () => new Date(t.now());

// A venue open 11 AM to 2 AM with 4 PCs, the clock at the next 6:20 PM India time, and a held hour from 9 PM. The
// cut-off is the API's default, 2 hours: 7 PM.
const world = async (pricePaise = 0, count = 3) => {
  t.tick(((66_000_000 - ((t.now() + IST) % DAY)) + DAY) % DAY);
  const start = t.now() + 160 * MIN;
  const admin = await join(), me = await join();
  const h = (await as(admin, "POST", "/hosts", { name: `Slot Club ${n}`, kind: "venue", city: "Hyderabad" })).body.id as string;
  const venue = { address: "1 Road", area: "Madhapur", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week: Array(7).fill([11, 26]) };
  assert.equal((await as(admin, "PUT", `/venues/${h}`, venue)).status, 201);
  const s = (await as(admin, "POST", `/venues/${h}/stations`, { name: "Gaming PC", unit: "PC", count: 4, pricePaise, tile: "gaming" })).body.id as string;
  const hold = async (u: P, from = start) => {
    const r = await as(u, "POST", `/venues/${h}/holds`, { stationId: s, start: new Date(from).toISOString(), hours: 1, count });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };
  const free = async (u: P, from = start) => {
    const id = await hold(u, from);
    assert.equal((await as(u, "POST", `/venues/${h}/holds/${id}/confirm`)).status, 200);
    return id;
  };
  const cancel = (u: P, id: string) => as(u, "POST", `/venues/${h}/holds/${id}/cancel`);
  return { admin, me, h, s, start, hold, free, cancel };
};
// The hold as settle leaves it once its money lands.
const paid = async (w: Awaited<ReturnType<typeof world>>, included = false) => {
  const id = await w.hold(w.me);
  const { quantity, ...terms } = feeTerms(150000, 1, "3+2", included);
  await t.db.update(stationClaims).set({ status: "paid", holdEndsAt: null, qr: randomUUID(), code: String(++n).padStart(8, "2") }).where(eq(stationClaims.id, id));
  const [p] = await t.db.insert(payments).values({
    kind: "slot", userId: w.me.me.id, hostId: w.h, claimId: id, slotBooked: true, quantity, ...terms,
    razorpayOrderId: `order_${id}`, razorpayPaymentId: `pay_${id}`, status: "paid", createdAt: at(), updatedAt: at(),
  }).returning();
  return { id, p: p! };
};

test("a booked slot: the list and one of them, with its ticket; nobody else's, and signed out nothing", async () => {
  const w = await world();
  const other = await join();
  const id = await w.free(w.me);
  const r = await one(w.me, id);
  assert.equal(r.status, 200);
  const x = r.body as SlotTicket;
  const [row] = await t.db.select().from(stationClaims).where(eq(stationClaims.id, id));
  assert.deepEqual(x, {
    id, venue: x.venue, area: "Madhapur", address: "1 Road", lat: 17.4, lng: 78.4, station: { name: "Gaming PC", unit: "PC", whole: false },
    start: new Date(w.start).toISOString(), end: new Date(w.start + HOUR).toISOString(), count: 3, status: "paid", noShow: false,
    qr: row!.qr, code: row!.code, admitted: 0, checkedInAt: null, paid: null, refundPaise: 0, cancel: { until: new Date(w.start).toISOString(), backPaise: 0 },
  } satisfies SlotTicket);
  assert.ok(x.qr && x.code);
  assert.deepEqual(Object.keys(x.venue).sort(), ["city", "id", "kind", "logo", "name", "slug", "verified"]);
  assert.deepEqual(await list(w.me), [x]);

  // Someone else's, the venue's own Admin's too, reads as one that isn't there.
  const none = await one(w.me, randomUUID());
  assert.equal(none.status, 404);
  for (const u of [other, w.admin]) {
    assert.deepEqual(await one(u, id), none);
    assert.deepEqual(await list(u), []);
  }
  assert.deepEqual(await one(w.me, "nope"), none);
  assert.equal((await t.call("GET", "/me/slots")).status, 401);
  assert.equal((await t.call("GET", `/me/slots/${id}`)).status, 401);

  // It's booked, whatever becomes of the venue or the station.
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, w.h));
  await t.db.update(stations).set({ archivedAt: at() }).where(eq(stations.id, w.s));
  assert.equal((await list(w.me)).length, 1);
  assert.equal((await one(w.me, id)).body.qr, x.qr);
});

test("soonest first, until each ends; holds live, let go and lapsed, walk-ins and blocks are nothing", async () => {
  const w = await world();
  const late = await w.free(w.me, w.start + 2 * HOUR);
  const soon = await w.free(w.me);
  const held = await w.hold(w.me, w.start + 4 * HOUR);
  const mine = async () => (await list(w.me)).map((x) => x.id);
  assert.deepEqual(await mine(), [soon, late]);
  assert.equal((await one(w.me, held)).status, 404);
  assert.equal((await as(w.me, "DELETE", `/venues/${w.h}/holds/${held}`)).status, 204);
  assert.equal((await one(w.me, held)).status, 404);
  const [lapsed, walkin, block] = await t.db.insert(stationClaims).values([
    { stationId: w.s, kind: "booking", status: "held", count: 1, holdEndsAt: new Date(t.now() - MIN), startsAt: new Date(w.start), endsAt: new Date(w.start + HOUR), userId: w.me.me.id },
    { stationId: w.s, kind: "walkin", status: "checked_in", count: 1, startsAt: at(), endsAt: new Date(w.start), userId: w.me.me.id },
    { stationId: w.s, kind: "block", status: "paid", count: 1, startsAt: at(), endsAt: new Date(w.start), userId: w.me.me.id },
  ]).returning();
  for (const x of [lapsed, walkin, block]) assert.equal((await one(w.me, x!.id)).status, 404);
  assert.deepEqual(await mine(), [soon, late]);
  t.tick(w.start + HOUR - 1 - t.now());
  assert.deepEqual(await mine(), [soon, late]);
  t.tick(1);
  assert.deepEqual(await mine(), [late]);
  assert.equal((await one(w.me, soon)).status, 200); // over, but still theirs to look at
});

test("paid: what the ticket says of cancelling is what the route does, before the cut-off and at it", async () => {
  for (const included of [false, true]) {
    const w = await world(50000);
    const { id, p } = await paid(w, included);
    const cut = w.start - 2 * HOUR;
    t.tick(cut - 1 - t.now());
    const x = (await one(w.me, id)).body as SlotTicket;
    assert.deepEqual(x.paid, { amountPaise: p.amountPaise, feePaise: p.buyerFeePaise });
    assert.equal(x.cancel!.until, new Date(cut).toISOString());
    const r = await w.cancel(w.me, id);
    assert.deepEqual([r.status, r.body.refundPaise], [200, x.cancel!.backPaise], JSON.stringify(r.body));
    const after = (await one(w.me, id)).body as SlotTicket;
    assert.deepEqual([after.status, after.noShow, after.qr, after.code, after.cancel, after.refundPaise], ["refunded", false, null, null, null, x.cancel!.backPaise]);
    assert.deepEqual(after.paid, x.paid);
    assert.deepEqual(await list(w.me), []);
  }
  // At the cut-off: refused, and the ticket still says when it was. From the start, nothing to say.
  const w = await world(50000);
  const { id, p } = await paid(w);
  // Another payment on the same slot, refunded whole as it came too late: never this ticket's money.
  const { id: _i, ...again } = p;
  const [second] = await t.db.insert(payments).values({ ...again, slotBooked: false, status: "refunded", razorpayOrderId: `o2_${id}`, razorpayPaymentId: `p2_${id}` }).returning();
  await t.db.insert(refunds).values({ paymentId: second!.id, razorpayPaymentId: `p2_${id}`, amountPaise: p.amountPaise, reason: "Paid twice", kind: "auto", createdAt: at(), updatedAt: at() });
  // And a part of its own staff gave back: less is left to give, on both sides.
  await t.db.insert(refunds).values({ paymentId: p.id, razorpayPaymentId: p.razorpayPaymentId!, amountPaise: 100000, reason: "Lag", kind: "staff", createdAt: at(), updatedAt: at() });
  t.tick(w.start - 2 * HOUR - t.now());
  const x = (await one(w.me, id)).body as SlotTicket;
  assert.deepEqual([x.cancel, x.refundPaise], [{ until: at().toISOString(), backPaise: p.amountPaise - 100000 }, 100000]);
  assert.equal((await list(w.me)).length, 1);
  assert.equal((await w.cancel(w.me, id)).body.error, "pastCutoff");
  t.tick(2 * HOUR);
  assert.equal((await one(w.me, id)).body.cancel, null);
  assert.equal((await w.cancel(w.me, id)).body.error, "cantCancel");
});

test("₹0: cancelled till the start, and a cancel isn't a no-show; the desk's release is, and checked in can't be cancelled", async () => {
  const w = await world();
  const id = await w.free(w.me);
  t.tick(w.start - 1 - t.now()); // long past the paid cut-off
  assert.deepEqual((await one(w.me, id)).body.cancel, { until: new Date(w.start).toISOString(), backPaise: 0 });
  assert.equal((await w.cancel(w.me, id)).status, 200);
  const gone = (await one(w.me, id)).body as SlotTicket;
  assert.deepEqual([gone.status, gone.noShow, gone.qr, gone.code, gone.cancel, gone.paid, gone.refundPaise], ["released", false, null, null, null, null, 0]);
  assert.deepEqual(await list(w.me), []);

  const w2 = await world();
  const missed = await w2.free(w2.me);
  const came = await w2.free(w2.me, w2.start + HOUR);
  t.tick(w2.start + 20 * MIN - t.now());
  assert.equal((await as(w2.admin, "POST", `/venues/${w2.h}/claims/${missed}/release`)).status, 200);
  const let_go = (await one(w2.me, missed)).body as SlotTicket;
  assert.deepEqual([let_go.status, let_go.noShow, let_go.qr, let_go.code], ["released", true, null, null]);
  t.tick(35 * MIN);
  const r = await as(w2.admin, "POST", `/venues/${w2.h}/claims/${came}/admit`, { total: 2 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const x = (await list(w2.me))[0]!;
  assert.deepEqual([x.id, x.status, x.admitted, x.checkedInAt, x.cancel], [came, "checked_in", 2, at().toISOString(), null]);
  assert.ok(x.qr);
  assert.equal((await w2.cancel(w2.me, came)).body.error, "cantCancel");

  // Booked free after an order was made on it (the price dropped meanwhile): the route doesn't take it, so nor is it offered.
  const w3 = await world();
  const odd = await w3.free(w3.me);
  const { quantity, ...terms } = feeTerms(50000, 1, "3+2", false);
  await t.db.insert(payments).values({ kind: "slot", userId: w3.me.me.id, hostId: w3.h, claimId: odd, quantity, ...terms, razorpayOrderId: `order_${odd}`, status: "expired", createdAt: at(), updatedAt: at() });
  assert.deepEqual([(await one(w3.me, odd)).body.cancel, (await one(w3.me, odd)).body.paid], [null, null]);
  assert.equal((await w3.cancel(w3.me, odd)).body.error, "cantCancel");

  // Both messages open the ticket.
  const told = await t.db.select().from(inboxItems).where(eq(inboxItems.userId, w2.me.me.id));
  const opens = (kind: string) => told.filter((i) => i.kind === kind).map((i) => (i.opens as { slot?: string }).slot).sort();
  assert.deepEqual(opens("slotConfirmed"), [missed, came].sort());
  assert.deepEqual(told.find((i) => i.kind === "slotReleased")!.opens, { to: "slotTicket", slot: missed, host: w2.h });
});

test("the ticket's QR and its code are each what the counter's scan takes, exactly as sent", async () => {
  for (const by of ["qr", "code"] as const) {
    const w = await world();
    const id = await w.free(w.me);
    t.tick(w.start - t.now());
    const x = (await one(w.me, id)).body as SlotTicket;
    assert.match(x.qr!, /^[A-Za-z0-9_-]{32}$/); // the token alone: no link, no prefix
    const r = await as(w.admin, "POST", `/venues/${w.h}/check-in/scan`, { text: x[by] });
    assert.deepEqual([r.status, r.body.result, r.body.claim?.id], [200, "ask", id], JSON.stringify(r.body)); // 3 PCs: how many are here
  }
  // A pitch or a single seat is in on the scan, and the ticket says so.
  const w = await world(0, 1);
  const id = await w.free(w.me);
  t.tick(w.start - t.now());
  const { qr } = (await one(w.me, id)).body as SlotTicket;
  assert.equal((await as(w.admin, "POST", `/venues/${w.h}/check-in/scan`, { text: qr })).body.result, "in");
  const x = (await one(w.me, id)).body as SlotTicket;
  assert.deepEqual([x.status, x.admitted, x.qr, x.cancel], ["checked_in", 1, qr, null]);
});

test("a slot whose payment staff gave back whole reads as cancelled: no QR, not a no-show, off the list", async () => {
  const w = await world(150000);
  const { id, p } = await paid(w);
  // As POST /galaxy/money/payments/:id/refund leaves them.
  await t.db.update(payments).set({ status: "refundPending" }).where(eq(payments.id, p.id));
  await t.db.update(stationClaims).set({ status: "refunded" }).where(eq(stationClaims.id, id));
  await t.db.insert(refunds).values({ paymentId: p.id, razorpayPaymentId: p.razorpayPaymentId!, amountPaise: p.amountPaise, reason: "Flooded", kind: "staff", createdAt: at(), updatedAt: at() });
  const x = (await one(w.me, id)).body as SlotTicket;
  assert.deepEqual([x.status, x.noShow, x.qr, x.code, x.cancel, x.refundPaise], ["refunded", false, null, null, null, p.amountPaise]);
  assert.deepEqual(await list(w.me), []);
});
