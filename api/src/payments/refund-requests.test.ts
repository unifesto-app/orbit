import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import sharp from "sharp";
import { hostUntil, REFUND_CUTOFFS, type RefundAsk } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { seatsTaken } from "../bookings.ts";
import { auditLog, bookings, events, hosts, payments, refundRequests, refunds, staffGrants, teamRoles, users } from "../db/schema.ts";
import { earningsOf } from "./galaxy.ts";
import { decides, ORBITS } from "./refund-requests.ts";
import { razorpay, type RzPayment, type RzRefund } from "./razorpay.ts";

// Refund asks (B9): who may ask, who decides when (the host's Admins, then Orbit), what an approve sends back and what
// the host earns after, and that a second answer or a cancel at the same moment never refunds twice. Razorpay is a fake
// fetch, as in payments.test.ts.

const KEY = { keyId: "rzp_test_abc", keySecret: "key-secret-for-tests", webhookSecret: "hook-secret-for-tests" };
const sign = (secret: string, data: string) => createHmac("sha256", secret).update(data).digest("hex");
const rzState = { orders: 0, refunds: [] as RzRefund[], captured: new Map<string, RzPayment[]>(), calls: [] as string[] };
const fakeFetch = (async (url: string | URL, init?: RequestInit) => {
  const path = new URL(String(url)).pathname.replace(/^\/v1/, "");
  const method = init?.method ?? "GET";
  rzState.calls.push(`${method} ${path}`);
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
before(async () => (t = await testApp({ razorpay: razorpay({ ...KEY, fetch: fakeFetch }), refundCutoff: true })));
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR, MIN = 60_000;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(7_100_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const give = (u: P) =>
  t.db.insert(staffGrants).values({ userId: u.me.id, roleId: t.roles.money, addedBy: u.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });

const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
let hn = 0;
// A published event on its own host (or `on` one), starting `startIn` from now, two hours long, with one ticket type.
// `cutoff`: its refund cut-off, else the default; `dates`: a weekly series of so many, this its first.
const publish = async (u: P, o: { startIn?: number; pricePaise?: number; on?: string; cutoff?: number; dates?: number } = {}) => {
  const hostId = o.on ?? ((await as(u)("POST", "/hosts", { name: `Ask Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  const start = o.startIn ?? 10 * DAY;
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(start), endsAt: iso(start + 2 * HOUR), place, refundCutoffHours: o.cutoff })).status, 200);
  if (o.dates) assert.equal((await as(u)("PUT", `/events/${e.id}/repeat`, { every: "week", count: o.dates })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: o.pricePaise ?? 120000 });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, hostId, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;
let pn = 0;
// `u` pays for one ticket on `e`, confirmed through verify: the booking and its payment.
const buy = async (u: P, e: E) => {
  const o = (await as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity: 1 })).body;
  const paid = { id: `pay_${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  const v = await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) });
  assert.equal(v.body.status, "paid");
  const [p] = await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId));
  return { bookingId: v.body.bookingId as string, p: p! };
};
const ask = (u: P, bookingId: string, reason = "I can't make it that day") => as(u)("POST", `/me/tickets/${bookingId}/refund-request`, { reason });
const listOf = async (u: P, hostId: string) => (await as(u)("GET", `/hosts/${hostId}/refund-requests`)).body as RefundAsk[];
const refundsOn = (paymentId: string) => t.db.select().from(refunds).where(eq(refunds.paymentId, paymentId));
const posts = (rzPaymentId: string) => rzState.calls.filter((x) => x === `POST /payments/${rzPaymentId}/refund`).length;
const bookingOf = async (id: string) => (await t.db.select().from(bookings).where(eq(bookings.id, id)))[0]!;
const told = (kind: string, userId: string) => t.notices.filter((x) => x.kind === kind && "userId" in x.to && x.to.userId === userId);

test("the rule: the host's Admins until 3 days after the ask or a day before the start, whichever is first; Orbit for a closed host", () => {
  const ask = new Date(Date.UTC(2026, 11, 1, 6)), live = "live";
  assert.equal(hostUntil(ask, new Date(ask.getTime() + 10 * DAY), 24).getTime(), ask.getTime() + 3 * DAY);
  assert.equal(hostUntil(ask, new Date(ask.getTime() + 2 * DAY), 24).getTime(), ask.getTime() + DAY);
  const at = (ms: number, hostStatus = live, startIn = 10 * DAY) => decides({ createdAt: ask, startsAt: new Date(ask.getTime() + startIn), hours: 24, hostStatus }, ask.getTime() + ms);
  assert.deepEqual([at(0), at(3 * DAY - 1), at(3 * DAY)], ["host", "host", "orbit"]);
  assert.deepEqual([at(DAY - 1, live, 2 * DAY), at(DAY, live, 2 * DAY)], ["host", "orbit"]);
  assert.equal(at(0, live, 20 * HOUR), "orbit"); // asked inside the last day: Orbit's from the start
  assert.deepEqual([at(0, "paused"), at(0, "suspended"), at(0, "archived")], ["host", "orbit", "orbit"]);
});

test("asking: the holder's own paid ticket, once; the Admins hear without the buyer's name or words; free, checked-in and someone else's are refused", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const { bookingId, p } = await buy(b, e);
  // The ticket says what was paid and what an ask would send back, as the ask then does.
  const paid = { amountPaise: p.amountPaise, feePaise: p.buyerFeePaise, backPaise: 120000 };
  assert.deepEqual((await as(b)("GET", `/me/tickets/${bookingId}`)).body.paid, paid);
  assert.deepEqual((await as(b)("GET", "/me/tickets")).body.upcoming[0].paid, paid);
  assert.equal((await ask(b, bookingId, "no")).status, 400);
  assert.equal((await ask(c, bookingId)).status, 404);
  const first = await ask(b, bookingId);
  assert.equal(first.status, 201);
  // The price back, never the buyer fee.
  assert.deepEqual([first.body.status, first.body.amountPaise, first.body.answer], ["open", p.amountPaise - p.buyerFeePaise, null]);
  assert.equal(first.body.amountPaise, 120000);
  // A retry gets the same ask back; the ticket shows it.
  const again = await ask(b, bookingId, "Something else");
  assert.deepEqual([again.status, again.body.createdAt], [200, first.body.createdAt]);
  assert.equal((await t.db.select().from(refundRequests).where(eq(refundRequests.bookingId, bookingId))).length, 1);
  assert.equal((await as(b)("GET", `/me/tickets/${bookingId}`)).body.refundAsk.status, "open");
  const heard = told("refundRequested", a.me.id);
  assert.equal(heard.length, 1);
  assert.equal(heard[0]!.data!.until, new Date(Date.parse(first.body.createdAt) + 3 * DAY).toISOString());
  assert.ok(!JSON.stringify(heard[0]!.data).includes("Riya") && !JSON.stringify(heard[0]!.data).includes("make it"));

  // A free ticket is cancelled, not refunded; a checked-in one can't be asked about.
  const free = await publish(a, { pricePaise: 0 });
  const booked = await as(b)("POST", `/events/${free.id}/book`, { ticketTypeId: free.tier, quantity: 1 });
  assert.equal(booked.body.paid, null);
  assert.deepEqual([(await ask(b, booked.body.id)).status, (await ask(b, booked.body.id)).body.error], [409, "notPaid"]);
  const d = await join();
  const inside = await buy(d, e);
  await t.db.update(bookings).set({ admitted: 1 }).where(eq(bookings.id, inside.bookingId));
  assert.equal((await ask(d, inside.bookingId)).body.error, "checkedIn");
});

test("who decides: the host's Admins in the window, Orbit after 3 days of silence or from a day before the start; Galaxy's queue holds only Orbit's", async () => {
  const a = await join(), b = await join(), s = await join(), crew = await join();
  await give(s);
  const e = await publish(a);
  const { bookingId } = await buy(b, e);
  await ask(b, bookingId);
  const [mine] = await listOf(a, e.hostId);
  assert.deepEqual([mine!.decides, mine!.status, mine!.buyerName, mine!.reason, mine!.eventTitle], ["host", "open", "Riya Kapoor", "I can't make it that day", "Open Mic Night"]);
  assert.equal((await as(crew)("GET", `/hosts/${e.hostId}/refund-requests`)).status, 404);
  // Crew on the host, and an Admin of another host (through their own host's path), get the same 404.
  const at = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId: e.hostId, role: "crew", contact: "crew@example.com", userId: crew.me.id, addedBy: a.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  assert.equal((await as(crew)("GET", `/hosts/${e.hostId}/refund-requests`)).status, 404);
  assert.equal((await as(crew)("POST", `/hosts/${e.hostId}/refund-requests/${mine!.id}/approve`, {})).status, 404);
  const o = await join(), other = await publish(o);
  assert.equal((await as(o)("POST", `/hosts/${other.hostId}/refund-requests/${mine!.id}/approve`, {})).status, 404);
  assert.ok(!((await as(s)("GET", "/galaxy/money/refund-requests")).body as RefundAsk[]).some((x) => x.id === mine!.id));
  assert.equal((await as(b)("GET", "/galaxy/money/refund-requests")).status, 404);
  const early = await as(s)("POST", `/galaxy/money/refund-requests/${mine!.id}/approve`, { reason: "Asked for" });
  assert.deepEqual([early.status, early.body.error], [409, "withHost"]);

  // Three days of silence: Orbit's now, not the host's.
  t.tick(3 * DAY);
  const late = await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${mine!.id}/decline`, { reason: "Too late" });
  assert.deepEqual([late.status, late.body.error], [409, "withOrbit"]);
  const queue = (await as(s)("GET", "/galaxy/money/refund-requests")).body as RefundAsk[];
  assert.deepEqual(queue.filter((x) => x.id === mine!.id).map((x) => x.decides), ["orbit"]);

  // Two days out: the host's until a day before the start.
  const soon = await publish(a, { startIn: 2 * DAY });
  const s2 = await buy(b, soon);
  await ask(b, s2.bookingId);
  const [two] = (await listOf(a, soon.hostId)).filter((x) => x.bookingId === s2.bookingId);
  assert.equal(Date.parse(two!.hostUntil), Date.parse(two!.startsAt) - DAY);
  t.tick(DAY + MIN);
  assert.equal((await as(a)("POST", `/hosts/${soon.hostId}/refund-requests/${two!.id}/approve`, {})).body.error, "withOrbit");

  // Asked inside the last day: Orbit's at once, and the Admins are told so.
  const now = await publish(a, { startIn: 20 * HOUR });
  const s3 = await buy(b, now);
  const asked = await ask(b, s3.bookingId);
  assert.equal(asked.status, 201);
  const [three] = (await listOf(a, now.hostId)).filter((x) => x.bookingId === s3.bookingId);
  assert.equal(three!.decides, "orbit");
  assert.equal(told("refundRequested", a.me.id).at(-1)!.data!.until, null);
  // Staff who are on the host never answer it.
  await give(a);
  assert.equal((await as(a)("POST", `/galaxy/money/refund-requests/${three!.id}/approve`, { reason: "Mine" })).body.error, "ownHost");
  // Nor staff whose own ask it is: the ask stays open, the ticket stands.
  await give(b);
  for (const v of ["approve", "decline"]) {
    const self = await as(b)("POST", `/galaxy/money/refund-requests/${three!.id}/${v}`, { reason: "Mine" });
    assert.deepEqual([self.status, self.body.error], [403, "ownBooking"], v);
  }
  assert.deepEqual((await t.db.select({ s: refundRequests.status, r: refundRequests.refundId }).from(refundRequests).where(eq(refundRequests.id, three!.id)))[0], { s: "open", r: null });
  const done = await as(s)("POST", `/galaxy/money/refund-requests/${three!.id}/approve`, { reason: "Couldn't make it" });
  assert.deepEqual([done.status, done.body.status, done.body.decidedAs, done.body.answer], [200, "approved", "orbit", "Couldn't make it"]);
  const [logged] = await t.db.select().from(auditLog).where(eq(auditLog.action, "money.refundAsk.approve"));
  assert.deepEqual([logged!.actorId, logged!.targetHost, logged!.reason], [s.me.id, now.hostId, "Couldn't make it"]);
  assert.ok(t.notices.some((x) => x.kind === "staffRiskyAction" && x.data?.action === "money.refundAsk.approve"));
});

test("the Dashboard counts the asks that are Orbit's to answer, as the queue lists them: not the host's, answered or cancelled ones", async () => {
  const a = await join(), b = await join(), c = await join(), s = await join();
  await give(s);
  const queue = async () => ((await as(s)("GET", "/galaxy/money/refund-requests")).body as RefundAsk[]).length;
  const counted = async () => (await as(s)("GET", "/galaxy/dashboard")).body.waiting.refundAsks as number;
  const before = await counted();
  // How many more than at the start; the queue always agrees.
  const more = async () => {
    const n = await counted();
    assert.equal(n, await queue());
    return n - before;
  };
  // The host's to answer: not Orbit's yet.
  const e = await publish(a);
  const one = await buy(b, e), two = await buy(c, e), three = await buy(s, e);
  for (const [u, x] of [[b, one], [c, two], [s, three]] as const) assert.equal((await ask(u, x.bookingId)).status, 201);
  assert.equal(await more(), 0);
  // A suspended host can't answer, so Orbit does; the viewer's own ask is in the queue, so it's counted.
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, e.hostId));
  assert.equal(await more(), 3);
  await t.db.update(hosts).set({ status: "live" }).where(eq(hosts.id, e.hostId));
  assert.equal(await more(), 0);
  // The host's 3 days run out.
  t.tick(3 * DAY);
  assert.equal(await more(), 3);
  // Answered, then a ticket cancelled another way with its ask still open.
  const id = (await listOf(a, e.hostId)).find((x) => x.bookingId === one.bookingId)!.id;
  assert.equal((await as(s)("POST", `/galaxy/money/refund-requests/${id}/decline`, { reason: "The show is on" })).status, 200);
  assert.equal(await more(), 2);
  await t.db.update(bookings).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(bookings.id, two.bookingId));
  assert.equal(await more(), 1);
  // The event's own cut-off comes before the 3 days: 48 hours before a start 3 days out is a day from now.
  const soon = await publish(a, { startIn: 3 * DAY, cutoff: 48 });
  assert.equal((await ask(b, (await buy(b, soon)).bookingId)).status, 201);
  assert.equal(await more(), 1);
  t.tick(DAY + MIN);
  assert.equal(await more(), 2);
});

test("approve: the ticket cancelled and its seat free, the price back and the fee kept, the host earns nothing on it; twice sends one refund", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const keep = await buy(c, e); // a second sale, which stays
  const { bookingId, p } = await buy(b, e);
  await ask(b, bookingId);
  const [before] = await earningsOf(t.db, { eventIds: [e.id] }, new Date(t.now()));
  const [it] = await listOf(a, e.hostId);
  // 3+2, fee on top: the host earns the price less 2%; the buyer gets the price back, Orbit keeps its 3%.
  assert.deepEqual([it!.paidPaise, it!.amountPaise, it!.earningsPaise], [123600, 120000, 117600]);
  // The math behind what goes back: paid − the buyer fee − refunded before.
  assert.deepEqual([it!.buyerFeePaise, it!.refundedBeforePaise], [3600, 0]);
  assert.equal(before!.earningsPaise, 2 * 117600);

  // Two Admins' taps at once: one answer, one refund.
  const [x, y] = await Promise.all([1, 2].map(() => as(a)("POST", `/hosts/${e.hostId}/refund-requests/${it!.id}/approve`, {})));
  assert.deepEqual([x!.status, y!.status].sort(), [200, 409]);
  const ok = x!.status === 200 ? x! : y!;
  assert.deepEqual([ok.body.status, ok.body.decidedAs, ok.body.amountPaise, ok.body.earningsPaise], ["approved", "host", 120000, 0]);
  assert.deepEqual([ok.body.buyerFeePaise, ok.body.refundedBeforePaise], [3600, 0]); // its own refund isn't "before"
  assert.equal((x!.status === 409 ? x! : y!).body.error, "answered");
  const third = await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${it!.id}/approve`, {});
  assert.deepEqual([third.status, third.body.error], [409, "answered"]);
  const rs = await refundsOn(p.id);
  assert.deepEqual(rs.map((r) => [r.amountPaise, r.kind, r.status]), [[120000, "request", "sent"]]);
  assert.equal(posts(p.razorpayPaymentId!), 1);

  const bk = await bookingOf(bookingId);
  assert.deepEqual([bk.status, bk.link], ["cancelled", null]);
  assert.equal((await seatsTaken(t.db, [e.tier])).get(e.tier), 1);
  assert.equal((await bookingOf(keep.bookingId)).status, "confirmed");
  // Earnings after: what they were, less what this ticket earned.
  const [after] = await earningsOf(t.db, { eventIds: [e.id] }, new Date(t.now()));
  assert.deepEqual([after!.earningsPaise, after!.refundedPaise], [before!.earningsPaise - it!.earningsPaise, 120000]);
  const heard = told("refundApproved", b.me.id);
  assert.deepEqual([heard.length, heard[0]!.data!.amountPaise], [1, 120000]);
  assert.equal((await as(b)("GET", `/me/tickets/${bookingId}`)).body.refundAsk.status, "approved");
  assert.equal((await as(b)("GET", `/me/tickets/${bookingId}`)).body.paid.backPaise, 0); // it's all been asked back

  // Once Razorpay has it through, the payment is refunded though the fee stayed.
  const [r] = rs;
  const body = JSON.stringify({ entity: "event", event: "refund.processed", payload: { refund: { entity: { id: rzState.refunds.at(-1)!.id, payment_id: p.razorpayPaymentId, amount: 120000, status: "processed", receipt: r!.id } } } });
  const res = await t.app.request("/razorpay/webhook", { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sign(KEY.webhookSecret, body), "x-razorpay-event-id": "evt_ask_1" }, body });
  assert.equal(res.status, 200);
  assert.equal((await t.db.select().from(payments).where(eq(payments.id, p.id)))[0]!.status, "refunded");
});

test("decline: the buyer reads why, the ticket stands, no money moves; that ticket isn't asked about again", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const { bookingId, p } = await buy(b, e);
  await ask(b, bookingId);
  const [it] = await listOf(a, e.hostId);
  assert.equal((await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${it!.id}/decline`, {})).status, 400);
  const no = await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${it!.id}/decline`, { reason: "The show is still on" });
  assert.deepEqual([no.status, no.body.status, no.body.answer], [200, "declined", "The show is still on"]);
  assert.equal((await bookingOf(bookingId)).status, "confirmed");
  assert.equal((await refundsOn(p.id)).length, 0);
  assert.equal(told("refundDeclined", b.me.id)[0]!.data!.reason, "The show is still on");
  const mine = (await as(b)("GET", `/me/tickets/${bookingId}`)).body.refundAsk;
  assert.deepEqual([mine.status, mine.answer], ["declined", "The show is still on"]);
  assert.equal((await ask(b, bookingId)).body.error, "asked");
  const logged = await t.db.select().from(auditLog).where(eq(auditLog.targetUser, b.me.id));
  assert.deepEqual(logged.map((l) => l.action), ["refunds.decline"]);
});

test("a checked-in ticket isn't approved; the event cancelled first closes the ask; approve racing the cancel refunds once", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const one = await buy(b, e);
  await ask(b, one.bookingId);
  await t.db.update(bookings).set({ admitted: 1 }).where(eq(bookings.id, one.bookingId));
  const [it] = await listOf(a, e.hostId);
  assert.equal((await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${it!.id}/approve`, {})).body.error, "checkedIn");
  assert.equal((await refundsOn(one.p.id)).length, 0);

  // The host cancels the event with an ask open: the buyer gets everything back once, and the ask closes.
  const two = await buy(c, e);
  await ask(c, two.bookingId);
  let rows = (await as(a)("GET", `/hosts/${e.hostId}/events`)).body.upcoming as { id: string; refundsOpen: number }[];
  assert.equal(rows.find((r) => r.id === e.id)!.refundsOpen, 2);
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  const closed = (await listOf(a, e.hostId)).find((x) => x.bookingId === two.bookingId)!;
  assert.deepEqual([closed.status, closed.decides], ["closed", null]);
  assert.equal((await as(c)("GET", `/me/tickets/${two.bookingId}`)).body.refundAsk.status, "closed");
  assert.equal((await as(c)("GET", `/me/tickets/${two.bookingId}`)).body.paid.backPaise, 0);
  assert.equal((await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${closed.id}/approve`, {})).body.error, "closed");
  const back = await refundsOn(two.p.id);
  assert.deepEqual(back.map((r) => [r.amountPaise, r.kind]), [[two.p.amountPaise, "auto"]]);
  rows = (await as(a)("GET", `/hosts/${e.hostId}/events`)).body.upcoming;
  assert.equal(rows.find((r) => r.id === e.id)?.refundsOpen ?? 0, 0);

  // Approve and the event's cancel at the same moment: whichever goes first, one refund.
  const e2 = await publish(a);
  const three = await buy(b, e2);
  await ask(b, three.bookingId);
  const [race] = await listOf(a, e2.hostId);
  const [ok, cancel] = await Promise.all([
    as(a)("POST", `/hosts/${e2.hostId}/refund-requests/${race!.id}/approve`, {}),
    as(a)("POST", `/events/${e2.id}/cancel`, { reason: "Venue flooded" }),
  ]);
  assert.equal(cancel.status, 200);
  assert.ok([200, 409].includes(ok.status), JSON.stringify(ok.body));
  for (let i = 0; i < 100 && (await refundsOn(three.p.id)).some((r) => r.status === "requested"); i++) await new Promise((r) => setTimeout(r, 10));
  const sent = await refundsOn(three.p.id);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]!.amountPaise, ok.status === 200 ? 120000 : three.p.amountPaise);
  assert.notEqual((await bookingOf(three.bookingId)).status, "confirmed");
});

test("the fee in the price: the price less the fee in it comes back; an unanswered ask keeps the host busy after the event", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { startIn: 4 * DAY });
  await t.db.update(hosts).set({ feeIncluded: true }).where(eq(hosts.id, e.hostId));
  const { bookingId, p } = await buy(b, e);
  assert.equal(p.amountPaise, 120000);
  assert.equal((await as(b)("GET", `/me/tickets/${bookingId}`)).body.paid.backPaise, 120000 - p.buyerFeePaise); // as the ask says
  const asked = await ask(b, bookingId);
  assert.equal(asked.body.amountPaise, 120000 - p.buyerFeePaise);

  // Nobody answers; the event ends. The owner can't archive while it's open, and EventRow's past row still counts it.
  t.tick(5 * DAY);
  const closing = await as(a)("GET", `/hosts/${e.hostId}/closing`);
  assert.deepEqual([closing.body.busy, closing.body.refunds, closing.body.bookings.length], [true, 1, 0]);
  assert.equal((await as(a)("POST", `/hosts/${e.hostId}/archive`)).body.error, "busy");
  const past = (await as(a)("GET", `/hosts/${e.hostId}/events`)).body.past as { id: string; refundsOpen: number }[];
  assert.equal(past.find((r) => r.id === e.id)!.refundsOpen, 1);
  // Over now, so Orbit can only decline it (the host may already be paid); that frees the closing.
  const s = await join();
  await give(s);
  const open = ((await as(s)("GET", "/galaxy/money/refund-requests")).body as RefundAsk[]).find((x) => x.bookingId === bookingId);
  const late = await as(s)("POST", `/galaxy/money/refund-requests/${open!.id}/approve`, { reason: "Asked before" });
  assert.deepEqual([late.status, late.body.error], [409, "ended"]);
  const no = await as(s)("POST", `/galaxy/money/refund-requests/${open!.id}/decline`, { reason: "The event has happened" });
  assert.deepEqual([no.status, no.body.status, no.body.decidedAs], [200, "declined", "orbit"]);
  assert.equal(told("refundDeclined", b.me.id).at(-1)!.data!.reason, "The event has happened");
  assert.equal((await refundsOn(p.id)).length, 0);
  assert.deepEqual([(await as(a)("GET", `/hosts/${e.hostId}/closing`)).body.refunds], [0]);
  // Asking after the start is refused.
  const c = await join();
  const later = await publish(a, { startIn: HOUR, on: e.hostId });
  const t2 = await buy(c, later);
  t.tick(2 * HOUR);
  assert.equal((await ask(c, t2.bookingId)).body.error, "started");
});

test("a ticket partly refunded before the ask: what goes back is paid − the buyer fee − refunded before", async () => {
  const a = await join(), b = await join(), s = await join();
  await give(s);
  const e = await publish(a);
  const { bookingId, p } = await buy(b, e);
  const part = await as(s)("POST", `/galaxy/money/payments/${p.id}/refund`, { amountPaise: 10000, reason: "Seat moved" });
  assert.equal(part.status, 201);
  assert.deepEqual((await as(b)("GET", `/me/tickets/${bookingId}`)).body.paid, { amountPaise: 123600, feePaise: 3600, backPaise: 110000 });
  assert.equal((await ask(b, bookingId)).body.amountPaise, 123600 - 3600 - 10000);
  const [it] = await listOf(a, e.hostId);
  assert.deepEqual([it!.paidPaise, it!.buyerFeePaise, it!.refundedBeforePaise, it!.amountPaise], [123600, 3600, 10000, 110000]);
});

// ---------- EVENT21: the host sets the refund cut-off per event ----------

const eventRow = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!;
const setCutoff = (u: P, id: string, refundCutoffHours: unknown) => as(u)("PATCH", `/events/${id}`, { refundCutoffHours });
const startOrder = (u: P, e: Pick<E, "id" | "tier">) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity: 1 });

test("each cut-off moves the host's end; 3 days still wins when it's earlier; an event that never set one has 24 hours", async () => {
  const a = await join(), b = await join();
  const hostId = (await publish(a)).hostId; // one host for them all: a person makes only so many
  const askOn = async (e: E) => {
    const { bookingId } = await buy(b, e);
    await ask(b, bookingId);
    return (await listOf(a, hostId)).find((x) => x.bookingId === bookingId);
  };
  for (const hours of REFUND_CUTOFFS) {
    // Asked an hour before the cut-off, so the cut-off comes first; then 20 days out, so 3 days does.
    const r = await askOn(await publish(a, { on: hostId, startIn: (hours + 1) * HOUR, cutoff: hours }));
    assert.deepEqual([r!.decides, Date.parse(r!.startsAt) - Date.parse(r!.hostUntil)], ["host", hours * HOUR], `${hours}`);
    assert.equal(told("refundRequested", a.me.id).at(-1)!.data!.until, r!.hostUntil);
    const f = await askOn(await publish(a, { on: hostId, startIn: 20 * DAY, cutoff: hours }));
    assert.equal(Date.parse(f!.hostUntil) - Date.parse(f!.createdAt), 3 * DAY, `${hours}`);
  }
  const plain = await publish(a, { on: hostId });
  assert.equal((await eventRow(plain.id)).refundCutoffHours, 24);
  assert.deepEqual([(await as(a)("GET", `/events/${plain.id}`)).body.refundCutoffHours, (await t.call("GET", `/public/events/${(await eventRow(plain.id)).slug}`)).body.refundCutoffHours], [24, 24]);
});

test("at the cut-off to the millisecond: before it the host answers and Orbit can't; from it Orbit does and the host can't", async () => {
  const a = await join(), b = await join(), c = await join(), s = await join();
  await give(s);
  const e = await publish(a, { startIn: 60 * HOUR, cutoff: 48 });
  const [x, y] = [await buy(b, e), await buy(c, e)];
  await ask(b, x.bookingId);
  await ask(c, y.bookingId);
  const list = await listOf(a, e.hostId);
  const [rx, ry] = [x, y].map((k) => list.find((r) => r.bookingId === k.bookingId)!);
  const until = Date.parse(rx!.startsAt) - 48 * HOUR;
  assert.equal(Date.parse(rx!.hostUntil), until);
  t.tick(until - 1 - t.now());
  const early = await as(s)("POST", `/galaxy/money/refund-requests/${rx!.id}/approve`, { reason: "Asked for" });
  assert.deepEqual([early.status, early.body.error], [409, "withHost"]);
  assert.equal((await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${rx!.id}/approve`, {})).status, 200);
  t.tick(1);
  const late = await as(a)("POST", `/hosts/${e.hostId}/refund-requests/${ry!.id}/approve`, {});
  assert.deepEqual([late.status, late.body.error], [409, "withOrbit"]);
  assert.equal((await as(s)("POST", `/galaxy/money/refund-requests/${ry!.id}/approve`, { reason: "Asked for" })).status, 200);
  // Asked past a 2 day cut-off, though more than a day is left: Orbit's at once, and the Admins are told so.
  const d = await join();
  await ask(d, (await buy(d, e)).bookingId);
  assert.equal((await listOf(a, e.hostId))[0]!.decides, "orbit");
  assert.equal(told("refundRequested", a.me.id).at(-1)!.data!.until, null);
});

test("a moved start moves the host's end on an ask already open", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { startIn: 3 * DAY, cutoff: 48 });
  await ask(b, (await buy(b, e)).bookingId);
  const was = (await listOf(a, e.hostId))[0]!;
  assert.equal(Date.parse(was.hostUntil), Date.parse(was.startsAt) - 48 * HOUR);
  const at = Date.parse(was.startsAt) + HOUR;
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { startsAt: new Date(at).toISOString(), endsAt: new Date(at + 2 * HOUR).toISOString() })).status, 200);
  assert.equal(Date.parse((await listOf(a, e.hostId))[0]!.hostUntil), at - 48 * HOUR);
});

test("the cut-off changes until someone is paying; then it's locked, though the same value back is fine; a bad one is 400", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  for (const bad of [0, 5, 36, 24.5, "24", null]) assert.equal((await setCutoff(a, e.id, bad)).status, 400, `${bad}`);
  const free = await setCutoff(a, e.id, 48);
  assert.deepEqual([free.status, free.body.refundCutoffHours, free.body.refundCutoffLocked], [200, 48, false]);
  const locked = async (why: string) => {
    const no = await setCutoff(a, e.id, 12);
    assert.deepEqual([no.status, no.body.error, no.body.message], [409, "cutoffLocked", "Someone has paid or is paying, so the refund cut-off stays as they saw it."], why);
    const same = await as(a)("PATCH", `/events/${e.id}`, { refundCutoffHours: 48, about: why });
    assert.deepEqual([same.status, same.body.refundCutoffHours, same.body.refundCutoffLocked, same.body.about], [200, 48, true, why]);
    assert.equal((await as(a)("GET", `/events/${e.id}`)).body.refundCutoffLocked, true);
  };
  const o = (await startOrder(b, e)).body;
  await locked("created");
  // Nothing came of that order: locked while late money can still settle it, to the poller's last millisecond, then free.
  // The event's end goes by the same rule.
  const made = (await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)))[0]!.createdAt.getTime();
  const earlier = async (by: number) => as(a)("PATCH", `/events/${e.id}`, { endsAt: new Date((await eventRow(e.id)).endsAt!.getTime() - by).toISOString() });
  t.tick(made + DAY - t.now());
  for (const status of ["failed", "expired"] as const) {
    await t.db.update(payments).set({ status }).where(eq(payments.razorpayOrderId, o.orderId));
    await locked(status);
    assert.equal((await earlier(MIN)).body.error, "endLocked");
  }
  t.tick(1);
  for (const status of ["failed", "expired"] as const) {
    await t.db.update(payments).set({ status }).where(eq(payments.razorpayOrderId, o.orderId));
    assert.equal((await as(a)("GET", `/events/${e.id}`)).body.refundCutoffLocked, false, status);
    assert.equal((await earlier(MIN)).status, 200);
    assert.equal((await setCutoff(a, e.id, status === "failed" ? 12 : 6)).status, 200, status);
  }
  assert.equal((await setCutoff(a, e.id, 48)).status, 200);
  const { bookingId, p } = await buy(await join(), e);
  await locked("paid");
  for (const status of ["refundPending", "refunded"] as const) {
    await t.db.update(payments).set({ status }).where(eq(payments.id, p.id));
    await locked(status);
  }
  assert.ok(bookingId);
});

test("late money: a failed order holds the cut-off, and the ticket it then makes is under the one its buyer saw", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { startIn: 3 * DAY, cutoff: 48 });
  const o = (await startOrder(b, e)).body;
  const paid = { id: `pay_${++pn}`, order_id: o.orderId, status: "failed", amount: o.amountPaise, fee: 2832, tax: 432 };
  const body = JSON.stringify({ event: "payment.failed", payload: { payment: { entity: paid } } });
  const hook = await t.app.request("/razorpay/webhook", { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sign(KEY.webhookSecret, body), "x-razorpay-event-id": "evt_late_1" }, body });
  assert.equal(hook.status, 200);
  assert.equal((await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)))[0]!.status, "failed");
  assert.equal((await setCutoff(a, e.id, 6)).body.error, "cutoffLocked");
  rzState.captured.set(o.orderId, [{ ...paid, status: "captured" }]);
  const got = (await as(b)("GET", `/payments/${o.orderId}`)).body;
  assert.equal(got.status, "paid");
  await ask(b, got.bookingId);
  const [r] = await listOf(a, e.hostId);
  assert.equal(Date.parse(r!.startsAt) - Date.parse(r!.hostUntil), 48 * HOUR);
});

test("a free booking on an event with a paid type leaves the cut-off changeable", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const free = (await as(a)("POST", `/events/${e.id}/tickets`, { name: "Student", pricePaise: 0 })).body.id as string;
  assert.equal((await as(b)("POST", `/events/${e.id}/book`, { ticketTypeId: free, quantity: 1 })).status, 201);
  const set = await setCutoff(a, e.id, 48);
  assert.deepEqual([set.status, set.body.refundCutoffHours, set.body.refundCutoffLocked], [200, 48, false]);
});

test("an order and a new cut-off sent together both get an answer, and once the order exists the cut-off is locked", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const [o, set] = await Promise.all([startOrder(b, e), setCutoff(a, e.id, 168)]);
  assert.ok(o.status < 300, JSON.stringify(o.body));
  assert.ok([200, 409].includes(set.status), JSON.stringify(set.body));
  assert.equal((await eventRow(e.id)).refundCutoffHours, set.status === 200 ? 168 : 24);
  assert.equal((await setCutoff(a, e.id, 6)).body.error, "cutoffLocked");
});

test("an Event lead can't change the cut-off, and can send the same one back", async () => {
  const a = await join(), lead = await join();
  const e = await publish(a, { cutoff: 12 });
  const at = new Date(t.now());
  await t.db.insert(teamRoles).values({ hostId: e.hostId, role: "lead", eventId: e.id, contact: "lead@example.com", userId: lead.me.id, addedBy: a.me.id, addedAt: at, acceptedAt: at, startedAt: at });
  const no = await setCutoff(lead, e.id, 48);
  assert.deepEqual([no.status, no.body.error, no.body.message], [403, "adminOnly", "An Admin sets the refund cut-off."]);
  const rest = await as(lead)("PATCH", `/events/${e.id}/rest`, { refundCutoffHours: 48 });
  assert.deepEqual([rest.status, rest.body.error, rest.body.eventId], [403, "adminOnly", e.id]);
  assert.equal((await as(lead)("PATCH", `/events/${e.id}`, { refundCutoffHours: 12, about: "From the lead" })).status, 200);
  assert.equal((await eventRow(e.id)).refundCutoffHours, 12);
});

test("a series: publish and Add dates carry it; the rest saves on every date, or on none once one has sold, naming the day", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { startIn: 2 * DAY, cutoff: 12, dates: 20 });
  const seriesId = (await eventRow(e.id)).seriesId!;
  const dates = () => t.db.select().from(events).where(eq(events.seriesId, seriesId)).orderBy(asc(events.seriesIndex));
  const hours = async () => (await dates()).map((d) => d.refundCutoffHours);
  assert.deepEqual(await hours(), Array(12).fill(12));
  const rest = (id: string, body: object) => as(a)("PATCH", `/events/${id}/rest`, body);
  const all = await dates();
  assert.equal((await rest(all[1]!.id, { refundCutoffHours: 168 })).status, 200);
  assert.deepEqual(await hours(), [12, ...Array(11).fill(168)]);
  // Date 5 sells: the whole edit is refused, nothing else in it saved; from date 6 on it still changes.
  const tier = (await as(a)("GET", `/events/${all[5]!.id}/tickets`)).body[0].id as string;
  await buy(b, { id: all[5]!.id, hostId: e.hostId, tier });
  const before = await dates();
  const no = await rest(all[1]!.id, { refundCutoffHours: 48, about: "Nope" });
  const day = all[5]!.startsAt!.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  assert.deepEqual([no.status, no.body.error, no.body.eventId], [409, "cutoffLocked", all[5]!.id]);
  assert.ok(no.body.message.startsWith(`${day}: `), no.body.message);
  assert.deepEqual(await dates(), before);
  assert.equal((await rest(all[1]!.id, { refundCutoffHours: 168, about: "Same" })).status, 200);
  assert.equal((await rest(all[6]!.id, { refundCutoffHours: 48 })).status, 200);
  t.tick(2 * DAY + 3 * HOUR);
  assert.equal((await as(a)("POST", `/series/${seriesId}/more`)).status, 201);
  assert.deepEqual((await hours()).slice(5), [168, ...Array(7).fill(48)]);
});

test("a copy takes the cut-off of an event that has sold, and can change it", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { cutoff: 48 });
  const { bookingId } = await buy(b, e);
  assert.equal((await as(b)("GET", `/me/tickets/${bookingId}`)).body.event.refundCutoffHours, 48);
  const c = (await as(a)("POST", `/events/${e.id}/copy`)).body;
  assert.equal(c.refundCutoffHours, 48);
  assert.equal((await setCutoff(a, c.id, 6)).status, 200);
});

// Asks straight in the tables: each its own buyer, booking and payment, all on one event.
const bulkAsks = async (e: E, n: number, createdAt: Date) => {
  const buyers = await t.db.insert(users).values(Array.from({ length: n }, () => ({ name: "Bulk Buyer" }))).returning({ id: users.id });
  const made = await t.db
    .insert(bookings)
    .values(buyers.map((u) => ({ userId: u.id, eventId: e.id, ticketTypeId: e.tier, quantity: 1, qr: randomUUID(), code: randomUUID(), createdAt })))
    .returning({ id: bookings.id, userId: bookings.userId });
  const paid = await t.db
    .insert(payments)
    .values(
      made.map((b) => ({
        kind: "ticket" as const, userId: b.userId, hostId: e.hostId, eventId: e.id, ticketTypeId: e.tier, quantity: 1, unitPricePaise: 1000, plan: "3+2" as const, buyerFeeBps: 300, buyerFeePaise: 30,
        commissionBps: 200, commissionPaise: 20, feeIncluded: false, amountPaise: 1030, razorpayOrderId: `order_${randomUUID()}`, status: "paid" as const, bookingId: b.id, createdAt, updatedAt: createdAt,
      })),
    )
    .returning({ id: payments.id, bookingId: payments.bookingId });
  return t.db
    .insert(refundRequests)
    .values(paid.map((p) => ({ bookingId: p.bookingId!, paymentId: p.id, eventId: e.id, reason: "Can't make it", amountPaise: 1000, createdAt, updatedAt: createdAt })))
    .returning({ id: refundRequests.id });
};

test("the queue's SQL and decides agree: each cut-off at its exact moment, 3 days after the ask, and a host that can't answer", async () => {
  const e = await publish(await join());
  const createdAt = new Date(t.now());
  const [ask] = await bulkAsks(e, 1, createdAt);
  const inQueue = async (now: number) =>
    (await t.db.select({ id: refundRequests.id }).from(refundRequests).innerJoin(events, eq(events.id, refundRequests.eventId)).innerJoin(hosts, eq(hosts.id, events.hostId)).where(and(eq(refundRequests.id, ask!.id), ORBITS(now)))).length === 1;
  let orbit = 0, cases = 0;
  for (const hours of REFUND_CUTOFFS)
    // The cut-off well after 3 days, exactly at 3 days, a day after the ask, and before it.
    for (const startIn of [hours * HOUR + 10 * DAY, hours * HOUR + 3 * DAY, hours * HOUR + DAY, hours * HOUR - MIN]) {
      const startsAt = new Date(createdAt.getTime() + startIn);
      await t.db.update(events).set({ startsAt, endsAt: new Date(startsAt.getTime() + HOUR), refundCutoffHours: hours }).where(eq(events.id, e.id));
      const edge = hostUntil(createdAt, startsAt, hours).getTime();
      for (const hostStatus of ["live", "paused", "suspended", "archived"] as const) {
        await t.db.update(hosts).set({ status: hostStatus }).where(eq(hosts.id, e.hostId));
        for (const now of [createdAt.getTime(), edge - 1, edge, edge + 1]) {
          const want = decides({ createdAt, startsAt, hours, hostStatus }, now) === "orbit";
          assert.equal(await inQueue(now), want, JSON.stringify({ hours, startIn, hostStatus, past: now - edge }));
          cases++;
          if (want) orbit++;
        }
      }
    }
  assert.ok(orbit > 0 && orbit < cases);
  await t.db.delete(refundRequests).where(eq(refundRequests.id, ask!.id));
});

test("Galaxy's queue past 500 open asks the host still holds: Orbit's all show, paged with the total the Dashboard counts", async () => {
  const a = await join(), b = await join(), s = await join();
  await give(s);
  const read = async (qs = "") => (await as(s)("GET", `/galaxy/money/refund-requests${qs}`)).body;
  const before = (await read("?page=1")).total as number;
  // 510 the host's to answer, older than the 60 that are Orbit's, asked inside the last day.
  const held = await publish(a), late = await publish(a, { startIn: 20 * HOUR });
  await bulkAsks(held, 510, new Date(t.now() - 2 * HOUR));
  const mine = new Set((await bulkAsks(late, 60, new Date(t.now() - HOUR))).map((x) => x.id));
  const total = before + 60;
  const seen: RefundAsk[] = [];
  for (let page = 1; page <= Math.ceil(total / 50); page++) {
    const r = await read(`?page=${page}`);
    assert.deepEqual([r.total, r.page, r.pageSize], [total, page, 50]);
    seen.push(...r.asks);
  }
  assert.deepEqual([seen.length, new Set(seen.map((x) => x.id)).size], [total, total]);
  assert.ok(seen.every((x) => x.decides === "orbit"));
  assert.equal(seen.filter((x) => mine.has(x.id)).length, 60);
  assert.deepEqual(seen.map((x) => x.createdAt), seen.map((x) => x.createdAt).sort()); // oldest first
  assert.deepEqual(await read(), seen); // without page, the same as an array
  assert.equal((await as(s)("GET", "/galaxy/dashboard")).body.waiting.refundAsks, total);
  assert.equal((await as(b)("GET", "/galaxy/money/refund-requests?page=1")).status, 404);
});
