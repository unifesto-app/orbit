import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { type EventCard, hiddenFrom, type Ticket } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { testApp } from "./testkit.ts";
import { bookings, events, payments, staffGrants, users } from "./db/schema.ts";
import { pollPayments } from "./payments/routes.ts";
import { sweepNames } from "./seats.ts";
import { sweepWaitlist } from "./waitlist.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";

// 21+ events (APP17) and a fest group's names (APP18). Razorpay is a fake fetch, as in claims.test.ts.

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

const rz = razorpay({ ...KEY, fetch: fakeFetch });
let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp({ razorpay: rz, festNames: true })));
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
const publish = async (pricePaise = 0, startIn = 5 * DAY, quantity: number | null = null, more: object = {}, kind = "fests") => {
  const u = await join("Hosty Host");
  const hostId = ((await as(u)("POST", "/hosts", { name: `Claim Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: kind, ...more, startsAt: iso(startIn), endsAt: iso(startIn + 2 * HOUR), place })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise, quantity });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, slug: e.slug, hostId, host: u, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;

let pn = 0;
const book = (u: P, e: E, quantity = 1, names?: string[]) => as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity, names });
const order = (u: P, e: E, quantity = 1, names?: string[]) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity, names });
// The money lands on an order: the app's verify.
const pay = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const paid = { id: `pay_f${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  return (await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) })).body as { status: string; bookingId: string; reason?: string };
};
const get = async (u: P, id: string) => (await as(u)("GET", `/me/tickets/${id}`)).body as Ticket;
const guests = async (e: E, q = "") => (await as(e.host)("GET", `/hosts/${e.hostId}/events/${e.id}/guests?q=${encodeURIComponent(q)}`)).body;
const scan = async (e: E, text: string) => (await as(e.host)("POST", `/hosts/${e.hostId}/check-in/scan`, { eventId: e.id, text })).body;
const stored = async (id: string) => (await t.db.select().from(bookings).where(eq(bookings.id, id)))[0]!;
// A birthday `years` ago, `days` from today in India.
const born = (years: number, days = 0) => {
  const d = new Date(t.now() + 5.5 * HOUR + days * DAY).toISOString().slice(0, 10);
  return `${Number(d.slice(0, 4)) - years}${d.slice(4)}`.replace("-02-29", "-02-28");
};

test("a 21+ event books only for 21 and over, one ticket each, free or paid", async () => {
  const free = await publish(0, 5 * DAY, null, { minAge: 21 }), paid = await publish(50_000, 5 * DAY, null, { minAge: 21 });
  const young = await join("Young", born(21, 1)), today = await join("Birthday", born(21));
  for (const r of [await book(young, free), await order(young, paid)]) assert.deepEqual([r.status, r.body.error, r.body.message], [403, "tooYoung", "This event is for people 21 and over."]);
  for (const r of [await book(today, free, 2), await order(today, paid, 2)]) assert.deepEqual([r.status, r.body.error], [409, "tooMany"]);
  assert.equal((await book(today, free)).status, 201);
  assert.equal((await pay(today, (await order(today, paid)).body)).status, "paid");
  // One each is one an event, not one of each type: booked or claimed.
  const day = (await as(free.host)("POST", `/events/${free.id}/tickets`, { name: "Day", pricePaise: 0, quantity: null })).body.id as string;
  assert.equal((await as(today)("POST", `/events/${free.id}/book`, { ticketTypeId: day, quantity: 1 })).body.error, "booked");
  const other = await join();
  const pass = (await as(other)("POST", `/events/${free.id}/book`, { ticketTypeId: day, quantity: 1 })).body as Ticket;
  const link = (await as(other)("POST", `/me/tickets/${pass.id}/claim-link`)).body.claimLink;
  assert.equal((await as(today)("POST", "/me/claims", { link })).body.error, "booked");
  assert.equal((await t.call("GET", `/public/events/${free.slug}`)).body.tiers[0].perPersonLimit, 1);
  const adults = await publish(0, 5 * DAY, null, { minAge: 18 }); // everyone with an account is 18
  assert.equal((await book(young, adults)).status, 201);
});

test("an event made 21+ while someone pays: no ticket, all of it back", async () => {
  const e = await publish(50_000);
  const young = await join("Young", born(20)), two = await join("Old Enough");
  const o = (await order(young, e)).body, o2 = (await order(two, e, 2)).body;
  await t.db.update(events).set({ minAge: 21 }).where(eq(events.id, e.id));
  const r = await pay(young, o), r2 = await pay(two, o2);
  assert.deepEqual([r.status, r.bookingId, r.reason], ["refundPending", null, "tooYoung"]);
  assert.deepEqual([r2.status, r2.bookingId, r2.reason], ["refundPending", null, "tooMany"]);
  assert.deepEqual(rzState.refunds.slice(-2).map((x) => x.amount), [o.amountPaise, o2.amountPaise]);
});

test("every list's cards carry the age; followers and the waitlist under 21 are never told; the door knows", async () => {
  const e = await publish(0, 2 * DAY, 1, { minAge: 21 });
  const young = await join("Young", born(20)), old = await join();
  const near = (await t.call("GET", "/public/discover")).body.elsewhere as EventCard[];
  const card = near.find((x) => x.id === e.id)!;
  assert.equal(card.minAge, 21);
  assert.deepEqual([hiddenFrom(card, { dob: born(20) }, t.now()), hiddenFrom(card, { dob: null }, t.now()), hiddenFrom(card, { dob: born(21) }, t.now()), hiddenFrom(card, null, t.now())], [true, true, false, false]);
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.askNames, false);
  assert.equal((await guests(e)).minAge, 21);

  assert.equal((await book(old, e)).status, 201); // sold out
  const wait = (u: P) => as(u)("PUT", `/me/waitlist/${e.id}`, { quantity: 1 });
  assert.equal((await wait(young)).body.error, "tooYoung");
  await t.db.update(events).set({ minAge: null }).where(eq(events.id, e.id));
  const older = await join();
  for (const u of [young, older]) assert.equal((await wait(u)).status, 200);
  await t.db.update(events).set({ minAge: 21 }).where(eq(events.id, e.id));
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.eventId, e.id));
  const kept: string[] = [];
  await sweepWaitlist(t.db, async (n) => void kept.push((n.to as { userId: string }).userId), t.now());
  assert.deepEqual(kept, [older.me.id]);

  for (const u of [young, older]) assert.ok((await as(u)("POST", `/hosts/${e.hostId}/follow`)).status < 300);
  const d = (await as(e.host)("POST", `/hosts/${e.hostId}/events`, { title: "Wine Night" })).body as { id: string };
  const [src] = await t.db.select().from(events).where(eq(events.id, e.id));
  await t.db.update(events).set({ category: "events", startsAt: src!.startsAt, endsAt: src!.endsAt, venue: src!.venue, address: src!.address, area: src!.area, city: src!.city, lat: src!.lat, lng: src!.lng, poster: src!.poster, minAge: 21 }).where(eq(events.id, d.id));
  await as(e.host)("POST", `/events/${d.id}/tickets`, { name: "General", pricePaise: 0, quantity: null });
  assert.equal((await as(e.host)("POST", `/events/${d.id}/publish`)).status, 200);
  const told = () => t.notices.filter((x) => x.kind === "followedHostEvent" && x.key === d.id).map((x) => (x.to as { userId: string }).userId);
  for (let i = 0; i < 50 && !told().includes(older.me.id); i++) await new Promise((r) => setTimeout(r, 20));
  await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(told(), [older.me.id]);
});

test("a fest books the group by name: seen by the booker and the host's door only", async () => {
  const e = await publish(0, 12 * HOUR, 5);
  const a = await join("Aarav Mehta");
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.askNames, true);
  for (const names of [["Bina"], ["Bina", "Chetan", "Dev"], ["Bina", " "], ["Bina", "x".repeat(61)], ["Bina", "a\nb"], ["Bina", "\u200b"], ["Bina", "\u202eanib"], ["Bina", "123"], ["Bina", "fuck"]]) assert.equal((await book(a, e, 3, names)).status, 400);
  const tk = (await book(a, e, 3, [" Bina ", "Chetan Rao"])).body as Ticket;
  assert.deepEqual([tk.quantity, tk.names, tk.claimable], [3, ["Bina", "Chetan Rao"], 0]);
  assert.equal((await as(a)("POST", `/me/tickets/${tk.id}/claim-link`)).body.error, "named");
  assert.doesNotMatch(JSON.stringify((await t.call("POST", "/public/ticket", { link: tk.link })).body), /Bina|Chetan/);

  assert.deepEqual((await guests(e, "chetan")).guests.map((g: { name: string; names: string[] }) => [g.name, g.names]), [["Aarav Mehta", ["Bina", "Chetan Rao"]]]);
  assert.deepEqual((await guests(e, "%%")).guests, []);
  const s = await scan(e, tk.qr!);
  assert.deepEqual([s.result, s.guest.names], ["ask", ["Bina", "Chetan Rao"]]);

  const b = await join();
  const old = (await book(b, e, 2)).body as Ticket; // an app from before names
  assert.deepEqual([old.quantity, old.names, old.claimable], [2, [], 1]);
  assert.equal("names" in (await guests(e, old.code!)).guests[0], false);
});

test("names are asked, and taken at booking, only on a fest with one ticket type and no age", async () => {
  const a = await join();
  const comedy = await publish(0, 5 * DAY, null, {}, "comedy"), adults = await publish(0, 5 * DAY, null, { minAge: 18 }), two = await publish();
  await as(two.host)("POST", `/events/${two.id}/tickets`, { name: "Day pass", pricePaise: 0, quantity: null });
  for (const e of [comedy, adults, two]) assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.askNames, false);
  for (const e of [comedy, two]) assert.deepEqual((await book(a, e, 2, ["Bina"])).body.names, []);
});

test("the booker renames people, and removes them from a free booking, which frees the seats", async () => {
  const e = await publish(0, 12 * HOUR, 3), paid = await publish(50_000);
  const a = await join(), b = await join();
  const tk = (await book(a, e, 3, ["Bina", "Chetan"])).body as Ticket;
  const put = (u: P, id: string, names: string[]) => as(u)("PUT", `/me/tickets/${id}/names`, { names });
  assert.equal((await put(b, tk.id, ["X", "Y"])).status, 404);
  assert.equal((await put(a, tk.id, ["Bina", "Chetan", "Dev"])).body.error, "tooMany");
  assert.deepEqual((await put(a, tk.id, ["Bina Rao", "Chetan"])).body.names, ["Bina Rao", "Chetan"]);
  const less = (await put(a, tk.id, ["Bina Rao"])).body as Ticket;
  assert.deepEqual([less.quantity, less.names, less.qr], [2, ["Bina Rao"], tk.qr]);
  assert.equal((await book(b, e)).status, 201); // the freed seat
  const o = (await order(a, paid, 2, ["Bina"])).body;
  const bought = await get(a, (await pay(a, o)).bookingId);
  assert.equal((await put(a, bought.id, [])).body.error, "notFree");
  assert.deepEqual((await put(a, bought.id, ["Dev"])).body.names, ["Dev"]);
  assert.equal((await as(e.host)("POST", `/hosts/${e.hostId}/check-in/${tk.id}/admit`, { from: 0, total: 1 })).status, 200);
  assert.equal((await put(a, tk.id, ["Eva"])).body.error, "checkedIn");
  const c = await join(), f = await publish(0, HOUR);
  const late = (await book(c, f, 2, ["Bina"])).body as Ticket;
  t.tick(HOUR + 1);
  assert.equal((await put(c, late.id, ["Dev"])).body.error, "started");
});

test("a paid group's names wait on the order, follow a change, and move to the ticket", async () => {
  const e = await publish(50_000);
  const a = await join();
  const o = (await order(a, e, 2, ["Bina"])).body;
  const again = (await order(a, e, 2, ["Chetan"])).body;
  assert.deepEqual([again.orderId, again.already], [o.orderId, true]);
  const tk = await get(a, (await pay(a, o)).bookingId);
  assert.deepEqual([tk.quantity, tk.names], [2, ["Chetan"]]);
  assert.deepEqual((await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)))[0]!.names, []);
});

test("names go 30 days after the event, with a cancelled booking, an unpaid order and a deleted account", async () => {
  const e = await publish(0, HOUR), next = await publish(0, 20 * DAY), paid = await publish(50_000, 50 * DAY);
  const a = await join(), b = await join();
  const went = (await book(a, e, 2, ["Bina"])).body as Ticket, off = (await book(a, next, 2, ["Chetan"])).body as Ticket, on = (await book(b, next, 2, ["Dev"])).body as Ticket;
  const o = (await order(a, paid, 2, ["Eva"])).body;
  const of = async () => (await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)))[0]!.names;
  assert.equal((await as(a)("POST", `/me/tickets/${off.id}/cancel`)).status, 200);
  await sweepNames(t.db, t.now() + DAY);
  assert.deepEqual([(await stored(went.id)).names, (await stored(off.id)).names, (await stored(on.id)).names, await of()], [["Bina"], [], ["Dev"], ["Eva"]]);
  await pollPayments({ db: t.db, rz, notify: async () => {}, now: t.now() + HOUR });
  await sweepNames(t.db, t.now() + DAY);
  assert.deepEqual([(await t.db.select().from(payments).where(eq(payments.razorpayOrderId, o.orderId)))[0]!.status, await of()], ["expired", ["Eva"]]); // late money may still come
  await sweepNames(t.db, t.now() + 3 * DAY);
  assert.deepEqual([(await stored(went.id)).names, await of()], [["Bina"], []]);
  await sweepNames(t.db, t.now() + 30 * DAY);
  assert.deepEqual((await stored(went.id)).names, ["Bina"]); // 30 days from its end, not its start
  await sweepNames(t.db, t.now() + 30 * DAY + 4 * HOUR);
  assert.deepEqual([(await stored(went.id)).names, (await stored(on.id)).names], [[], ["Dev"]]);

  const left = (await order(b, paid, 2, ["Farah"])).body;
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1) } as never).where(eq(users.id, b.me.id));
  await runDeletions(t.db, async () => {}, t.now());
  assert.deepEqual((await stored(on.id)).names, []);
  await sweepNames(t.db, t.now());
  assert.deepEqual((await t.db.select().from(payments).where(eq(payments.razorpayOrderId, left.orderId)))[0]!.names, []);
});

test("Orbit's staff never see the names: not on a payment, a booking or a checked-in guest", async () => {
  const e = await publish(0, 12 * HOUR), paid = await publish(50_000);
  const a = await join(), s = await join("Staff Person");
  const tk = (await book(a, e, 2, ["Zubeida"])).body as Ticket;
  await order(a, paid, 2, ["Zubeida"]);
  assert.equal((await as(e.host)("POST", `/hosts/${e.hostId}/check-in/${tk.id}/admit`, { from: 0, total: 2 })).status, 200);
  for (const f of ["hosts", "money"] as const) await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles[f], addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  for (const path of ["/galaxy/money/payments", `/galaxy/check-in/${e.id}`, `/galaxy/events/${e.id}`]) {
    const r = await as(s)("GET", path);
    assert.equal(r.status, 200, path);
    assert.doesNotMatch(JSON.stringify(r.body), /Zubeida/, path);
  }
});
