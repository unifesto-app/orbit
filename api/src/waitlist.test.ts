import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { MyWaitlist } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { bookings, emailSuppressions, events, eventSlugs, eventWaitlist, hosts, ticketTypes, users } from "./db/schema.ts";
import { runDeletions } from "./auth/deletion.ts";
import { WAITLIST_FULL } from "./waitlist.ts";

// The waitlist of a sold-out event (NB26): joining, leaving, every refusal, both caps, and what reads show.

let t: Awaited<ReturnType<typeof testApp>>;
let admin: P, hostId: string;
before(async () => {
  t = await testApp();
  admin = await join();
  hostId = await newHost();
});
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(5_300_000 + ++n * 13).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const at = (ms: number) => new Date(t.now() + ms);
const newHost = async () => (await as(admin)("POST", "/hosts", { name: "Jam Circle", kind: "comedy-group", city: "Hyderabad" })).body.id as string;
const person = async () => (await t.db.insert(users).values({}).returning({ id: users.id }))[0]!.id;

// A published event starting in 10 days, with its ticket types; `sell` fills one with someone else's booking.
type Tier = Partial<typeof ticketTypes.$inferInsert>;
const publish = async (tiers: Tier[] = [{}], set: Partial<typeof events.$inferInsert> = {}) => {
  const [e] = await t.db
    .insert(events)
    .values({ hostId, slug: `open-mic-${randomUUID().slice(0, 8)}`, title: "Open Mic Night", category: "comedy", status: "published", publishedAt: at(-DAY), startsAt: at(10 * DAY), endsAt: at(10 * DAY + 2 * HOUR), createdBy: admin.me.id, ...set })
    .returning();
  await t.db.insert(eventSlugs).values({ slug: e!.slug, eventId: e!.id });
  const ids: string[] = [];
  for (const [i, x] of tiers.entries()) ids.push((await t.db.insert(ticketTypes).values({ eventId: e!.id, name: `Type ${i}`, quantity: 2, sortOrder: i, ...x }).returning({ id: ticketTypes.id }))[0]!.id);
  return { ...e!, tiers: ids };
};
type E = Awaited<ReturnType<typeof publish>>;
const sell = async (e: E, quantity = 2, i = 0, userId?: string) =>
  (await t.db.insert(bookings).values({ userId: userId ?? (await person()), eventId: e.id, ticketTypeId: e.tiers[i]!, quantity, qr: randomUUID(), code: randomUUID(), link: randomUUID() }).returning())[0]!;
const soldOut = async (tier: Tier = {}, set: Partial<typeof events.$inferInsert> = {}) => {
  const e = await publish([tier], set);
  await sell(e);
  return e;
};
const wait = (u: P, e: { id: string }, quantity: unknown = 1) => as(u)("PUT", `/me/waitlist/${e.id}`, { quantity });
const list = async (u: P) => ((await as(u)("GET", "/me/waitlist")).body as MyWaitlist).waitlist;
const rowsOf = (e: { id: string }) => t.db.select().from(eventWaitlist).where(eq(eventWaitlist.eventId, e.id));

test("join, join again for more, leave twice", async () => {
  const u = await join();
  const e = await soldOut();
  const first = await wait(u, e, 2);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { quantity: 2, reach: null }); // a phone number only, no app
  assert.deepEqual((await wait(u, e, 3)).body, { quantity: 3, reach: null });
  assert.deepEqual(await list(u), [{ eventId: e.id, quantity: 3 }]);
  assert.equal((await rowsOf(e)).length, 1);
  for (let i = 0; i < 2; i++) assert.equal((await as(u)("DELETE", `/me/waitlist/${e.id}`)).status, 204);
  assert.equal((await as(u)("DELETE", "/me/waitlist/nope")).status, 204);
  assert.deepEqual(await list(u), []);
  for (const [m, path] of [["PUT", `/me/waitlist/${e.id}`], ["DELETE", `/me/waitlist/${e.id}`], ["GET", "/me/waitlist"]] as const) assert.equal((await t.call(m, path, m === "PUT" ? { quantity: 1 } : undefined)).status, 401);
});

test("reach: the phone, else a proved email that takes mail, else nothing; the Tickets push switch counts", async () => {
  const u = await join();
  const e = await soldOut();
  const email = `riya${n}@example.com`;
  await t.db.update(users).set({ email }).where(eq(users.id, u.me.id));
  assert.equal((await wait(u, e)).body.reach, null); // not proved
  await t.db.update(users).set({ emailVerifiedAt: at(0) }).where(eq(users.id, u.me.id));
  assert.equal((await wait(u, e)).body.reach, "email");
  assert.equal((await as(u)("PUT", "/me/push-device", { app: "orbit", platform: "ios", env: "production", token: `tok-${n}` })).status, 204);
  assert.equal((await wait(u, e)).body.reach, "push");
  await as(u)("PUT", "/me/notification-settings", { switches: { "push.tickets": false } });
  assert.equal((await wait(u, e)).body.reach, "email");
  await t.db.insert(emailSuppressions).values({ address: email, reason: "bounce", at: at(0) });
  assert.equal((await wait(u, e)).body.reach, null);
});

test("refused: every reason", async () => {
  const u = await join();
  const is = async (e: { id: string }, status: number, error: string, quantity: unknown = 1) => {
    const r = await wait(u, e, quantity);
    assert.deepEqual([r.status, r.body.error], [status, error], JSON.stringify(r.body));
    return r.body.message as string;
  };
  await is({ id: "nope" }, 404, "notFound");
  await is({ id: randomUUID() }, 404, "notFound");
  await is(await soldOut({}, { status: "draft" }), 404, "notFound");
  const [off] = await t.db.insert(hosts).values({ name: "Off", kind: "comedy-group", slug: `off-${n}`, city: "Hyderabad", status: "paused", ownerId: admin.me.id, createdBy: admin.me.id }).returning();
  await is(await soldOut({}, { hostId: off!.id }), 404, "notFound");
  await is(await soldOut({}, { status: "cancelled" }), 409, "cancelled");
  await is(await soldOut({}, { startsAt: at(-HOUR) }), 409, "ended"); // under way
  await is(await soldOut({ salesEndAt: at(-HOUR) }), 409, "closed");
  assert.equal(await is(await publish(), 409, "notFull"), "Tickets are on sale. Book now.");
  await is(await publish([{ quantity: null }]), 409, "notFull");
  // One type gone, another with seats that isn't on sale yet: not sold out, and nothing to book now either.
  const later = await publish([{}, { salesStartAt: at(DAY) }]);
  await sell(later);
  assert.match(await is(later, 409, "notFull"), /later/);
  const booked = await publish();
  await sell(booked, 2, 0, u.me.id);
  assert.equal(await is(booked, 409, "booked"), "You already have a ticket");
  const three = await soldOut({ perPersonLimit: 3 });
  for (const q of [0, 1.5, 11, "2", 4]) await is(three, 400, "badCount", q);
  assert.equal((await wait(u, three, 3)).status, 200);
  const adults = await soldOut({}, { minAge: 18 });
  await is(adults, 400, "badCount", 2);
  assert.equal((await wait(u, adults, 1)).status, 200);
});

test("5 at once each, even six joins together; changing one isn't counted; a started event frees its place", async () => {
  const u = await join();
  const es = [];
  for (let i = 0; i < 6; i++) es.push(await soldOut({}, i ? {} : { startsAt: at(DAY) }));
  const rs = await Promise.all(es.map((e) => wait(u, e)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 200, 200, 200, 409]);
  const out = rs.findIndex((r) => r.status === 409);
  assert.equal(rs[out]!.body.error, "tooOften");
  assert.equal((await wait(u, es[out ? 0 : 1]!, 2)).status, 200);
  await t.db.update(events).set({ startsAt: at(-1) }).where(eq(events.id, es[out ? 0 : 1]!.id));
  assert.equal((await wait(u, es[out]!)).status, 200);
  assert.equal((await list(u)).length, 5);
});

test("1,000 on one list, even three joins together at 999", async () => {
  const e = await soldOut();
  const ids = await t.db.insert(users).values(Array.from({ length: WAITLIST_FULL - 1 }, () => ({}))).returning({ id: users.id });
  await t.db.insert(eventWaitlist).values(ids.map((r) => ({ userId: r.id, eventId: e.id, quantity: 1 })));
  const us = [await join(), await join(), await join()];
  const rs = await Promise.all(us.map((u) => wait(u, e)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409, 409]);
  assert.ok(rs.every((r) => r.status === 200 || r.body.error === "full"));
  assert.equal((await wait(us[rs.findIndex((r) => r.status === 200)]!, e, 2)).status, 200); // on it already
  assert.equal((await rowsOf(e)).length, WAITLIST_FULL);
});

test("public reads say waitlist only while it's sold out and can be joined", async () => {
  const card = async (e: E) => {
    const r = await t.call("GET", `/public/events/${e.slug}`);
    assert.equal(r.status, 200);
    return r.body;
  };
  const e = await publish([{}, { salesEndAt: at(DAY), quantity: 1 }]);
  assert.ok(!("waitlist" in (await card(e))));
  const b = await sell(e);
  assert.ok(!("waitlist" in (await card(e)))); // the second type still has one
  await sell(e, 1, 1);
  assert.equal((await card(e)).waitlist, true);
  const found = (await t.call("GET", "/public/discover?city=Hyderabad")).body;
  assert.equal([...found.near, ...found.elsewhere].find((x: { id: string }) => x.id === e.id).waitlist, true);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, b.id));
  assert.ok(!("waitlist" in (await card(e))));
  for (const x of [await soldOut({}, { status: "cancelled" }), await soldOut({}, { startsAt: at(-HOUR) }), await soldOut({ salesEndAt: at(-HOUR) })]) assert.ok(!("waitlist" in (await card(x))));
});

test("the host's stats count who's waiting; deleting the account takes them off", async () => {
  const u = await join(), v = await join();
  const e = await soldOut();
  const stats = async () => (await as(admin)("GET", `/events/${e.id}/stats`)).body.waitlist;
  assert.deepEqual(await stats(), { people: 0, tickets: 0 });
  await wait(u, e, 3);
  await wait(v, e, 1);
  assert.deepEqual(await stats(), { people: 2, tickets: 4 });
  await t.db.update(users).set({ deletionRequestedAt: at(-31 * DAY), deletionDueAt: at(-DAY) }).where(eq(users.id, u.me.id));
  await runDeletions(t.db, t.notify, t.now());
  assert.equal((await t.db.select().from(eventWaitlist).where(eq(eventWaitlist.userId, u.me.id))).length, 0);
  assert.deepEqual(await stats(), { people: 1, tickets: 1 });
});
