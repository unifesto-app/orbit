import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { CODE_ALPHABET, type LinkedTicket, type MyTickets, type Ticket } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { bookings, events, hosts, inboxItems, ticketTypes, users } from "./db/schema.ts";
import { runDeletions } from "./auth/deletion.ts";

// Free registration and tickets (Booking and tickets doc; P10.1, P12.1, P12.2).

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(6_000_000 + ++n * 13).padStart(9, "0")}`;
const HOUR = 3600_000, DAY = 24 * HOUR;

const join = async (p = phone()) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
let hn = 0;
const start = async (u: P) => (await as(u)("POST", "/hosts", { name: `Jam Circle ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body as { id: string; slug: string };
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
const png = () => sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
const poster = async (u: P, id: string) => {
  const form = new FormData();
  form.set("image", new File([(await png()) as BlobPart], "p.png", { type: "image/png" }));
  const res = await t.app.request(`/events/${id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal(res.status, 200);
};

// A published event with one ticket type (more with `more`), online too so it has a link; answers its tier ids.
const SECRET = "https://meet.example.com/secret-room";
const hostOf = new Map<string, { id: string }>(); // one host each: a person may only start a few
const publish = async (u: P, tier: object = {}, o: { startsIn?: number; endsIn?: number; more?: object[]; own?: boolean; noLink?: boolean } = {}) => {
  const h = o.own ? await start(u) : (hostOf.get(u.me.id) ?? hostOf.set(u.me.id, await start(u)).get(u.me.id)!);
  const e = (await as(u)("POST", `/hosts/${h.id}/events`, { title: "Open Mic Night" })).body as { id: string; slug: string };
  await poster(u, e.id);
  const set = await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(o.startsIn ?? DAY), endsAt: iso(o.endsIn ?? DAY + 2 * HOUR), place, ...(o.noLink ? {} : { online: true, onlineLink: SECRET }) });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  const tiers: string[] = [];
  for (const body of [{ name: "General", pricePaise: 0, ...tier }, ...(o.more ?? [])]) {
    const r = await as(u)("POST", `/events/${e.id}/tickets`, body);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    tiers.push(r.body.id);
  }
  const p = await as(u)("POST", `/events/${e.id}/publish`);
  assert.equal(p.status, 200, JSON.stringify(p.body));
  return { ...e, hostId: h.id, tiers };
};
type E = Awaited<ReturnType<typeof publish>>;
const book = (u: P, e: E, quantity = 1, tier = e.tiers[0]) => as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: tier, quantity });
const mine = async (u: P) => (await as(u)("GET", "/me/tickets")).body as MyTickets;
const left = async (e: E, i = 0) => (await t.call("GET", `/public/events/${e.slug}`)).body.tiers[i].left as number | null;

test("book a free ticket: 201 with the ticket, tokens shaped as the doc says, source kept", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 50 });
  const r = await book(b, e, 2);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const tk = r.body as Ticket;
  assert.equal(tk.status, "confirmed");
  assert.equal(tk.quantity, 2);
  assert.deepEqual(tk.ticketType, { id: e.tiers[0], name: "General", pricePaise: 0 });
  assert.equal(tk.event.id, e.id);
  assert.equal(tk.qr!.length, 32);
  assert.equal(tk.link!.length, 32);
  assert.match(tk.qr!, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(tk.code!.length, 8);
  for (const ch of tk.code!) assert.ok(CODE_ALPHABET.includes(ch), ch);
  assert.notEqual(tk.qr, tk.link);
  assert.equal(tk.cancelledAt, null);
  const [row] = await t.db.select().from(bookings).where(eq(bookings.id, tk.id));
  assert.equal(row!.source, "orbit");
  // A client can't set its own source (d16): whatever it sends, the booking is Orbit's.
  const other = await publish(a);
  const claimed = await as(b)("POST", `/events/${other.id}/book`, { ticketTypeId: other.tiers[0], quantity: 1, source: "host" });
  assert.equal(claimed.status, 201);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.id, claimed.body.id)))[0]!.source, "orbit");
  assert.equal(await left(e), 48);
  // Not signed in: no booking.
  assert.equal((await t.call("POST", `/events/${e.id}/book`, { ticketTypeId: e.tiers[0], quantity: 1 })).status, 401);
});

test("quantity: 1 up to the type's per-person limit and never 0 or over 10", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { perPersonLimit: 3 });
  assert.equal((await book(b, e, 0)).status, 400);
  assert.equal((await book(b, e, 11)).status, 400);
  const over = await book(b, e, 4);
  assert.equal(over.status, 409);
  assert.equal(over.body.error, "tooMany");
  assert.equal((await book(b, e, 3)).status, 201);
  const e10 = await publish(a);
  assert.equal((await book(b, e10, 10)).status, 201);
});

test("one live booking per type; another type of the same event is a second booking", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, {}, { more: [{ name: "Front row", pricePaise: 0 }] });
  assert.equal((await book(b, e)).status, 201);
  const again = await book(b, e);
  assert.equal(again.status, 409);
  assert.equal(again.body.error, "booked");
  assert.equal(again.body.message, "You already have a ticket for this.");
  assert.equal((await book(b, e, 1, e.tiers[1])).status, 201);
  assert.equal((await mine(b)).upcoming.length, 2);
});

test("never oversold: two people at once for the last seat, one gets it", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a, { quantity: 1 });
  const [x, y] = await Promise.all([book(b, e), book(c, e)]);
  assert.deepEqual([x.status, y.status].sort(), [201, 409]);
  const lost = x.status === 409 ? x : y;
  assert.equal(lost.body.error, "fewLeft");
  assert.equal(lost.body.message, "Sold out");
  assert.equal(await left(e), 0);
});

test("fewer left than asked says how many; none left is Sold out", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a, { quantity: 3 });
  assert.equal((await book(b, e, 2)).status, 201);
  const few = await book(c, e, 2);
  assert.equal(few.status, 409);
  assert.equal(few.body.message, "Only 1 left");
  assert.equal(few.body.left, 1);
  assert.equal((await book(c, e, 1)).status, 201);
  const out = await book(await join(), e, 1);
  assert.equal(out.body.message, "Sold out");
});

test("the sales window: before it opens and after it closes", async () => {
  const a = await join(), b = await join();
  const early = await publish(a, { salesStartAt: iso(HOUR) });
  const r = await book(b, early);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "notOpen");
  assert.match(r.body.message, /^Booking opens /);
  t.tick(HOUR);
  assert.equal((await book(b, early)).status, 201);
  const late = await publish(a, { salesEndAt: iso(HOUR) });
  t.tick(HOUR);
  const closed = await book(b, late);
  assert.equal(closed.status, 409);
  assert.equal(closed.body.message, "Booking has closed");
});

test("refused: cancelled, ended, draft, off-the-air host, unknown tier, a paid tier", async () => {
  const a = await join(), b = await join();
  const gone = await publish(a);
  assert.equal((await as(a)("POST", `/events/${gone.id}/cancel`, { reason: "Rain" })).status, 200);
  assert.equal((await book(b, gone)).body.error, "cancelled");

  const ended = await publish(a, {}, { startsIn: HOUR, endsIn: 2 * HOUR });
  t.tick(2 * HOUR);
  const r = await book(b, ended);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "ended");

  const h = await start(a);
  const d = (await as(a)("POST", `/hosts/${h.id}/events`, { title: "Draft" })).body;
  const dt = (await as(a)("POST", `/events/${d.id}/tickets`, { name: "General", pricePaise: 0 })).body;
  assert.equal((await as(b)("POST", `/events/${d.id}/book`, { ticketTypeId: dt.id, quantity: 1 })).status, 404);

  const paused = await publish(a, {}, { own: true });
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, paused.hostId));
  assert.equal((await book(b, paused)).status, 404);

  const other = await publish(a);
  assert.equal((await book(b, other, 1, gone.tiers[0])).status, 404); // another event's tier
  assert.equal((await as(b)("POST", "/events/not-a-uuid/book", { ticketTypeId: other.tiers[0], quantity: 1 })).status, 404);

  const paid = await publish(a, { pricePaise: 29900 });
  const p = await book(b, paid);
  assert.equal(p.status, 409);
  assert.equal(p.body.error, "paidLater");
  assert.equal(p.body.message, "Paying in the app is coming soon.");
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.userId, b.me.id))).length, 0);
});

test("upcoming soonest first until the end time; past newest first with cancelled ones", async () => {
  const a = await join(), b = await join();
  const later = await publish(a, {}, { startsIn: 3 * DAY, endsIn: 3 * DAY + HOUR });
  const soon = await publish(a, {}, { startsIn: HOUR, endsIn: 2 * HOUR });
  const dropped = await publish(a, {}, { startsIn: 2 * DAY, endsIn: 2 * DAY + HOUR });
  for (const e of [later, soon, dropped]) assert.equal((await book(b, e)).status, 201);
  const d = (await mine(b)).upcoming.find((x) => x.event.id === dropped.id)!;
  assert.equal((await as(b)("POST", `/me/tickets/${d.id}/cancel`)).status, 200);
  let m = await mine(b);
  assert.deepEqual(m.upcoming.map((x) => x.event.id), [soon.id, later.id]);
  assert.deepEqual(m.past.map((x) => [x.event.id, x.status]), [[dropped.id, "cancelled"]]);
  // On now still counts as upcoming; at the end time it's past.
  t.tick(HOUR + 1);
  assert.deepEqual((await mine(b)).upcoming.map((x) => x.event.id), [soon.id, later.id]);
  t.tick(HOUR - 1);
  m = await mine(b);
  assert.deepEqual(m.upcoming.map((x) => x.event.id), [later.id]);
  assert.deepEqual(m.past.map((x) => x.event.id), [dropped.id, soon.id]); // newest event first
  assert.equal(m.past[0]!.qr, null);
  assert.equal(m.past[0]!.code, null);
  assert.equal(m.past[0]!.link, null);
  assert.ok(m.past[1]!.qr); // an ended, confirmed booking keeps its tokens
});

test("cancel before the start frees the seat, and they can book again; after the start it's refused", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 5 }, { startsIn: HOUR, endsIn: 3 * HOUR });
  const tk = (await book(b, e, 2)).body as Ticket;
  assert.equal(await left(e), 3);
  const c = await as(b)("POST", `/me/tickets/${tk.id}/cancel`);
  assert.equal(c.status, 200);
  assert.equal(c.body.status, "cancelled");
  assert.ok(c.body.cancelledAt);
  assert.equal(c.body.link, null);
  assert.equal(c.body.onlineLink, null);
  assert.equal(await left(e), 5);
  assert.equal((await as(b)("POST", `/me/tickets/${tk.id}/cancel`)).body.error, "notNow");
  const again = (await book(b, e, 1)).body as Ticket;
  assert.notEqual(again.id, tk.id);
  t.tick(HOUR);
  const late = await as(b)("POST", `/me/tickets/${again.id}/cancel`);
  assert.equal(late.status, 409);
  assert.equal(late.body.error, "started");
});

test("a paid booking can't be cancelled here", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const tk = (await book(b, e)).body as Ticket;
  // None exist yet: made by hand.
  await t.db.update(ticketTypes).set({ pricePaise: 29900 }).where(eq(ticketTypes.id, e.tiers[0]!));
  const r = await as(b)("POST", `/me/tickets/${tk.id}/cancel`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "notFree");
});

test("only the holder reads or cancels a ticket; the online link only on your own confirmed one, never public", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a);
  const tk = (await book(b, e)).body as Ticket;
  assert.equal(tk.onlineLink, SECRET);
  const read = await as(b)("GET", `/me/tickets/${tk.id}`);
  assert.equal(read.status, 200);
  assert.equal(read.body.onlineLink, SECRET);
  assert.equal(read.body.code, tk.code);
  assert.equal((await as(c)("GET", `/me/tickets/${tk.id}`)).status, 404);
  assert.equal((await as(c)("POST", `/me/tickets/${tk.id}/cancel`)).status, 404);
  assert.equal((await as(b)("GET", "/me/tickets/nope")).status, 404);
  assert.deepEqual(await mine(c), { upcoming: [], past: [] });
  for (const path of [`/public/events/${e.slug}`, "/public/discover", "/public/search?q=open"]) {
    const body = JSON.stringify((await t.call("GET", path)).body);
    assert.ok(!body.includes(SECRET), path);
    assert.ok(!body.includes(tk.qr!) && !body.includes(tk.code!), path);
  }
});

test("a host's cancel cancels the free bookings with it", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 10 });
  const tk = (await book(b, e, 2)).body as Ticket;
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  const r = (await as(b)("GET", `/me/tickets/${tk.id}`)).body as Ticket;
  assert.equal(r.status, "cancelledByHost");
  assert.equal(r.qr, null);
  assert.equal(r.onlineLink, null);
  assert.equal(r.event.status, "cancelled");
  const m = await mine(b);
  assert.equal(m.upcoming.length, 0);
  assert.equal(m.past[0]!.status, "cancelledByHost");
});

// Cancel notices go by a notice job written with the cancel (events/routes.ts tellHolders, API30), started after the
// answer: a worker pass (deliver) waits for that run, so they're there after it.
const cancelNotices = (u: P) => t.notices.filter((x) => x.kind === "eventCancelled" && "userId" in x.to && x.to.userId === u.me.id);

test("a host's cancel tells each holder once, with the reason; not someone who cancelled their own, not twice", async () => {
  const host = await join(), a = await join(), b = await join(), c = await join();
  const e = await publish(host, { quantity: 10 }, { more: [{ name: "Balcony", pricePaise: 0, quantity: 10 }] });
  assert.equal((await book(a, e, 2, e.tiers[0])).status, 201);
  assert.equal((await book(a, e, 1, e.tiers[1])).status, 201);
  assert.equal((await book(b, e)).status, 201);
  const ct = (await book(c, e)).body as Ticket;
  assert.equal((await as(c)("POST", `/me/tickets/${ct.id}/cancel`)).status, 200);
  assert.equal((await as(host)("POST", `/events/${e.id}/cancel`, { reason: "Venue flooded" })).status, 200);
  await t.deliver();
  const [h] = await t.db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, e.hostId));
  for (const u of [a, b]) {
    const got = cancelNotices(u);
    assert.equal(got.length, 1);
    assert.equal(got[0]!.key, e.id);
    assert.deepEqual(got[0]!.data, { eventId: e.id, title: "Open Mic Night", reason: "Venue flooded", hostName: h!.name });
    const [item] = await t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, u.me.id), eq(inboxItems.kind, "eventCancelled")));
    assert.equal(item!.app, "orbit");
    assert.equal(item!.fromName, h!.name);
    assert.match(item!.text, /Venue flooded/);
    assert.deepEqual(item!.opens, { to: "ticket", event: e.id });
  }
  assert.equal(cancelNotices(c).length, 0);
  const again = await as(host)("POST", `/events/${e.id}/cancel`, { reason: "Again" });
  assert.equal(again.status, 409);
  assert.equal(again.body.error, "notNow");
  await t.deliver();
  assert.equal(cancelNotices(a).length, 1);
  assert.equal(cancelNotices(b).length, 1);
});

test("a ticket type with bookings: price locked, quantity not below taken, can't be deleted", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 10 }, { more: [{ name: "Spare", pricePaise: 0 }] });
  const tid = e.tiers[0];
  // No bookings yet: free to change.
  assert.equal((await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { quantity: 8 })).status, 200);
  const tk = (await book(b, e, 3)).body as Ticket;
  const price = await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { pricePaise: 9900 });
  assert.equal(price.status, 409);
  assert.equal(price.body.error, "hasBookings");
  assert.equal((await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { pricePaise: 0, name: "Entry" })).status, 200); // same price passes
  const low = await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { quantity: 2 });
  assert.equal(low.status, 409);
  assert.equal(low.body.error, "belowTaken");
  assert.equal((await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { quantity: 3 })).status, 200);
  assert.equal((await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { quantity: null })).status, 200);
  const del = await as(a)("DELETE", `/events/${e.id}/tickets/${tid}`);
  assert.equal(del.status, 409);
  assert.equal(del.body.error, "hasBookings");
  // Cancelled, the price frees again but the type still can't go: its bookings keep it.
  assert.equal((await as(b)("POST", `/me/tickets/${tk.id}/cancel`)).status, 200);
  assert.equal((await as(a)("PATCH", `/events/${e.id}/tickets/${tid}`, { pricePaise: 9900 })).status, 200);
  assert.equal((await as(a)("DELETE", `/events/${e.id}/tickets/${tid}`)).body.error, "hasBookings");
  assert.equal((await as(a)("DELETE", `/events/${e.id}/tickets/${e.tiers[1]}`)).status, 204);
});

test("TierCard.left counts confirmed bookings; null with no limit", async () => {
  const a = await join(), b = await join(), c = await join();
  const e = await publish(a, { quantity: 20 }, { more: [{ name: "Open", pricePaise: 0 }] });
  await book(b, e, 4);
  await book(c, e, 1);
  await book(c, e, 2, e.tiers[1]);
  assert.equal(await left(e, 0), 15);
  assert.equal(await left(e, 1), null);
  const near = (await t.call("GET", "/public/discover")).body;
  const card = [...near.near, ...near.elsewhere].find((x: { id: string }) => x.id === e.id);
  assert.equal(card.tiers[0].left, 15);
});

test("deleting the account cancels upcoming bookings and keeps past ones", async () => {
  const a = await join(), b = await join();
  const past = await publish(a, {}, { startsIn: HOUR, endsIn: 2 * HOUR });
  const next = await publish(a, { quantity: 5 }, { startsIn: 5 * DAY, endsIn: 5 * DAY + HOUR });
  const old = (await book(b, past)).body as Ticket;
  const soon = (await book(b, next, 2)).body as Ticket;
  t.tick(3 * HOUR);
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, b.me.id));
  assert.equal(await runDeletions(t.db, async () => {}, t.now()), 1);
  const rows = new Map((await t.db.select().from(bookings).where(eq(bookings.userId, b.me.id))).map((r) => [r.id, r]));
  assert.equal(rows.get(old.id)!.status, "confirmed");
  assert.equal(rows.get(soon.id)!.status, "cancelled");
  assert.equal(rows.get(soon.id)!.link, null);
  assert.equal(await left(next), 5);
});

test("a ticket's event is drawn even once its host is off the air", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  const tk = (await book(b, e)).body as Ticket;
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, e.hostId));
  const r = await as(b)("GET", `/me/tickets/${tk.id}`);
  assert.equal(r.status, 200);
  assert.equal(r.body.event.id, e.id);
  assert.ok((await t.db.select().from(events).where(eq(events.id, e.id))).length);
});

test("the same person tapping twice at once: one 201, one 409 booked, never a 500", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 10 });
  const both = await Promise.all([book(b, e), book(b, e)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 409]);
  assert.equal(both.find((r) => r.status === 409)!.body.error, "booked");
  assert.equal(await left(e), 9);
});

test("a host cutting the quantity while a booking lands never ends below the seats taken", async () => {
  const a = await join(), b = await join();
  for (let i = 0; i < 5; i++) {
    const e = await publish(a, { quantity: 5 });
    const [bk, cut] = await Promise.all([book(b, e, 3), as(a)("PATCH", `/events/${e.id}/tickets/${e.tiers[0]}`, { quantity: 2 })]);
    // Either the booking went first and the cut was refused, or the cut went first and the booking was.
    if (bk.status === 201) assert.equal(cut.body.error, "belowTaken");
    else assert.deepEqual([cut.status, bk.body.error], [200, "fewLeft"]);
    const tier = (await t.call("GET", `/public/events/${e.slug}`)).body.tiers[0];
    assert.ok(tier.left >= 0, JSON.stringify(tier));
  }
});

test("seats cancelled by the host don't count in left", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 10 });
  await book(b, e, 4);
  assert.equal(await left(e), 6);
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain" })).status, 200);
  assert.equal(await left(e), 10);
});

test("onlineLink is null on an event with no online link", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, {}, { noLink: true });
  const tk = (await book(b, e)).body as Ticket;
  assert.equal(tk.onlineLink, null);
  assert.equal((await as(b)("GET", `/me/tickets/${tk.id}`)).body.onlineLink, null);
});

test("a deleted account can't book: signed out", async () => {
  const a = await join(), b = await join();
  const e = await publish(a);
  await t.db.update(users).set({ deletedAt: new Date(t.now()) }).where(eq(users.id, b.me.id));
  const r = await book(b, e);
  assert.equal(r.status, 401);
  assert.equal((await t.db.select().from(bookings).where(eq(bookings.userId, b.me.id))).length, 0);
});

test("a ticket by its link: anyone with it reads it, signed out too; never its booking or holder; gone once cancelled", async () => {
  const a = await join(), b = await join();
  const e = await publish(a, { quantity: 50 });
  const tk = (await book(b, e, 2)).body as Ticket;
  const read = (link: unknown) => t.call("POST", "/public/ticket", { link });
  const r = await read(tk.link);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const l = r.body as LinkedTicket;
  assert.deepEqual([l.qr, l.code, l.quantity, l.admitted, l.event.id, l.onlineLink, l.paidPaise, l.hostSays], [tk.qr, tk.code, 2, 0, e.id, SECRET, null, null]);
  assert.deepEqual(l.ticketType, { name: "General", pricePaise: 0 });
  for (const k of ["id", "userId", "link", "status", "createdAt"]) assert.equal(k in l, false, k);
  // Not cached anywhere on the way.
  const res = await t.app.request("/public/ticket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link: tk.link }) });
  assert.equal(res.headers.get("cache-control"), "no-store");
  // Unknown, malformed or missing links are all the same 404, never cached either.
  for (const link of ["A".repeat(32), "short", `${tk.link}x`, tk.qr, 42, undefined]) assert.equal((await read(link)).status, 404, String(link));
  const none = await t.app.request("/public/ticket", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ link: "A".repeat(32) }) });
  assert.equal(none.headers.get("cache-control"), "no-store");
  // The host's newest word to ticket holders comes with it.
  assert.equal((await as(a)("POST", `/events/${e.id}/announcements`, { text: "Doors at 6:30", audience: "everyone" })).status, 201);
  t.tick(1000);
  assert.equal((await as(a)("POST", `/events/${e.id}/announcements`, { text: "Bring ID", audience: "notCheckedIn" })).status, 201);
  assert.equal(((await read(tk.link)).body as LinkedTicket).hostSays?.text, "Bring ID");
  await t.db.update(bookings).set({ admitted: 1 }).where(eq(bookings.id, tk.id));
  assert.equal(((await read(tk.link)).body as LinkedTicket).hostSays?.text, "Doors at 6:30");
  await t.db.update(bookings).set({ admitted: 0 }).where(eq(bookings.id, tk.id));
  // Cancelled, by the holder or by the host cancelling the event: the link no longer reads.
  assert.equal((await as(b)("POST", `/me/tickets/${tk.id}/cancel`)).status, 200);
  assert.equal((await read(tk.link)).status, 404);
  const other = (await book(b, e, 1)).body as Ticket;
  assert.equal((await read(other.link)).status, 200);
  assert.equal((await as(a)("POST", `/events/${e.id}/cancel`, { reason: "Rain" })).status, 200);
  assert.equal((await read(other.link)).status, 404);
});

// What POST /public/ticket takes: a small body, and by the minute one link's reads and one address's 404s. A limit is a
// 429: a 404 takes the ticket off the page that's showing it.
const MIN = 60_000;
const ask = (link: unknown, ip = "198.51.100.1", more: object = {}) =>
  t.app.request("/public/ticket", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify({ link, ...more }) });
// So many at once, and how many got each status.
const asks = async (n: number, one: (i: number) => ReturnType<typeof ask>) => {
  const got: Record<number, number> = {};
  for (const r of await Promise.all(Array.from({ length: n }, (_, i) => one(i)))) got[r.status] = (got[r.status] ?? 0) + 1;
  return got;
};
const slow = async (r: Response) => {
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(((await r.json()) as { error: string }).error, "tooMany");
};
const BIG = { more: "x".repeat(1024) };
const NONE = "A".repeat(32);

test("a ticket by its link: a body over 1 KB is answered as one that can't be read", async () => {
  const a = await join(), b = await join();
  const tk = (await book(b, await publish(a))).body as Ticket;
  assert.equal((await ask(tk.link, undefined, { more: "x".repeat(900) })).status, 200);
  const big = await ask(tk.link, undefined, BIG);
  assert.equal(big.status, 404);
  assert.equal(big.headers.get("cache-control"), "no-store");
  assert.deepEqual(await big.json(), await (await ask("short")).json());
  // The same when its length is given, as browsers and the website do: it's refused before any of it is read.
  const body = JSON.stringify({ link: tk.link, ...BIG });
  const told = await t.app.request("/public/ticket", { method: "POST", headers: { "content-type": "application/json", "content-length": String(body.length), "x-forwarded-for": "198.51.100.1" }, body });
  assert.equal(told.status, 404);
  assert.equal(told.headers.get("cache-control"), "no-store");
});

test("a ticket by its link: one link asked for far too often waits a minute, wherever it's asked from, and no other does", async (x) => {
  const a = await join(), b = await join(), d = await join();
  const e = await publish(a, { quantity: 50 });
  const tk = (await book(b, e, 2)).body as Ticket, other = (await book(d, e)).body as Ticket;
  const counted = x.mock.method(t.store, "incr");
  // Ten phones on one ticket, each reading it every 20 seconds, are 30 a minute: four times that is still fine.
  assert.deepEqual(await asks(120, (i) => ask(tk.link, `198.51.100.${i}`)), { 200: 120 });
  await slow(await ask(tk.link, "198.51.100.200"));
  assert.equal((await ask(other.link)).status, 200);
  // Counted by the link's hash, never the link, and a good read never by its address: a venue's Wi-Fi is one address.
  const keys = [...new Set(counted.mock.calls.map((k) => k.arguments[0]))];
  assert.equal(keys.length, 2);
  for (const no of [tk.link!, other.link!, "198.51.100."]) assert.ok(!keys.some((k) => k.includes(no)));
  t.tick(MIN);
  assert.deepEqual(await asks(121, () => ask(tk.link)), { 200: 120, 429: 1 });
  // A link that stops is a 404 at once, however often it's been read.
  assert.equal((await as(b)("POST", `/me/tickets/${tk.id}/cancel`)).status, 200);
  assert.equal((await ask(tk.link)).status, 404);
});

test("a ticket by its link: an address with too many 404s waits a minute for the next, and still reads every real ticket", async () => {
  const a = await join(), b = await join();
  const tk = (await book(b, await publish(a))).body as Ticket;
  const wifi = "198.51.100.77";
  assert.deepEqual(await asks(298, () => ask(NONE, wifi)), { 404: 298 });
  assert.equal((await ask(tk.link, wifi)).status, 200); // not one of them
  assert.equal((await ask("short", wifi)).status, 404);
  assert.equal((await ask(NONE, wifi, BIG)).status, 404);
  for (const r of [await ask(NONE, wifi), await ask("short", wifi), await ask(NONE, wifi, BIG)]) await slow(r);
  assert.equal((await ask(tk.link, wifi)).status, 200);
  assert.equal((await ask(NONE, "198.51.100.78")).status, 404);
  t.tick(MIN);
  assert.equal((await ask(NONE, wifi)).status, 404);
});

test("a ticket by its link: still read when its limits can't be counted, as someone may be at the door", { timeout: 30_000 }, async (x) => {
  const a = await join(), b = await join();
  const tk = (await book(b, await publish(a))).body as Ticket;
  const down: (() => Promise<number>)[] = [
    async () => { throw new Error("Redis is down"); },
    () => new Promise(() => {}), // as its client is at first: it keeps trying, for over a minute
  ];
  for (const incr of down) {
    const m = x.mock.method(t.store, "incr", incr);
    const from = performance.now();
    assert.equal((await ask(tk.link)).status, 200);
    assert.equal((await ask(NONE)).status, 404);
    assert.ok(performance.now() - from < 5000);
    assert.equal(m.mock.callCount(), 2);
    m.mock.restore();
  }
});
