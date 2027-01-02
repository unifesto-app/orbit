import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import sharp from "sharp";
import { type ClaimOffer, type PublicEvent, type Ticket } from "@orbit/contract";
import { runDeletions } from "./auth/deletion.ts";
import { testApp } from "./testkit.ts";
import { bookings, events, payments, staffGrants, ticketTypes, users } from "./db/schema.ts";
import { razorpay, type RzPayment, type RzRefund } from "./payments/razorpay.ts";

// Hackathon teams (APP23): team tickets, names, teammates and the door. Razorpay is a fake fetch, as in claims.test.ts.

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
const publish = async (pricePaise = 0, more: Record<string, unknown> = {}, quantity: number | null = null, startIn = 5 * DAY) => {
  const u = await join("Hosty Host");
  const hostId = ((await as(u)("POST", "/hosts", { name: `Claim Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string }).id;
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "hackathons", details: { teamMin: 2, teamMax: 4 }, startsAt: iso(startIn), endsAt: iso(startIn + 2 * HOUR), place, ...more })).status, 200);
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "Team", pricePaise, quantity, team: true });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  assert.equal((await as(u)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, slug: e.slug, hostId, host: u, tier: tier.body.id as string };
};
type E = Awaited<ReturnType<typeof publish>>;
let pn = 0;
const tryBook = (u: P, e: E, quantity: number, teamName?: string, ticketTypeId = e.tier) => as(u)("POST", `/events/${e.id}/book`, { ticketTypeId, quantity, teamName });
const book = async (u: P, e: E, quantity: number, teamName: string) => {
  const r = await tryBook(u, e, quantity, teamName);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as Ticket;
};
const order = async (u: P, e: E, quantity: number, teamName?: string) => as(u)("POST", `/events/${e.id}/pay`, { ticketTypeId: e.tier, quantity, teamName });
const verify = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const paid = { id: `pay_t${++pn}`, order_id: o.orderId, status: "captured", amount: o.amountPaise, fee: 2832, tax: 432 };
  rzState.captured.set(o.orderId, [paid]);
  return (await as(u)("POST", `/payments/${o.orderId}/verify`, { paymentId: paid.id, signature: sign(KEY.keySecret, `${o.orderId}|${paid.id}`) })).body;
};
const settle = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const v = await verify(u, o);
  return [v.status, v.reason];
};
const pay = async (u: P, o: { orderId: string; amountPaise: number }) => {
  const v = await verify(u, o);
  assert.equal(v.status, "paid", JSON.stringify(v));
  return get(u, v.bookingId);
};
const page = async (e: E) => (await t.call("GET", `/public/events/${e.slug}`)).body as PublicEvent;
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

test("a lead books a team; teammates claim seats, see each other's first names, and can't pass a seat on", async () => {
  const e = await publish();
  assert.deepEqual((await page(e)).tiers[0]!.team, { min: 2, max: 4 });
  const a = await join("Aarav Mehta"), b = await join("Bina Rao"), c = await join("Charan Das");
  assert.equal((await tryBook(a, e, 3)).body.error, "teamName");
  assert.equal((await tryBook(a, e, 1, "Nova")).body.error, "teamSize");
  assert.equal((await tryBook(a, e, 5, "Nova")).body.error, "teamSize");
  for (const bad of ["  ", "!!!", "x".repeat(41), "No\u202eva"]) assert.equal((await tryBook(a, e, 3, bad)).status, 400, bad);
  const mine = await book(a, e, 3, " Nova ");
  assert.deepEqual(mine.team, { name: "Nova", lead: true, open: 2, short: 1, members: [{ name: "Aarav", lead: true, you: true }] });
  const link = await share(a, mine.id);
  const offer = (await t.call("POST", "/public/claim", { link })).body as ClaimOffer;
  assert.deepEqual([offer.team, offer.whole], ["Nova", false]);
  const tb = await take(b, link);
  assert.deepEqual(tb.team, { name: "Nova", lead: false, open: 1, short: 0, members: [{ name: "Aarav", lead: true, you: false }, { name: "Bina", lead: false, you: true }] });
  assert.equal(tb.claimable, 0);
  assert.equal((await as(b)("POST", `/me/tickets/${tb.id}/claim-link`)).body.error, "teamSeat");
  await take(c, link);
  const full = await get(a, mine.id);
  assert.deepEqual([full.quantity, full.team!.open, full.claimable, full.claimLink], [1, 0, 0, null]);
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/claim-link`)).body.error, "teamSeat");
  // One team, however many hold a ticket on it.
  assert.equal((await page(e)).teams, 1);
  assert.equal(await seats(e), 3);
  // The host asks for bigger teams later: this one stands, with nobody to find.
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { details: { teamMin: 4, teamMax: 4 } })).status, 200);
  assert.equal((await get(a, mine.id)).team!.short, 0);
  // Leaving gives the seat back to the lead.
  assert.equal((await as(b)("POST", `/me/tickets/${tb.id}/cancel`)).status, 200);
  assert.equal((await get(a, mine.id)).team!.open, 1);
  assert.equal((await get(b, tb.id)).team, null);
});

test("one team a person, nobody running it on one, and one team of a name whatever its capitals", async () => {
  const e = await publish();
  const a = await join(), b = await join(), c = await join();
  assert.equal((await tryBook(e.host, e, 2, "Hosts")).body.error, "runsIt");
  const mine = await book(a, e, 2, "Nova");
  const other = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Late team", pricePaise: 0, team: true })).body.id as string;
  assert.equal((await tryBook(a, e, 2, "Again", other)).body.error, "onTeam"); // another ticket type, still one team
  assert.equal((await tryBook(b, e, 2, "NOVA")).body.error, "teamTaken");
  const theirs = await book(b, e, 2, "Pebble");
  const link = await share(b, theirs.id);
  assert.equal((await claim(a, link)).body.error, "booked");
  assert.equal((await claim(e.host, link)).body.error, "runsIt");
  const onOther = await tryBook(c, e, 2, "Kite", other);
  assert.equal(onOther.status, 201);
  assert.equal((await claim(c, link)).body.error, "onTeam");
  // The lead renames it, for everyone; nobody else does, and not to a taken name.
  const d = await join(), td = await take(d, await share(a, mine.id));
  const rename = (u: P, id: string, name: string) => as(u)("PUT", `/me/tickets/${id}/team`, { name });
  assert.equal((await rename(d, td.id, "Mine")).body.error, "notLead");
  assert.equal((await rename(b, mine.id, "Mine")).status, 404);
  assert.equal((await rename(a, mine.id, "pebble")).body.error, "teamTaken");
  assert.equal((await rename(a, mine.id, "nova")).body.team.name, "nova"); // its own, in other capitals
  assert.equal((await rename(a, mine.id, "Comet")).body.team.name, "Comet");
  assert.equal((await get(d, td.id)).team!.name, "Comet");
  assert.equal((await page(e)).teams, 3);
  // Two at once on one name, on two ticket types, so only the names' own lock is between them: one gets it.
  const [x, y] = [await join(), await join()];
  const both = await Promise.all([tryBook(x, e, 2, "Same"), tryBook(y, e, 2, "same", other)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
});

test("the lead cancelling ends the team, unless someone on it is in; an ordinary ticket is untouched by any of it", async () => {
  const e = await publish(0, {}, null, 12 * HOUR); // its door is open
  const a = await join(), b = await join();
  const mine = await book(a, e, 2, "Nova"), tb = await take(b, await share(a, mine.id));
  assert.equal((await admit(e, tb.id)).status, 200);
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/cancel`)).body.error, "checkedIn");
  assert.equal((await as(e.host)("POST", `/hosts/${e.hostId}/check-in/${tb.id}/undo`, { from: 1, total: 0 })).status, 200);
  assert.equal((await as(a)("POST", `/me/tickets/${mine.id}/cancel`)).status, 200);
  assert.equal((await get(b, tb.id)).status, "cancelled");
  assert.deepEqual(told(b, "seatTakenBack").map((n) => [n.data?.team, n.data?.refunded]), [["Nova", false]]);
  assert.equal(await seats(e), 0);
  await book(b, e, 2, "Nova"); // the name and the person are free again
  const visitor = (await as(e.host)("POST", `/events/${e.id}/tickets`, { name: "Visitor", pricePaise: 0 })).body.id as string;
  const v = (await tryBook(a, e, 3, "Dropped", visitor)).body as Ticket;
  assert.deepEqual([v.team, v.quantity], [null, 3]);
  assert.equal((await page(e)).teams, 1); // visitors aren't a team
});

test("the door: a team's ticket lets in its holder alone, and says how many seats nobody claimed", async () => {
  const e = await publish(0, {}, null, 12 * HOUR);
  const a = await join("Aarav Mehta"), b = await join();
  const mine = await book(a, e, 3, "Nova");
  const r = (await as(e.host)("POST", `/hosts/${e.hostId}/check-in/scan`, { eventId: e.id, text: mine.qr })).body;
  assert.equal(r.result, "in");
  assert.deepEqual([r.guest.quantity, r.guest.admitted, r.guest.team], [1, 1, { name: "Nova", lead: true, open: 2 }]);
  assert.equal(await scan(e, mine.qr!), "already");
  assert.equal((await as(e.host)("POST", `/hosts/${e.hostId}/check-in/${mine.id}/admit`, { from: 1, total: 3 })).body.admitted, 1);
  const tb = await take(b, await share(a, mine.id)); // claimed at the door
  assert.equal(await scan(e, tb.qr!), "in");
  const found = (await as(e.host)("GET", `/hosts/${e.hostId}/events/${e.id}/guests?q=nova`)).body.guests;
  assert.equal(found.length, 2);
  assert.equal((await t.call("POST", "/public/ticket", { link: mine.link })).body.quantity, 1);
  assert.equal((await t.call("POST", "/public/ticket", { link: mine.link })).body.teamOpen, 1);
  assert.equal((await get(a, mine.id)).quantity, 1); // so an app from before teams says Admits 1 too
});

test("a paid team: the name goes with the order, a taken one never loses the seats, and a refund ends the team", async () => {
  const e = await publish(20000);
  const a = await join(), b = await join(), c = await join();
  assert.equal((await order(a, e, 2)).body.error, "teamName");
  const first = await order(a, e, 2, "Nova");
  const again = await order(a, e, 2, "Comet");
  assert.deepEqual([again.body.orderId, again.body.already], [first.body.orderId, true]); // the same order, renamed
  const rival = await order(b, e, 2, "comet"); // nobody has it yet: neither has paid
  assert.equal(rival.status, 201);
  const mine = await pay(a, again.body);
  assert.equal(mine.team!.name, "Comet");
  assert.equal((await pay(b, rival.body)).team!.name, "comet 2");
  assert.equal((await order(c, e, 2, "COMET")).body.error, "teamTaken");
  const tc = await take(c, await share(a, mine.id));
  const staff = await join();
  await t.db.insert(staffGrants).values({ userId: staff.me.id, roleId: t.roles.money, addedBy: staff.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  assert.equal((await as(staff)("POST", `/galaxy/bookings/${mine.id}/cancel`, { reason: "They wrote in" })).body.refunded, true);
  assert.equal((await get(c, tc.id)).status, "cancelled");
  // The team size changed while they paid: back too.
  const g = await join(), small = await order(g, e, 2, "Small");
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { details: { teamMin: 3, teamMax: 4 } })).status, 200);
  assert.deepEqual(await settle(g, small.body), ["refundPending", "teamSize"]);
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { details: { teamMin: 2, teamMax: 4 } })).status, 200);
  // Paying for a team while joining another: the money goes back, saying why.
  const f = await join(), late = await order(f, e, 2, "Late");
  await take(f, await share(b, (await as(b)("GET", "/me/tickets")).body.upcoming[0].id));
  assert.deepEqual(await settle(f, late.body), ["refundPending", "onTeam"]);
  assert.equal(told(f, "paidTwice").length, 0);
  // An order made while the ticket was an ordinary one, paid once it's a team's: seats, and a name to change.
  const plain = await publish(20000);
  assert.equal((await as(plain.host)("PATCH", `/events/${plain.id}/tickets/${plain.tier}`, { team: false })).status, 200);
  const o = await order(a, plain, 2);
  assert.equal((await as(plain.host)("PATCH", `/events/${plain.id}/tickets/${plain.tier}`, { team: true })).status, 200);
  assert.match((await pay(a, o.body)).team!.name, /^Team \w{4}$/);
  assert.equal((await as(plain.host)("PATCH", `/events/${plain.id}/tickets/${plain.tier}`, { team: false })).body.error, "hasBookings");
});

test("seats left: sold out once the smallest team won't fit; an 18+ hackathon takes teams, each member old enough", async () => {
  const e = await publish(0, { minAge: 18 }, 5);
  assert.equal((await page(e)).tiers[0]!.perPersonLimit, 4);
  const a = await join(), b = await join();
  const mine = await book(a, e, 4, "Nova");
  assert.equal((await page(e)).tiers[0]!.left, 0); // 1 left, and a team is 2
  assert.equal((await tryBook(b, e, 2, "Pebble")).body.error, "fewLeft");
  const link = await share(a, mine.id);
  assert.equal((await take(b, link)).team!.name, "Nova");
});

test("the lead cancelling as a teammate leaves: neither waits on the other, and the team is gone", async () => {
  for (let i = 0; i < 4; i++) {
    const e = await publish();
    const a = await join(), b = await join();
    const mine = await book(a, e, 2, "Nova"), tb = await take(b, await share(a, mine.id));
    const [lead, mate] = await Promise.all([as(a)("POST", `/me/tickets/${mine.id}/cancel`), as(b)("POST", `/me/tickets/${tb.id}/cancel`)]);
    assert.equal(lead.status, 200);
    assert.ok([200, 409].includes(mate.status), `${mate.status}`);
    assert.equal(await seats(e), 0);
  }
});

test("ordinary seats booked before the event was a hackathon aren't a team; an under-age teammate is refused", async () => {
  const e = await publish(0, { category: "meetups" });
  const a = await join(), b = await join();
  const plain = (await tryBook(a, e, 2)).body as Ticket;
  await take(b, await share(a, plain.id));
  assert.equal((await as(e.host)("PATCH", `/events/${e.id}`, { category: "hackathons", details: { teamMin: 2, teamMax: 4 } })).status, 200);
  assert.equal((await tryBook(b, e, 2, "Nova")).body.error, "booked");
  const grown = await publish(0, { minAge: 21 });
  const c = await join(), young = await join("Tara Sen", `${new Date(t.now()).getUTCFullYear() - 19}-01-01`);
  const link = await share(c, (await book(c, grown, 2, "Nova")).id);
  assert.equal((await claim(young, link)).body.error, "tooYoung");
});

test("a lead's account goes after the event: teammates keep their ticket, under a plain team name", async () => {
  const e = await publish(0, {}, null, 12 * HOUR);
  const a = await join(), b = await join();
  const mine = await book(a, e, 2, "Riya's Avengers"), tb = await take(b, await share(a, mine.id));
  t.tick(2 * DAY);
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now()) }).where(eq(users.id, a.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  const [row] = await t.db.select().from(bookings).where(eq(bookings.id, tb.id));
  assert.deepEqual([row!.status, /^Team \w{4}$/.test(row!.teamName!)], ["confirmed", true]);
});

test("a deleted lead's team ends; a copy keeps the team ticket; off a hackathon it's an ordinary one", async () => {
  const e = await publish(0, {}, null, 60 * DAY);
  const a = await join(), b = await join();
  const mine = await book(a, e, 2, "Nova"), tb = await take(b, await share(a, mine.id));
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now()), deletionDueAt: new Date(t.now()) }).where(eq(users.id, a.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  assert.equal((await get(b, tb.id)).status, "cancelled");
  const copy = (await as(e.host)("POST", `/events/${e.id}/copy`)).body.id as string;
  assert.equal((await as(e.host)("GET", `/events/${copy}/tickets`)).body[0].team, true);
  const meet = await publish(0, { category: "meetups" });
  assert.equal((await page(meet)).tiers[0]!.team, undefined);
  assert.equal((await tryBook(b, meet, 1, "Ignored")).body.team, null);
});

test("a team's payment that failed and lands late still books the team, an ordinary ticket booked since or not", async () => {
  const e = await publish(20000), a = await join();
  const [team] = await t.db.select().from(ticketTypes).where(eq(ticketTypes.id, e.tier));
  const [watch] = await t.db.insert(ticketTypes).values({ ...team!, id: randomUUID(), name: "Visitor", team: false }).returning();
  const o = (await order(a, e, 2, "Nova")).body;
  await t.db.update(payments).set({ status: "failed" }).where(eq(payments.razorpayOrderId, o.orderId));
  t.tick(60_000);
  await pay(a, (await order(a, { ...e, tier: watch!.id }, 1)).body);
  t.tick(60_000);
  assert.equal((await pay(a, o)).team!.name, "Nova");
  assert.equal(await seats(e), 3);
});
