import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { LiveCard } from "@orbit/contract";
import { NotSent } from "./auth/senders.ts";
import { bookings, events, liveActivityTokens, notificationPrefs, sessions, stationClaims, stations, teamRoles, ticketTypes, users, venues } from "./db/schema.ts";
import * as schema from "./db/schema.ts";
import { liveRoutes, runLive } from "./live.ts";
import type { LivePush, SendLive } from "./push.ts";
import { testApp } from "./testkit.ts";

// Live Activities while the app is closed (live.ts), against a real database with a fake Apple.
const SEC = 1000, MIN = 60_000, HOUR = 60 * MIN, IST = 330 * MIN, DAY = 24 * HOUR;
let t: Awaited<ReturnType<typeof testApp>>;
type Sent = { app: string; env: string; token: string } & LivePush;
let sent: Sent[] = [];
let fails: NotSent["reason"] | null = null;
const live: SendLive = async (d, m) => {
  if (fails) throw new NotSent("push", fails, "APNs 000 Word");
  sent.push({ ...d, ...m });
  return "id";
};
before(async () => (t = await testApp()));
after(() => t.close());
beforeEach(async () => {
  sent = [];
  fails = null;
  await t.db.delete(liveActivityTokens);
  await t.db.update(bookings).set({ status: "cancelled" });
  t.tick(((19 * HOUR - ((t.now() + IST) % DAY)) + DAY) % DAY); // 7 PM in India
});
const pass = async (ms = 0) => {
  t.tick(ms);
  sent = [];
  await runLive({ db: t.db, live, now: t.now });
  return sent;
};
const cardOf = (s: Sent | undefined) => JSON.parse((s!.aps["content-state"] as { props: string }).props) as LiveCard & { in: number; of: number; big: string; title: string };
const eventsOf = (s: Sent[]) => s.map((x) => x.aps.event);
const rows = () => t.db.select().from(liveActivityTokens);

let n = 0;
const tok = () => (++n).toString(16).padStart(64, "a");
type P = { access: string; refresh: string; me: { id: string }; device: string };
const device = { name: "iPhone", client: "app" as const };
const join = async (name = "Meera Pillai"): Promise<P> => {
  const p = `8${String(5_000_000 + ++n * 13).padStart(9, "0")}`;
  await t.call("POST", "/auth/code", { to: p });
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const r = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  assert.ok(r.body.access, JSON.stringify(r.body));
  return r.body;
};
// An access token lasts 15 minutes and the clock moves: renewed on a 401.
const as = async (u: P, m: string, path: string, body?: unknown) => {
  const r = await t.call(m, path, body, u.access);
  if (r.status !== 401) return r;
  Object.assign(u, (await t.call("POST", "/auth/refresh", { refresh: u.refresh })).body);
  return t.call(m, path, body, u.access);
};
type Run = { token: string; on: string; id: string; at?: string };
const put = (u: P, app: string, running: Run[], start?: string) => as(u, "PUT", "/me/live-activities", { app, env: "production", running, ...(start && { start }) });
const tell = async (...a: Parameters<typeof put>) => assert.equal((await put(...a)).status, 204);

// An event at The Hall, an hour from now, and a ticket on it carrying everything a push must never say.
const SECRET = { qr: "QRSECRET", code: "CODESECRET", names: ["Namesecret Rao"], answers: [{ id: "q1", question: "Diet?", answer: "Answersecret" }] };
const event = async (owner: P, o: { startsIn?: number; title?: string } = {}) => {
  const hostId = (await as(owner, "POST", "/hosts", { name: `Live Club ${++n}`, kind: "comedy-group", city: "Hyderabad" })).body.id as string;
  assert.ok(hostId);
  const start = t.now() + (o.startsIn ?? HOUR);
  const [e] = await t.db.insert(events).values({ hostId, slug: `live-${++n}`, status: "published", title: o.title ?? "Late Set", category: "comedy", startsAt: new Date(start), endsAt: new Date(start + 3 * HOUR), venue: "The Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", createdBy: owner.me.id, online: true, onlineLink: "https://linksecret.example" }).returning();
  const [tier] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", pricePaise: 77700, quantity: 500, perPersonLimit: 10, position: 0 } as typeof ticketTypes.$inferInsert).returning();
  return { id: e!.id, hostId, tier: tier!.id, start };
};
const ticket = async (u: P, e: Awaited<ReturnType<typeof event>>, quantity = 1) => {
  const [b] = await t.db
    .insert(bookings)
    .values({ userId: u.me.id, eventId: e.id, ticketTypeId: e.tier, quantity, qr: `${SECRET.qr}${++n}`, code: `${SECRET.code}${n}`, link: `LINKSECRET${n}`, claimLink: `CLAIMSECRET${n}`, names: SECRET.names, answers: SECRET.answers as never, createdAt: new Date(t.now()) })
    .returning();
  return b!.id;
};
const admit = (owner: P, e: { hostId: string }, id: string, from: number, total: number, path = "admit") => as(owner, "POST", `/hosts/${e.hostId}/check-in/${id}/${path}`, { from, total });
const move = (e: { id: string }, start: number) => t.db.update(events).set({ startsAt: new Date(start), endsAt: new Date(start + 3 * HOUR) }).where(eq(events.id, e.id));

// A venue with 4 PCs, and a booking on it.
const venue = async (owner: P) => {
  const h = (await as(owner, "POST", "/hosts", { name: `Slot Club ${++n}`, kind: "venue", city: "Hyderabad" })).body.id as string;
  const v = await as(owner, "PUT", `/venues/${h}`, { address: "1 Road", area: "Madhapur", lat: 17.4, lng: 78.4, deskPhone: "+914012345678", week: Array(7).fill([11, 26]) });
  assert.equal(v.status, 201);
  const s = (await as(owner, "POST", `/venues/${h}/stations`, { name: "Gaming PC", unit: "PC", count: 4, pricePaise: 77700, tile: "gaming" })).body.id as string;
  return { h, s };
};
const slot = async (u: P, v: { s: string }, startsIn = 10 * MIN, count = 2) => {
  const start = t.now() + startsIn;
  const [c] = await t.db
    .insert(stationClaims)
    .values({ stationId: v.s, kind: "booking", status: "paid", count, startsAt: new Date(start), endsAt: new Date(start + HOUR), userId: u.me.id, reason: "Reasonsecret", qr: `${SECRET.qr}${++n}`, code: `${SECRET.code}${n}`, createdBy: u.me.id })
    .returning();
  return { id: c!.id, start, at: new Date(start).toISOString() };
};

test("a phone tells what it runs: its own things only, whole each time, and nothing once signed out", async () => {
  const [a, g, x] = [await join("Asha Rao"), await join(), await join()];
  const e = await event(a), v = await venue(a);
  const tk = await ticket(g, e), s = await slot(g, v);
  const r = { token: tok(), on: "ticket", id: tk }, r2 = { token: tok(), on: "slot", id: s.id };
  assert.equal((await t.call("PUT", "/me/live-activities", { app: "orbit", env: "production", running: [] })).status, 401);
  assert.equal((await put(g, "orbit", [{ ...r, on: "door" }])).status, 400);
  // Someone else's ticket or slot, a door or a venue they're not on, and an id that's nothing: left out, and never said.
  for (const [app, run] of [["orbit", r], ["orbit", r2], ["orbit", { ...r, id: randomUUID() }], ["launch", { ...r, on: "door", id: e.id }], ["launch", { ...r, on: "door", id: randomUUID() }], ["station", { ...r, on: "due", id: v.h, at: s.at }]] as const)
    assert.deepEqual(await put(x, app, [run]), { status: 204, body: null }, `${app} ${run.on}`);
  assert.equal((await rows()).length, 0);
  await tell(g, "orbit", [{ token: tok(), on: "ticket", id: await ticket(x, e) }, r2]); // the rest of the list is kept
  assert.deepEqual((await rows()).map((y) => y.onId), [s.id]);

  const start = tok();
  await tell(g, "orbit", [r, r2], start);
  const kinds = async () => (await rows()).map((y) => y.kind).sort();
  assert.deepEqual(await kinds(), ["slot", "start", "started", "ticket"]);
  const [kept] = await t.db.select().from(liveActivityTokens).where(eq(liveActivityTokens.token, r.token));
  await tell(g, "orbit", [r]); // the slot's and the start token are gone; the ticket's row is the same one
  assert.deepEqual(await kinds(), ["started", "ticket"]);
  assert.equal((await t.db.select().from(liveActivityTokens).where(eq(liveActivityTokens.token, r.token)))[0]!.id, kept!.id);
  await tell(g, "orbit", []);
  assert.deepEqual(await kinds(), ["started"]); // the mark that it was started, no token

  // Another account on the same phone takes its token over.
  await tell(g, "orbit", [], start);
  await tell(x, "orbit", [], start);
  assert.equal((await rows()).filter((y) => y.token === start).length, 1);
  assert.deepEqual(await kinds(), ["start", "started"]);

  // Signed out, here or from another device: what it runs is ended on the next pass, then nothing is left.
  await tell(g, "orbit", [r], start);
  await tell(x, "orbit", [], tok());
  assert.equal((await as(x, "POST", "/auth/signout")).status, 204);
  await t.db.update(sessions).set({ endedAt: new Date(t.now()) }).where(eq(sessions.userId, g.me.id));
  assert.deepEqual((await pass()).map((y) => [y.token, y.aps.event]), [[r.token, "end"]]);
  assert.equal((await rows()).length, 0);
});

test("two phones sending one token at once: one row, no error; a session that runs out, and 12 hours without a word", async () => {
  const [a, g, x] = [await join("Asha Rao"), await join(), await join()];
  const e = await event(a);
  const [one, two] = [{ on: "ticket", id: await ticket(g, e) }, { on: "ticket", id: await ticket(x, e) }];
  for (let i = 0; i < 10; i++) {
    const [token, start] = [tok(), tok()];
    const both = await Promise.all([put(g, "orbit", [{ token, ...one }], start), put(x, "orbit", [{ token, ...two }], start), put(g, "orbit", [{ token, ...one }], start)]);
    assert.deepEqual(both.map((y) => y.status), [204, 204, 204]);
    const mine = (await rows()).filter((y) => y.token === token || y.token === start);
    assert.equal(mine.length, 2);
    const [run] = mine.filter((y) => y.kind === "ticket");
    const [who] = await t.db.select().from(sessions).where(eq(sessions.id, run!.sessionId));
    assert.equal(run!.onId, who!.userId === g.me.id ? one.id : two.id); // whoever has it, it's on their own ticket
  }
  await t.db.delete(liveActivityTokens);
  await tell(g, "orbit", [{ token: tok(), ...one }], tok());
  await t.db.update(sessions).set({ expiresAt: new Date(t.now()) }).where(eq(sessions.userId, g.me.id));
  assert.deepEqual(eventsOf(await pass()), ["end"]);
  assert.equal((await rows()).length, 0);
  await tell(x, "orbit", [{ token: tok(), ...two }], tok());
  await t.db.update(liveActivityTokens).set({ seenAt: new Date(t.now() - 12 * HOUR - 1) });
  assert.equal((await pass()).length, 0);
  assert.deepEqual((await rows()).map((y) => y.kind), ["start"]); // the start token stays good
  await t.db.update(sessions).set({ endedAt: new Date(t.now()) }).where(eq(sessions.userId, x.me.id));
  await runLive({ db: t.db, live: undefined, now: t.now }); // with no key, they only go
  assert.equal((await rows()).length, 0);
});

test("a door: at most one push in 15 seconds, always with the last count; it ends when check-in closes", async () => {
  const [a, g, crew] = [await join("Asha Rao"), await join(), await join("Kabir Singh")];
  const e = await event(a);
  const at = new Date(t.now());
  const [seat] = await t.db.insert(teamRoles).values({ hostId: e.hostId, eventId: e.id, role: "crew", contact: `c${n}`, userId: crew.me.id, addedBy: a.me.id, addedAt: at, acceptedAt: at, startedAt: at }).returning();
  const tk = await ticket(g, e, 5);
  const run = { token: tok(), on: "door", id: e.id }, theirs = { token: tok(), on: "door", id: e.id };
  await tell(a, "launch", [run]);
  await tell(crew, "launch", [theirs]);
  assert.deepEqual((await pass()).map((s) => [cardOf(s).in, cardOf(s).of]), [[0, 5], [0, 5]]);
  assert.equal((await pass(5 * SEC)).length, 0); // nothing new
  assert.equal((await admit(a, e, tk, 0, 1)).status, 200);
  assert.equal((await pass(5 * SEC)).length, 0); // 10 seconds since the last
  assert.equal((await admit(a, e, tk, 1, 4)).status, 200);
  const [s] = (await pass(5 * SEC)).filter((x) => x.token === run.token);
  assert.deepEqual([s!.app, s!.env, s!.priority], ["launch", "production", 5]);
  const now = Math.floor(t.now() / 1000);
  assert.deepEqual(s!.aps, { timestamp: now, event: "update", "content-state": { name: "Door", props: JSON.stringify({ title: "Late Set", in: 4, of: 5, old: "7:00 PM" }) }, "stale-date": now + 900 });
  assert.equal((await pass(5 * SEC)).length, 0);
  // A seat that ended: its activity goes though no count changed. An undo is a count too.
  await t.db.update(teamRoles).set({ endedAt: new Date(t.now()) }).where(eq(teamRoles.id, seat!.id));
  assert.deepEqual((await pass(10 * SEC)).map((x) => [x.token, x.aps.event]), [[theirs.token, "end"]]);
  assert.equal((await admit(a, e, tk, 4, 3, "undo")).status, 200);
  assert.deepEqual((await pass()).map((x) => cardOf(x).in), [3]);
  // Check-in closes 3 hours after the end.
  await move(e, t.now() - 6 * HOUR + MIN);
  assert.equal((await pass(30 * SEC)).length, 0);
  assert.deepEqual(eventsOf(await pass(MIN)), ["end"]);
  assert.equal((await rows()).length, 0);
});

test("a ticket: some in, all in, a new start within the day, and off 30 minutes after the start", async () => {
  const [a, g] = [await join("Asha Rao"), await join()];
  const e = await event(a, { startsIn: 50 * MIN });
  const tk = await ticket(g, e, 2);
  const run = { token: tok(), on: "ticket", id: tk };
  await tell(g, "orbit", [run]);
  assert.equal((await pass()).length, 0); // it's as the phone drew it
  await move(e, e.start + 30 * MIN);
  const [moved] = await pass(5 * SEC);
  const c = cardOf(moved);
  assert.deepEqual([c.big, c.small, c.line, moved!.priority, moved!.aps["stale-date"]], ["8:20 PM", "new start", "was 7:50 PM", 10, (e.start + 30 * MIN) / 1000]);
  assert.equal((await admit(a, e, tk, 0, 1)).status, 200);
  assert.equal(cardOf((await pass(15 * SEC))[0]).big, "1 of 2 in");
  await tell(g, "orbit", [run]); // told again: what was sent stands
  assert.equal((await pass(15 * SEC)).length, 0);
  assert.equal((await admit(a, e, tk, 1, 2)).status, 200);
  assert.equal(cardOf((await pass(15 * SEC))[0]).big, "All 2 in");
  assert.deepEqual(eventsOf(await pass(e.start + 30 * MIN - t.now())), ["end"]); // in, so it goes at the start, as the app's does

  // Nobody in: nothing at the start, and off 30 minutes later.
  const e2 = await event(a, { startsIn: 20 * MIN });
  await tell(g, "orbit", [{ token: tok(), on: "ticket", id: await ticket(g, e2) }]);
  assert.equal((await pass(20 * MIN)).length, 0);
  assert.equal((await pass(29 * MIN)).length, 0);
  const [end] = await pass(MIN);
  const at = Math.floor(t.now() / 1000);
  assert.deepEqual(end!.aps, { timestamp: at, event: "end", "content-state": { name: "Plan", props: "{}" }, "dismissal-date": at });
  assert.equal(end!.priority, 10);
  assert.equal((await pass(MIN)).length, 0);
});

test("a ticket cancelled by its holder, by the host, passed on, or moved to another day: off at once", async () => {
  const [a, g, f] = [await join("Asha Rao"), await join(), await join("Friendsecret Das")];
  const e = await event(a), off = await event(a), far = await event(a), free = await event(a);
  const ids = [await ticket(g, e), await ticket(g, off), await ticket(g, far), await ticket(g, free)];
  await tell(g, "orbit", ids.map((id) => ({ token: tok(), on: "ticket", id })));
  assert.equal((await pass()).length, 0);
  await t.db.update(ticketTypes).set({ pricePaise: 0 }).where(eq(ticketTypes.eventId, free.id));
  await t.db.update(ticketTypes).set({ pricePaise: 0 }).where(eq(ticketTypes.eventId, e.id));
  const cancelled = await as(g, "POST", `/me/tickets/${ids[0]}/cancel`);
  assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
  const called = await as(a, "POST", `/events/${off.id}/cancel`, { reason: "Rain" });
  assert.equal(called.status, 200, JSON.stringify(called.body));
  await move(far, far.start + 3 * DAY);
  const link = randomUUID().replaceAll("-", "");
  await t.db.update(bookings).set({ names: [], claimLink: link }).where(eq(bookings.id, ids[3]!));
  const claimed = await as(f, "POST", "/me/claims", { link });
  assert.ok(claimed.status < 300, JSON.stringify(claimed.body));
  assert.deepEqual(eventsOf(await pass()), ["end", "end", "end", "end"]);
  assert.deepEqual((await rows()).filter((r) => r.token), []);
});

test("a slot: cancelled or released, and at its end", async () => {
  const [a, g] = [await join("Asha Rao"), await join()];
  const v = await venue(a);
  const [s1, s2, s3] = [await slot(g, v), await slot(g, v), await slot(g, v)];
  await tell(g, "orbit", [s1, s2, s3].map((s) => ({ token: tok(), on: "slot", id: s.id })));
  assert.equal((await pass()).length, 0);
  await t.db.update(stationClaims).set({ status: "refunded" }).where(eq(stationClaims.id, s1.id));
  assert.deepEqual(eventsOf(await pass()), ["end"]);
  t.tick(26 * MIN);
  const r = await as(a, "POST", `/venues/${v.h}/claims/${s2.id}/release`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(eventsOf(await pass()), ["end"]);
  assert.equal((await pass(s3.start + HOUR - 1 - t.now())).length, 0);
  assert.deepEqual(eventsOf(await pass(1)), ["end"]);
});

test("a venue's next booking: checked in, on to the next, released, and off when nobody's due", async () => {
  const [a, g] = [await join("Asha Rao"), await join("Bookersecret Iyer")];
  const v = await venue(a);
  const s1 = await slot(g, v), s2 = await slot(g, v, 40 * MIN, 1);
  await tell(a, "station", [{ token: tok(), on: "due", id: v.h, at: s1.at }]);
  const [first] = await pass();
  assert.deepEqual([cardOf(first).title, first!.priority, first!.aps["stale-date"], (first!.aps["content-state"] as { name: string }).name], ["Gaming PC, 7:10 PM", 10, s1.start / 1000, "Due"]);
  assert.equal((await pass(MIN)).length, 0); // its age alone is no news
  assert.equal((await as(a, "POST", `/venues/${v.h}/claims/${s1.id}/admit`, { total: 1 })).status, 200);
  const [some] = await pass();
  assert.deepEqual([cardOf(some).big, some!.priority], ["1 of 2", 5]);
  assert.equal((await as(a, "POST", `/venues/${v.h}/claims/${s1.id}/admit`, { total: 2 })).status, 200);
  assert.equal(cardOf((await pass(15 * SEC))[0]).title, "Checked in 7:01 PM");
  // Check-in opens for the next one: the same activity moves on to it.
  assert.equal(cardOf((await pass(s2.start - 15 * MIN - t.now()))[0]).title, "Gaming PC, 7:40 PM");
  assert.equal(cardOf((await pass(s2.start + 15 * MIN - t.now()))[0]).title, "Nobody’s here yet");
  assert.equal((await as(a, "POST", `/venues/${v.h}/claims/${s2.id}/release`)).status, 200);
  assert.deepEqual(eventsOf(await pass(15 * SEC)), ["end"]);
  assert.equal((await rows()).length, 0);
});

test("a no-show nobody released never hides the next booking; a venue seat that ends takes its activity", async () => {
  const [a, g] = [await join("Asha Rao"), await join()];
  const v = await venue(a);
  const s1 = await slot(g, v), s2 = await slot(g, v, 30 * MIN, 1);
  await tell(a, "station", [{ token: tok(), on: "due", id: v.h, at: s1.at }]);
  assert.equal(cardOf((await pass(s1.start - t.now()))[0]).title, "Gaming PC, 7:10 PM");
  assert.equal(cardOf((await pass(15 * MIN))[0]).title, "Gaming PC, 7:30 PM");
  assert.ok(s2.start > t.now());
  await t.db.update(teamRoles).set({ endedAt: new Date(t.now()) }).where(and(eq(teamRoles.hostId, v.h), eq(teamRoles.userId, a.me.id)));
  assert.deepEqual(eventsOf(await pass(15 * SEC)), ["end"]);
});

test("push-to-start: an hour before, once a ticket and phone, with nothing running; never for someone in or with reminders off", async () => {
  const [a, g, inside, quiet, busy] = [await join("Asha Rao"), await join(), await join(), await join(), await join()];
  const e = await event(a, { startsIn: 61 * MIN });
  const tk = await ticket(g, e, 2);
  await ticket(quiet, e);
  const theirs = await ticket(busy, e);
  assert.equal((await admit(a, e, await ticket(inside, e, 2), 0, 1)).status, 200);
  await t.db.insert(notificationPrefs).values({ userId: quiet.me.id, switches: { "push.reminders": false } });
  const start = tok();
  await tell(g, "orbit", [], start);
  for (const u of [inside, quiet]) await tell(u, "orbit", [], tok());
  await tell(busy, "orbit", [{ token: tok(), on: "ticket", id: theirs }], tok());
  assert.equal((await pass(MIN)).length, 0); // the first minute is the open app's own
  const got = await pass(MIN);
  assert.deepEqual(got.map((s) => s.token), [start]);
  const card = cardOf(got[0]);
  assert.deepEqual(got[0], {
    app: "orbit", env: "production", token: start, priority: 10, expires: e.start,
    aps: {
      timestamp: Math.floor(t.now() / 1000), event: "start", "attributes-type": "LiveActivityAttributes", attributes: { url: `heyorbit://ticket/${tk}` },
      "content-state": { name: "Plan", props: JSON.stringify(card) }, "stale-date": Math.floor(e.start / 1000), "input-push-token": 1,
      alert: { title: "Late Set", body: "Starts 8:01 PM, The Hall" },
    },
  });
  assert.deepEqual([card.n, card.small, "photo" in card, "ground" in card], [2, "to start", false, false]);
  assert.equal((await pass(MIN)).length, 0);
  await tell(g, "orbit", [], tok()); // a new start token, and the activity swiped away: not again
  assert.equal((await pass(MIN)).length, 0);

  // Two boxes at once send one; and a start that fails isn't tried again.
  const twice = await join();
  await ticket(twice, e);
  await tell(twice, "orbit", [], tok());
  sent = [];
  await Promise.all([runLive({ db: t.db, live, now: t.now }), runLive({ db: t.db, live, now: t.now })]);
  assert.equal(sent.length, 1);
  const lost = await join();
  await ticket(lost, e);
  await tell(lost, "orbit", [], tok());
  fails = "unknown";
  await pass();
  fails = null;
  assert.equal((await pass(MIN)).length, 0);
});

test("push-to-start: a second ticket soon after the first, not in quiet hours, and none for an event with no end", async () => {
  const [a, g, night, late] = [await join("Asha Rao"), await join(), await join(), await join()];
  const [e1, e2, open] = [await event(a, { startsIn: 30 * MIN }), await event(a, { startsIn: 50 * MIN }), await event(a, { startsIn: 40 * MIN })];
  await t.db.update(events).set({ endsAt: null }).where(eq(events.id, open.id));
  const ids = [await ticket(g, e1), await ticket(g, e2)];
  await ticket(g, open);
  await tell(g, "orbit", [], tok());
  assert.deepEqual((await pass()).map((s) => (s.aps.attributes as { url: string }).url), ids.map((id) => `heyorbit://ticket/${id}`));
  assert.equal((await rows()).filter((r) => r.kind === "started").length, 2); // nothing taken for the one with no end
  assert.equal((await pass()).length, 0);
  // 10 PM to 7 AM, unless they've switched quiet hours off.
  t.tick(3 * HOUR + 10 * MIN);
  const e3 = await event(a, { startsIn: 50 * MIN });
  for (const u of [night, late]) await ticket(u, e3);
  await t.db.insert(notificationPrefs).values({ userId: late.me.id, quiet: false });
  const loud = tok();
  await tell(night, "orbit", [], tok());
  await tell(late, "orbit", [], loud);
  assert.deepEqual((await pass()).map((s) => s.token), [loud]);
});

test("thousands at once: 50 pushes a pass, ends and changes before counts, everyone's in the end; the same few queries, on one connection", async () => {
  const [a, g] = [await join("Asha Rao"), await join()];
  const e = await event(a), tk = await ticket(g, e, 5);
  await tell(a, "launch", [{ token: tok(), on: "door", id: e.id }]);
  await tell(g, "orbit", [{ token: tok(), on: "ticket", id: tk }]);
  const [door] = await t.db.select().from(liveActivityTokens).where(eq(liveActivityTokens.kind, "door"));
  const [plan] = await t.db.select().from(liveActivityTokens).where(eq(liveActivityTokens.kind, "ticket"));
  let ran: string[] = [];
  const client = postgres(t.url, { max: 1, onnotice: () => {} });
  const db = drizzle(client, { schema, logger: { logQuery: (q) => void ran.push(q) } });
  const go = async () => {
    sent = [];
    ran = [];
    await runLive({ db, live, now: t.now });
    return ran.length;
  };
  const few = await go(); // the one door's count
  assert.equal(sent.length, 1);
  const copies = (r: typeof door, k: number) => Array.from({ length: k }, () => ({ ...r!, id: randomUUID(), token: tok(), sentAt: null }));
  for (let i = 0; i < 4; i++) await t.db.insert(liveActivityTokens).values([...copies({ ...door!, sent: null }, 485), ...copies(plan, 15)]);
  assert.equal((await rows()).length, 2003); // with the ticket's mark
  await move(e, e.start + 10 * MIN); // 61 tickets changed
  const many = await go();
  assert.deepEqual([sent.length, new Set(sent.map((s) => s.priority))], [50, new Set([10])]);
  assert.ok(many <= few + 2, `${few} then ${many}`);
  await go();
  assert.deepEqual([sent.length, sent.filter((s) => s.priority === 10).length], [50, 11]);
  let passes = 0;
  for (; (await t.db.$count(liveActivityTokens, and(eq(liveActivityTokens.kind, "door"), isNull(liveActivityTokens.sent)))) > 0; passes++) {
    assert.ok(passes < 45);
    t.tick(5 * SEC);
    await go();
    assert.ok(sent.length <= 50);
  }
  // A whole PUT, its transaction too, on that one connection.
  ran = [];
  const res = await liveRoutes({ db, secret: t.secret, now: t.now }).request("/me/live-activities", {
    method: "PUT", headers: { "content-type": "application/json", authorization: `Bearer ${g.access}` }, body: JSON.stringify({ app: "orbit", env: "production", start: tok(), running: [{ token: tok(), on: "ticket", id: tk }] }),
  });
  assert.equal(res.status, 204, await res.text());
  assert.ok(ran.length <= 10);
  await client.end();
});

test("a gone token goes, a failing Apple is tried again with the last count, and the request never knows; nothing is logged of a token", async (c) => {
  const said: string[] = [];
  for (const k of ["error", "log", "warn"] as const) c.mock.method(console, k, (...x: unknown[]) => void said.push(x.join(" ")));
  const [a, g] = [await join("Asha Rao"), await join()];
  const e = await event(a);
  const tk = await ticket(g, e, 3);
  const run = { token: tok(), on: "door", id: e.id }, start = tok();
  await tell(a, "launch", [run]);
  await pass();
  for (const why of ["unknown", "throttled"] as const) {
    fails = why;
    const { admitted } = (await t.db.select().from(bookings).where(eq(bookings.id, tk)))[0]!;
    assert.equal((await admit(a, e, tk, admitted, admitted + 1)).status, 200);
    await pass(15 * SEC);
  }
  fails = null;
  assert.equal((await pass(5 * SEC)).length, 0); // not at once
  assert.equal(cardOf((await pass(10 * SEC))[0]).in, 2);
  // Killed between its claim and Apple's answer: only the time was written, so the count still goes.
  await t.db.update(liveActivityTokens).set({ sentAt: new Date(t.now()), sent: null });
  assert.equal((await pass(5 * SEC)).length, 0);
  assert.equal(cardOf((await pass(10 * SEC))[0]).in, 2);
  // Two boxes at once: one push.
  assert.equal((await admit(a, e, tk, 2, 3)).status, 200);
  t.tick(15 * SEC);
  sent = [];
  await Promise.all([runLive({ db: t.db, live, now: t.now }), runLive({ db: t.db, live, now: t.now })]);
  assert.equal(sent.length, 1);
  // Refused: that card is given up on, not sent every 15 seconds.
  fails = "refused";
  assert.equal((await admit(a, e, tk, 3, 1, "undo")).status, 200);
  await pass(15 * SEC);
  fails = null;
  assert.equal((await pass(15 * SEC)).length, 0);
  fails = "gone";
  assert.equal((await admit(a, e, tk, 1, 0, "undo")).status, 200);
  await pass(15 * SEC);
  assert.equal((await rows()).length, 0);
  await tell(g, "orbit", [], start);
  await pass(2 * MIN);
  assert.ok(!(await rows()).some((r) => r.token));
  for (const line of said) assert.ok(![run.token, start].some((x) => line.includes(x)), line);
  assert.ok(said.some((l) => l.includes("[live] 1 not sent (door unknown)")), said.join("\n"));
});

test("no push says a QR, a code, a price, a link or anyone's name, phone, email or answers; all under 4 KB", async () => {
  const [a, g] = [await join("Asha Hostsecret"), await join("Bookersecret Iyer")];
  await t.db.update(users).set({ email: "mailsecret@example.com" }).where(eq(users.id, g.me.id));
  const long = "रात का शो ".repeat(20).slice(0, 120);
  const e = await event(a, { title: long, startsIn: 50 * MIN });
  await t.db.update(events).set({ venue: long }).where(eq(events.id, e.id));
  const v = await venue(a);
  await t.db.update(stations).set({ name: long.slice(0, 60) }).where(eq(stations.id, v.s));
  const all: Sent[] = [];
  const run = async (ms = 15 * SEC) => void all.push(...(await pass(ms)));
  const tk = await ticket(g, e, 3), s1 = await slot(g, v), s2 = await slot(g, v);
  await tell(g, "orbit", [], tok());
  await run(); // start
  await tell(g, "orbit", [{ token: tok(), on: "ticket", id: tk }, { token: tok(), on: "slot", id: s1.id }]);
  await tell(a, "launch", [{ token: tok(), on: "door", id: e.id }]);
  await tell(a, "station", [{ token: tok(), on: "due", id: v.h, at: s1.at }]);
  await run(); // the door and the two due
  assert.equal((await admit(a, e, tk, 0, 2)).status, 200);
  assert.equal((await as(a, "POST", `/venues/${v.h}/claims/${s1.id}/admit`, { total: 1 })).status, 200);
  await run();
  await t.db.update(stationClaims).set({ count: 1 }).where(eq(stationClaims.id, s1.id)); // the slot's card changes too
  assert.equal((await as(a, "POST", `/venues/${v.h}/claims/${s2.id}/admit`, { total: 1 })).status, 200);
  await run();
  await move(e, e.start + 10 * MIN);
  await run();
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, tk));
  await t.db.update(stationClaims).set({ status: "released" }).where(and(eq(stationClaims.stationId, v.s)));
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, e.id));
  await run();
  const kinds = new Set(all.map((s) => `${(s.aps["content-state"] as { name: string }).name} ${s.aps.event as string}`));
  assert.deepEqual([...kinds].sort(), ["Door end", "Door update", "Due end", "Due update", "Plan end", "Plan start", "Plan update"]);
  const phones = (await t.db.select({ p: users.phone }).from(users)).flatMap((u) => (u.p ? [u.p, u.p.slice(3)] : []));
  const [desk] = await t.db.select({ d: venues.deskPhone }).from(venues).where(eq(venues.hostId, v.h));
  for (const s of all) {
    const text = JSON.stringify({ aps: s.aps });
    assert.ok(Buffer.byteLength(text) < 4096, `${Buffer.byteLength(text)}`);
    for (const no of ["secret", "777", "₹", "paise", "Bookers", "Asha", "Iyer", desk!.d, ...phones]) assert.ok(!text.toLowerCase().includes(no.toLowerCase()), `${no} in ${text}`);
  }
});
