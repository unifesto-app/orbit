import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { type ClaimOffer, oldEnough, type StaffBooking, type Ticket } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { testApp } from "./testkit.ts";
import { bookings, events, payments, staffGrants, users } from "./db/schema.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";

// Claim links and passing a ticket on (APP16). Razorpay is a fake fetch, as in events/change.test.ts.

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
const publish = async (pricePaise = 0, startIn = 5 * DAY, quantity: number | null = null) => {
  const u = await join("Hosty Host");
  const hostId = ((await as(u)("POST", "/hosts", { name: `Claim Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(startIn), endsAt: iso(startIn + 2 * HOUR), place })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise, quantity });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, slug: e.slug, hostId, host: u, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;
let pn = 0;
const book = async (u: P, e: E, quantity = 1) => {
  const r = await as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as Ticket;
};
const buy = async (u: P, e: E, quantity: number) => {
  const o = (await as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity })).body as { orderId: string; amountPaise: number };
  const paid = { id: `pay_c${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  const v = await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) });
  assert.equal(v.body.status, "paid");
  return get(u, v.body.bookingId);
};
const get = async (u: P, id: string) => (await as(u)("GET", `/me/tickets/${id}`)).body as Ticket;
const share = async (u: P, id: string) => {
  const r = await as(u)("POST", `/me/tickets/${id}/claim-link`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.claimLink, /^[A-Za-z0-9_-]{32}$/);
  return r.body.claimLink as string;
};
const claim = (u: P, link: string) => as(u)("POST", "/me/claims", { link });
const take = async (u: P, link: string) => {
  const r = await claim(u, link);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as Ticket;
};
const admit = (e: E, id: string, total = 1) => as(e.host)("POST", `/hosts/${e.hostId}/check-in/${id}/admit`, { from: 0, total });
const scan = async (e: E, text: string) => (await as(e.host)("POST", `/hosts/${e.hostId}/check-in/scan`, { eventId: e.id, text })).body.result;
const told = (u: P, kind: string) => t.notices.filter((x) => x.kind === kind && "userId" in x.to && x.to.userId === u.me.id);
const seats = async (e: E) => (await t.db.select({ n: sql<number>`coalesce(sum(${bookings.quantity}), 0)::int` }).from(bookings).where(and(eq(bookings.eventId, e.id), eq(bookings.status, "confirmed"))))[0]!.n;

test("a friend claims a seat: their own ticket, the booker's admits one fewer, and the booker keeps the last", async () => {
  const e = await publish(0, 5 * DAY, 3);
  const a = await join("Aarav Mehta"), b = await join("Bina Rao"), c = await join(), d = await join();
  const mine = await book(a, e, 3);
  assert.deepEqual([mine.claimable, mine.claimLink, mine.claims], [2, null, []]);
  const link = await share(a, mine.id);
  assert.equal(await share(a, mine.id), link); // the same one, not a second
  await t.db.update(events).set({ poster: "events/claim/poster.webp", wide: "events/claim/wide.webp" }).where(eq(events.id, e.id));
  const offer = (await t.call("POST", "/public/claim", { link })).body as ClaimOffer;
  assert.deepEqual([offer.from, offer.whole, offer.ticketType.name, offer.event.id], ["Aarav", false, "General", e.id]);
  assert.deepEqual([offer.event.poster, offer.event.wide], ["events/claim/poster.webp", "events/claim/wide.webp"]); // the web's claim page draws them (WEB63)
  assert.equal((await claim(a, link)).body.error, "yours");
  const theirs = await take(b, link);
  assert.deepEqual([theirs.quantity, theirs.from, theirs.claimable], [1, { name: "Aarav" }, 1]);
  assert.ok(theirs.qr && theirs.qr !== mine.qr);
  const again = await claim(b, link); // the first answer was lost
  assert.deepEqual([again.status, again.body.id], [200, theirs.id]);
  const now = await get(a, mine.id);
  assert.deepEqual([now.quantity, now.claims!.map((x) => x.name), now.qr, now.claimLink], [2, ["Bina Rao"], mine.qr, link]);
  assert.equal(told(a, "seatClaimed").length, 1);
  assert.equal((await claim(d, await share(d, (await book(d, await publish(), 2)).id))).body.error, "yours");
  const open = (await t.call("POST", "/public/ticket", { link: now.link })).body; // whoever has the ticket's own link
  for (const k of ["claimLink", "claims", "from"]) assert.equal(k in open, false);
  await take(c, link);
  // The booker's own seat is never given: the link has closed.
  assert.equal((await claim(d, link)).status, 404);
  assert.equal((await t.call("POST", "/public/claim", { link })).status, 404);
  assert.deepEqual([(await get(a, mine.id)).quantity, (await get(a, mine.id)).claimLink, await seats(e)], [1, null, 3]);
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.tiers[0].left, 0);
});

test("two people on the last seat: one gets it", async () => {
  const e = await publish();
  const a = await join();
  const friends = await Promise.all([1, 2, 3, 4].map(() => null)).then(async () => [await join(), await join(), await join(), await join()]);
  const mine = await book(a, e, 2);
  const link = await share(a, mine.id);
  const got = (await Promise.all(friends.map((f) => claim(f, link)))).map((r) => r.status).sort();
  assert.deepEqual(got, [201, 404, 404, 404]);
  assert.deepEqual([(await get(a, mine.id)).quantity, await seats(e)], [1, 2]);
});

test("take back: the seat returns, the friend's QR stops, and the link with it; not once they're in", async () => {
  const e = await publish(0, 10 * HOUR);
  const a = await join(), b = await join(), c = await join(), x = await join();
  const mine = await book(a, e, 3);
  const link = await share(a, mine.id);
  const tb = await take(b, link), tc = await take(c, link);
  const back = (seat: string, u = a) => as(u)("POST", `/me/tickets/${mine.id}/claims/${seat}/take-back`);
  assert.equal((await back(tb.id, x)).status, 404); // not theirs to take
  assert.equal((await back(mine.id)).status, 404);
  const r = await back(tb.id);
  assert.deepEqual([r.status, r.body.quantity, r.body.claimLink, r.body.claims.length], [200, 2, null, 1]);
  assert.equal((await get(b, tb.id)).status, "cancelled");
  assert.equal(await scan(e, tb.qr!), "cancelled");
  assert.equal(told(b, "seatTakenBack").length, 1);
  assert.equal((await back(tb.id)).status, 404);
  assert.equal((await admit(e, tc.id)).status, 200);
  assert.equal((await back(tc.id)).body.error, "checkedIn");
  assert.equal(await seats(e), 3);
});

test("only seats nobody has used are given; a friend who can't come gives theirs back", async () => {
  const e = await publish(0, 10 * HOUR);
  const a = await join(), b = await join("Bina Rao");
  const mine = await book(a, e, 3);
  assert.equal((await admit(e, mine.id, 2)).status, 200);
  assert.equal((await get(a, mine.id)).claimable, 1);
  const link = await share(a, mine.id);
  const theirs = await take(b, link);
  assert.deepEqual([(await get(a, mine.id)).quantity, (await get(a, mine.id)).claimLink], [2, null]);
  assert.equal((await as(b)("POST", `/me/tickets/${theirs.id}/cancel`)).body.status, "cancelled");
  assert.deepEqual([(await get(a, mine.id)).quantity, await seats(e)], [3, 3]);
  assert.equal(told(a, "seatUnclaimed").length, 1);
});

test("a free ticket for one is passed on whole: a new QR, the old one stops; a paid or used one isn't", async () => {
  const e = await publish(0, 10 * HOUR);
  const a = await join("Aarav Mehta"), b = await join("Bina Rao"), c = await join();
  const mine = await book(a, e);
  const link = await share(a, mine.id);
  assert.equal(((await t.call("POST", "/public/claim", { link })).body as ClaimOffer).whole, true);
  const theirs = await take(b, link);
  const old = await get(a, mine.id);
  assert.deepEqual([old.status, old.passedTo, old.qr], ["cancelled", { name: "Bina Rao" }, null]);
  assert.equal(theirs.from, null);
  assert.equal(await scan(e, mine.qr!), "cancelled");
  assert.equal(told(a, "ticketPassed").length, 1);
  assert.equal((await claim(c, link)).status, 404);
  assert.equal(await scan(e, theirs.qr!), "in");
  assert.equal((await as(b)("POST", `/me/tickets/${theirs.id}/claim-link`)).body.error, "checkedIn");
  const paid = await publish(100000);
  const tk = await buy(a, paid, 1);
  assert.equal(tk.claimable, 0);
  assert.equal((await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.error, "notFree");
});

test("a claimed seat passed on still goes back to the booker; a booker's cancel leaves friends their seats", async () => {
  const e = await publish();
  const a = await join(), b = await join(), c = await join(), d = await join();
  const mine = await book(a, e, 2);
  const tb = await take(b, await share(a, mine.id));
  const tc = await take(c, await share(b, tb.id));
  assert.deepEqual((await get(a, mine.id)).claims!.map((x) => x.id), [tc.id]);
  assert.equal(told(a, "seatClaimed").length, 2); // the new name too
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/claims/${tc.id}/take-back`)).body.quantity, 2);
  const td = await take(d, await share(a, mine.id));
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/cancel`)).status, 200);
  const left = await get(d, td.id);
  assert.deepEqual([left.status, left.from], ["confirmed", null]);
  // Nothing to go back to now: a cancel frees the seat.
  assert.equal((await as(d)("POST", `/me/tickets/${td.id}/cancel`)).status, 200);
  assert.equal(await seats(e), 0);
});

test("links off, gone, over, or not yours", async () => {
  const e = await publish();
  const a = await join(), b = await join();
  const mine = await book(a, e, 2);
  assert.equal((await as(b)("POST", `/me/tickets/${mine.id}/claim-link`)).status, 404);
  assert.equal((await as(b)("DELETE", `/me/tickets/${mine.id}/claim-link`)).status, 404);
  const link = await share(a, mine.id);
  assert.equal((await as(a)("DELETE", `/me/tickets/${mine.id}/claim-link`)).body.claimLink, null);
  assert.equal((await claim(b, link)).status, 404);
  const next = await share(a, mine.id);
  assert.notEqual(next, link);
  for (const bad of ["", "x", "a".repeat(32), `${"a".repeat(31)}\u0000`]) assert.equal((await claim(b, bad)).status, 404);
  assert.equal((await t.call("POST", "/me/claims", { link: next })).status, 401);
  await t.db.update(events).set({ endsAt: new Date(t.now() - 1), startsAt: new Date(t.now() - HOUR) }).where(eq(events.id, e.id));
  assert.equal((await claim(b, next)).status, 404);
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/claim-link`)).body.error, "ended");
  assert.equal((await get(a, mine.id)).claimable, 0);
});

test("18+ and 21+: claiming checks the date of birth", async () => {
  const now = Date.parse("2026-12-28T20:00:00Z"); // 29 Dec in India
  assert.equal(oldEnough("2008-12-29", 18, now), true);
  assert.equal(oldEnough("2008-12-30", 18, now), false);
  assert.equal(oldEnough(null, 18, now), false);
  const e = await publish();
  const a = await join(), b = await join();
  const link = await share(a, (await book(a, e, 2)).id); // booked for two before it had an age: after, it's one each
  await t.db.update(events).set({ minAge: 21 }).where(eq(events.id, e.id));
  await t.db.update(users).set({ dob: "2008-01-01" }).where(eq(users.id, b.me.id));
  assert.equal((await claim(b, link)).body.error, "tooYoung");
});

test("paid: the money going back ends the seats friends claimed; a friend who's in stops a refund being asked for", async () => {
  const e = await publish(100000, 10 * HOUR);
  const a = await join(), b = await join(), c = await join();
  const mine = await buy(a, e, 3);
  const link = await share(a, mine.id);
  const tb = await take(b, link);
  assert.equal(tb.paid, null);
  // Back to the booker, not to the public.
  assert.equal((await as(b)("POST", `/me/tickets/${tb.id}/cancel`)).status, 200);
  assert.equal((await get(a, mine.id)).quantity, 3);
  const tc = await take(c, link);
  assert.equal((await as(c)("POST", `/me/tickets/${tc.id}/refund-request`, { reason: "I can't make it that day" })).body.error, "notPaid");
  assert.equal((await admit(e, tc.id)).status, 200);
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/refund-request`, { reason: "I can't make it that day" })).body.error, "checkedIn");
  // Staff can still send it all back; c's seat goes with it.
  const staff = await join();
  await t.db.insert(staffGrants).values({ userId: staff.me.id, roleId: t.roles.money, addedBy: staff.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const [p] = await t.db.select().from(payments).where(eq(payments.bookingId, mine.id));
  const r = await as(staff)("POST", `/galaxy/money/payments/${p!.id}/refund`, { amountPaise: p!.amountPaise, reason: "The buyer wrote in" });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  assert.equal((await get(c, tc.id)).status, "cancelled");
  assert.equal(told(c, "seatTakenBack").length, 1);
  assert.equal(await seats(e), 0);
});

test("an approved refund and a moved event's full refund end the friends' seats too", async () => {
  const e = await publish(100000);
  const a = await join(), b = await join(), c = await join(), d = await join();
  const one = await buy(a, e, 2), two = await buy(c, e, 2);
  const tb = await take(b, await share(a, one.id)), td = await take(d, await share(c, two.id));
  assert.equal((await as(a)("POST", `/me/tickets/${one.id}/refund-request`, { reason: "I can't make it that day" })).status, 201);
  const [ask] = (await as(e.host)("GET", `/hosts/${e.hostId}/refund-requests`)).body;
  assert.equal((await as(e.host)("POST", `/hosts/${e.hostId}/refund-requests/${ask.id}/approve`, {})).status, 200);
  assert.equal((await get(b, tb.id)).status, "cancelled");
  t.tick(1000);
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { startsAt: iso(9 * DAY), endsAt: iso(9 * DAY + 2 * HOUR) })).status, 200);
  assert.ok((await get(c, two.id)).changeRefund);
  assert.equal((await as(c)("POST", `/me/tickets/${two.id}/change-refund`)).status, 200);
  assert.equal((await get(d, td.id)).status, "cancelled");
  assert.equal(await seats(e), 0);
});

test("a deleted account: a claimed seat goes back to its booker; a paid booking's friends lose theirs, a free one's keep them", async () => {
  const free = await publish(0, 60 * DAY), paid = await publish(100000, 60 * DAY);
  const a = await join(), b = await join(), c = await join();
  const mine = await book(a, free, 2);
  await take(b, await share(a, mine.id));
  const gone = async (u: P) => {
    await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now()) }).where(eq(users.id, u.me.id));
    assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  };
  await gone(b);
  assert.equal((await get(a, mine.id)).quantity, 2);
  assert.equal(told(a, "seatUnclaimed").length, 1);
  const kept = await take(c, await share(a, mine.id));
  const lost = await take(c, await share(a, (await buy(a, paid, 2)).id));
  await gone(a);
  assert.deepEqual([(await get(c, kept.id)).status, (await get(c, lost.id)).status], ["confirmed", "cancelled"]);
});

test("staff cancelling a claimed seat gives it back to who paid; cancelling the booking ends both; so does the event's cancel", async () => {
  const e = await publish(100000);
  const a = await join(), b = await join(), c = await join(), d = await join(), staff = await join();
  await t.db.insert(staffGrants).values({ userId: staff.me.id, roleId: t.roles.money, addedBy: staff.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const cancel = (id: string) => as(staff)("POST", `/galaxy/bookings/${id}/cancel`, { reason: "They wrote in" });
  const mine = await buy(a, e, 3);
  const tb = await take(b, await share(a, mine.id));
  // HQ's list: the booker's says how many its payment bought, the friend's that it's a claimed seat.
  const rows = (await as(staff)("GET", `/galaxy/bookings?event=${e.id}`)).body as StaffBooking[];
  const seen = (id: string) => { const r = rows.find((x) => x.id === id)!; return [r.quantity, r.payment?.quantity, "claimed" in r]; };
  assert.deepEqual([seen(mine.id), seen(tb.id), rows.find((x) => x.id === tb.id)!.payment], [[2, 3, false], [1, undefined, true], null]);
  assert.deepEqual((await cancel(tb.id)).body, { ok: true, refunded: false });
  assert.deepEqual([(await get(a, mine.id)).quantity, await seats(e)], [3, 3]);
  const tc = await take(c, await share(a, mine.id));
  assert.equal((await cancel(mine.id)).body.refunded, true);
  assert.deepEqual([(await get(c, tc.id)).status, await seats(e)], ["cancelled", 0]);
  const other = await buy(b, e, 2);
  const td = await take(d, await share(b, other.id));
  assert.equal((await as(e.host)("POST", `/events/${e.id}/cancel`, { reason: "The venue flooded" })).status, 200);
  assert.deepEqual([(await get(b, other.id)).status, (await get(d, td.id)).status], ["cancelledByHost", "cancelledByHost"]);
});

test("a fest's names are neither asked for nor kept while FEST_NAMES is off (this app's default)", async () => {
  const e = await publish(), paid = await publish(50_000);
  await t.db.update(events).set({ category: "fests" });
  const a = await join();
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.askNames, false);
  const r = await as(a)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 2, names: ["Bina"] });
  assert.deepEqual([r.status, r.body.names, r.body.claimable], [201, [], 1]);
  const o = await as(a)("POST", `/events/${paid.id}/pay`, { ticketTypeId: paid.tier, quantity: 2, names: ["Bina"] });
  assert.deepEqual((await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.body.orderId)))[0]!.names, []);
});
