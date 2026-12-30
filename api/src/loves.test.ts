import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import type { LovedItem, Ticket } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { bookings, eventActs, eventLoves, eventPeople, events, eventSeries, hosts, persons, teamRoles, users } from "./db/schema.ts";

// Loved it (W10): only after the event is over, only by people who were checked in, once each, private to the account.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(5_000_000 + ++n * 13).padStart(9, "0")}`;
const HOUR = 3600_000;

const join = async () => {
  const p = phone();
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
let hn = 0;
const newHost = async (a: P) => (await as(a)("POST", "/hosts", { name: `Heart Club ${++hn}`, kind: "comedy-group", city: "Hyderabad" })).body.id as string;
// A published free event starting in an hour, over in three.
const publish = async (a: P, hostId: string) => {
  const e = (await as(a)("POST", `/hosts/${hostId}/events`, { title: "Open Mic Night" })).body as { id: string };
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  const form = new FormData();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  const res = await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${a.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal(res.status, 200);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(HOUR), endsAt: iso(3 * HOUR), place })).status, 200);
  const tier = (await as(a)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 0 })).body.id as string;
  assert.equal((await as(a)("POST", `/events/${e.id}/publish`)).status, 200);
  return { id: e.id, hostId, tier };
};
type E = Awaited<ReturnType<typeof publish>>;
const book = async (u: P, e: E) => {
  const r = await as(u)("POST", `/events/${e.id}/book`, { ticketTypeId: e.tier, quantity: 1 });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  return r.body as Ticket;
};
// Checked in through the real door route, by the host's owner.
const admit = async (owner: P, e: E, tk: Ticket) => {
  const r = await as(owner)("POST", `/hosts/${e.hostId}/check-in/${tk.id}/admit`, { from: 0, total: 1 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const rows = (userId: string) => t.db.select().from(eventLoves).where(eq(eventLoves.userId, userId));
// An event a went to and was let in at; the clock is moved past its end by the caller.
const went = async () => {
  const owner = await join(), a = await join();
  const e = await publish(owner, await newHost(owner));
  await admit(owner, e, await book(a, e));
  return { owner, a, e };
};

test("signed out: 401 on all three", async () => {
  const id = randomUUID();
  assert.equal((await t.call("PUT", `/me/loves/${id}`)).status, 401);
  assert.equal((await t.call("DELETE", `/me/loves/${id}`)).status, 401);
  assert.equal((await t.call("GET", "/me/loves")).status, 401);
});

test("not over yet: 409 notEnded, no row; unknown, bad or draft ids 404", async () => {
  const { owner, a, e } = await went();
  const r = await as(a)("PUT", `/me/loves/${e.id}`);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "notEnded");
  assert.equal((await rows(a.me.id)).length, 0);
  const draft = (await as(owner)("POST", `/hosts/${e.hostId}/events`, { title: "Draft" })).body.id as string;
  for (const id of [randomUUID(), "nope", draft]) assert.equal((await as(a)("PUT", `/me/loves/${id}`)).status, 404, id);
});

test("only people who were in: not checked in, someone else's booking, a cancelled one: 403 notAttended", async () => {
  const owner = await join(), a = await join(), b = await join(), c = await join(), d = await join();
  const e = await publish(owner, await newHost(owner));
  const other = await publish(owner, e.hostId); // a never books this one; being in at e doesn't open it
  await book(b, e); // booked, never let in
  await admit(owner, e, await book(a, e));
  const tc = await book(c, e);
  await admit(owner, e, tc);
  await t.db.update(bookings).set({ status: "cancelled" }).where(eq(bookings.id, tc.id));
  t.tick(4 * HOUR);
  for (const [u, ev] of [[b, e], [c, e], [d, e], [a, other]] as const) {
    const r = await as(u)("PUT", `/me/loves/${ev.id}`);
    assert.equal(r.status, 403);
    assert.equal(r.body.error, "notAttended");
    assert.equal((await rows(u.me.id)).length, 0);
  }
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
});

test("love, again, take off: one row, first time kept; DELETE idempotent", async () => {
  const { a, e } = await went();
  t.tick(4 * HOUR);
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [e.id], tags: {} });
  const [first] = await rows(a.me.id);
  t.tick(60_000);
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
  const again = await rows(a.me.id);
  assert.equal(again.length, 1);
  assert.equal(again[0]!.createdAt.getTime(), first!.createdAt.getTime());
  assert.equal((await as(a)("DELETE", `/me/loves/${e.id}`)).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [], tags: {} });
  assert.equal((await as(a)("DELETE", `/me/loves/${e.id}`)).status, 204);
  assert.equal((await as(a)("DELETE", "/me/loves/nope")).status, 204);
});

test("GET lists only your own, oldest first", async () => {
  const owner = await join(), a = await join(), b = await join();
  const hostId = await newHost(owner);
  const e1 = await publish(owner, hostId), e2 = await publish(owner, hostId);
  for (const e of [e1, e2]) for (const u of [a, b]) await admit(owner, e, await book(u, e));
  t.tick(4 * HOUR);
  assert.equal((await as(a)("PUT", `/me/loves/${e2.id}`)).status, 204);
  t.tick(1000);
  assert.equal((await as(a)("PUT", `/me/loves/${e1.id}`)).status, 204);
  assert.equal((await as(b)("PUT", `/me/loves/${e1.id}`)).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [e2.id, e1.id], tags: {} });
  assert.deepEqual((await as(b)("GET", "/me/loves")).body, { events: [e1.id], tags: {} });
});

test("tags: kept once each, replaced by a later list, left alone without one, gone with the love; only the fixed ones", async () => {
  const { a, e } = await went();
  const put = (body?: unknown) => as(a)("PUT", `/me/loves/${e.id}`, body);
  const tags = async () => (await as(a)("GET", "/me/loves")).body.tags;
  assert.equal((await put({ tags: ["crowd"] })).status, 409); // not over yet: the same checks
  t.tick(4 * HOUR);
  assert.equal((await put({ tags: ["crowd", "run", "crowd"] })).status, 204); // tags with the first love
  const [first] = await rows(a.me.id);
  assert.deepEqual(first!.tags, ["crowd", "run"]);
  t.tick(60_000);
  assert.equal((await put()).status, 204);
  assert.equal((await put({})).status, 204);
  assert.deepEqual(await tags(), { [e.id]: ["crowd", "run"] });
  assert.equal((await put({ tags: ["again"] })).status, 204);
  assert.deepEqual(await tags(), { [e.id]: ["again"] });
  assert.equal((await rows(a.me.id))[0]!.createdAt.getTime(), first!.createdAt.getTime());
  for (const bad of [{ tags: ["rubbish"] }, { tags: "crowd" }, { tags: Array(7).fill("crowd") }, [], { tags: null }]) assert.equal((await put(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await put({ tags: ["crowd"], pad: "x".repeat(2000) })).status, 400); // too big a body
  assert.deepEqual(await tags(), { [e.id]: ["again"] });
  assert.equal((await put({ tags: [] })).status, 204);
  assert.deepEqual((await as(a)("GET", "/me/loves")).body, { events: [e.id], tags: {} });
  await put({ tags: ["value"] });
  await as(a)("DELETE", `/me/loves/${e.id}`);
  assert.equal((await put()).status, 204);
  assert.deepEqual(await tags(), {});
});

// Due straight in the table, as interests.test.ts does (asking needs a fresh sign-in), then the real sweep.
test("deleting the account clears its loves", async () => {
  const { a, e } = await went();
  t.tick(4 * HOUR);
  assert.equal((await as(a)("PUT", `/me/loves/${e.id}`)).status, 204);
  await t.db.update(users).set({ deletionDueAt: new Date(t.now() - 1000) }).where(eq(users.id, a.me.id));
  const { runDeletions } = await import("./auth/deletion.ts");
  assert.equal(await runDeletions(t.db, async () => {}, t.now()), 1);
  assert.equal((await rows(a.me.id)).length, 0);
});

// ---------- GET /public/loved (W12) ----------
// Lovers go straight into the table (a user, a confirmed booking let in, the love), so ten of them stay cheap.

const DAY = 24 * HOUR;
const loved = async () => {
  const r = await t.app.request("/public/loved");
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("cache-control"), "public, max-age=60");
  return ((await r.json()) as { items: LovedItem[] }).items;
};
const ids = async () => (await loved()).map((i) => i.id);
// Every event before this ended more than 30 days back, so each test starts with nothing counted.
const fresh = () => t.tick(40 * DAY);
const endedAgo = (id: string, ago: number) => t.db.update(events).set({ startsAt: new Date(t.now() - ago - 2 * HOUR), endsAt: new Date(t.now() - ago) }).where(eq(events.id, id));
// A host of its own with an event that ended `ago` back.
const ev = async (ago = HOUR, owner?: P) => {
  const o = owner ?? (await join());
  const e = await publish(o, await newHost(o));
  await endedAgo(e.id, ago);
  return e;
};
const love = async (e: E, n: number, o: { user?: Partial<typeof users.$inferInsert>; status?: "confirmed" | "cancelled"; admitted?: number; at?: number } = {}) => {
  const us = await t.db.insert(users).values(Array.from({ length: n }, () => ({ ...o.user }))).returning({ id: users.id });
  if (!n) return [];
  await t.db.insert(bookings).values(us.map((u) => ({ userId: u.id, eventId: e.id, ticketTypeId: e.tier, quantity: 1, status: o.status ?? "confirmed", admitted: o.admitted ?? 1, qr: randomUUID(), code: randomUUID() })));
  await t.db.insert(eventLoves).values(us.map((u) => ({ userId: u.id, eventId: e.id, createdAt: new Date(o.at ?? t.now()) })));
  return us.map((u) => u.id);
};
const act = (e: E, hostId: string) => t.db.insert(eventActs).values({ eventId: e.id, hostId, position: 0 });
const person = async (name: string, ...on: E[]) => {
  const [p] = await t.db.insert(persons).values({ name, headline: `${name} line` }).returning({ id: persons.id });
  for (const e of on) await t.db.insert(eventPeople).values({ eventId: e.id, personId: p!.id, role: "Speaker", position: 0 });
  return p!.id;
};

test("loved: nothing yet is an empty list", async () => {
  fresh();
  assert.deepEqual(await loved(), []);
});

test("loved: 10 counted loves to show, 9 isn't enough", async () => {
  fresh();
  const nine = await ev(), ten = await ev();
  await love(nine, 9);
  await love(ten, 10);
  const items = await loved();
  assert.deepEqual(items.map((i) => [i.id, i.loves]), [[ten.hostId, 10]]);
});

test("loved: the last 30 days by the event's end; an old event re-loved today doesn't count, nor one not over", async () => {
  fresh();
  const under = await ev(30 * DAY - HOUR), over = await ev(30 * DAY + HOUR), old = await ev(40 * DAY), future = await ev(-HOUR);
  for (const e of [under, over, old, future]) await love(e, 10);
  assert.deepEqual(await ids(), [under.hostId]);
  // A love made before the window on an event inside it doesn't count either.
  const e = await ev(HOUR);
  await love(e, 10, { at: t.now() - 31 * DAY });
  assert.deepEqual(await ids(), [under.hostId]);
  // Two hours on: under is out, and future has ended.
  t.tick(2 * HOUR);
  assert.deepEqual(await ids(), [future.hostId]);
});

test("loved: private, paused or suspended hosts, link-only and cancelled events are left out; acts must be visible too", async () => {
  fresh();
  const priv = await ev(), paused = await ev(), susp = await ev(), link = await ev(), cancelled = await ev(), shown = await ev(), nine = await ev(), actor = await ev();
  for (const e of [priv, paused, susp, link, cancelled, shown]) await love(e, 10);
  await love(nine, 9);
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, priv.hostId));
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, paused.hostId));
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, susp.hostId));
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, link.id));
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, cancelled.id));
  // shown's acts: a private, a paused and a suspended host, none credited; shown's own host still is.
  for (const h of [priv, paused, susp]) await act(shown, h.hostId);
  // A visible host that's an act on hidden events gets nothing from them.
  await act(priv, actor.hostId);
  await act(link, actor.hostId);
  // A person on 9 counted loves plus a hidden event's 10.
  await person("Hidden Half", nine, priv);
  assert.deepEqual(await ids(), [shown.hostId]);
});

test("loved: deleted, suspended, review, no longer let in, not confirmed and the host's own team don't count", async () => {
  fresh();
  const owner = await join();
  const make = async (extra: (e: E) => Promise<unknown>) => {
    const e = await ev(HOUR);
    await love(e, 9);
    await extra(e);
    return e;
  };
  const deleted = await make((e) => love(e, 1, { user: { deletedAt: new Date(t.now()) } }));
  await person("Nine Counted", deleted); // 9 counted + 1 from a deleted account
  await make((e) => love(e, 1, { user: { suspendedAt: new Date(t.now()) } })); // for good
  const forADay = await make((e) => love(e, 1, { user: { suspendedAt: new Date(t.now()), suspendedUntil: new Date(t.now() + DAY) } }));
  await make((e) => love(e, 1, { user: { review: "guest1" } }));
  await make((e) => love(e, 1, { admitted: 0 })); // the door undone
  await make((e) => love(e, 1, { status: "cancelled" })); // refunded
  const seat = (hostId: string, userId: string, o: { eventId?: string; endedAt?: Date } = {}) =>
    t.db.insert(teamRoles).values({ hostId, role: "crew", contact: `+9199${randomUUID().slice(0, 8).replace(/\D/g, "0")}`, userId, addedBy: owner.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()), ...o });
  await make(async (e) => seat(e.hostId, (await love(e, 1))[0]!)); // the host's crew
  await make(async (e) => seat(e.hostId, (await love(e, 1))[0]!, { eventId: e.id })); // crew on this one event
  // Seats that don't exclude: one on an unrelated host, and one on this host that has ended.
  const kept = await ev(HOUR), other = await ev(HOUR);
  const [u1, u2] = await love(kept, 10);
  await seat(other.hostId, u1!);
  await seat(kept.hostId, u2!, { endedAt: new Date(t.now()) });
  assert.deepEqual(await ids(), [kept.hostId]);
  // The day's suspension lapses: that love counts again.
  t.tick(DAY + 1000);
  assert.deepEqual((await ids()).sort(), [forADay.hostId, kept.hostId].sort());
});

test("loved: hosts for their own events and acts, people for their line-ups, each (host, event) once", async () => {
  fresh();
  const a = await ev(), b = await ev();
  await love(a, 6);
  await love(b, 5);
  // b's host is also an act on a: 5 on its own + 6 as an act = 11. a's host only has 6. Listing it as an act on its own
  // event too doesn't count a's loves twice.
  await act(a, b.hostId);
  await act(b, b.hostId);
  const pid = await person("Meera Rao", a, b);
  const [h] = await t.db.select({ slug: hosts.slug, name: hosts.name }).from(hosts).where(eq(hosts.id, b.hostId));
  // A tie at 11: "Heart Club …" before "Meera Rao".
  assert.deepEqual(await loved(), [
    { kind: "host", id: b.hostId, slug: h!.slug, name: h!.name, line: "Comedy group", logo: null, loves: 11, next: null },
    { kind: "person", id: pid, name: "Meera Rao", line: "Meera Rao line", loves: 11, next: null },
  ]);
});

test("loved: most first, a tie by name, hosts and people mixed, top 9", async () => {
  fresh();
  const es = [await ev(), await ev(), await ev(), await ev()];
  await love(es[0]!, 14);
  await love(es[1]!, 12);
  await love(es[2]!, 12);
  await love(es[3]!, 10);
  await t.db.update(hosts).set({ name: "Zed Club" }).where(eq(hosts.id, es[1]!.hostId));
  await t.db.update(hosts).set({ name: "Aye Club" }).where(eq(hosts.id, es[2]!.hostId));
  const p1 = await person("Kabir", es[0]!); // 14, after es[0]'s "Heart Club …"
  const p2 = await person("Anu", es[3]!); // 10, before es[3]'s "Heart Club …", which is sixth
  const more = [await person("Nia", es[3]!), await person("Om", es[3]!), await person("Ravi", es[3]!)];
  await person("Zara", es[3]!); // tenth: cut
  const items = await loved();
  assert.equal(items.length, 9);
  assert.deepEqual(items.map((i) => [i.id, i.loves]), [
    [es[0]!.hostId, 14], [p1, 14], [es[2]!.hostId, 12], [es[1]!.hostId, 12], [p2, 10], [es[3]!.hostId, 10], ...more.map((id) => [id, 10]),
  ]);
  const p = items.find((i) => i.kind === "person")!;
  assert.deepEqual(Object.keys(p).sort(), ["id", "kind", "line", "loves", "name", "next"]);
  const h = items.find((i) => i.kind === "host")!;
  assert.deepEqual(Object.keys(h).sort(), ["id", "kind", "line", "logo", "loves", "name", "next", "slug"]);
});

test("loved: next is the soonest listed event, a host's own or one it's an act on, a person's one they're on; else null", async () => {
  fresh();
  const o1 = await join(), o2 = await join(), o3 = await join(), o4 = await join();
  const own = await ev(HOUR, o1), actor = await ev(HOUR, o2), none = await ev(HOUR, o3), hid = await ev(HOUR, o4);
  for (const e of [own, actor, none, hid]) await love(e, 10);
  // own's host: one of its own a day on, one in an hour (soonest wins).
  const later = await publish(o1, own.hostId), sooner = await publish(o1, own.hostId);
  await t.db.update(events).set({ startsAt: new Date(t.now() + DAY), endsAt: new Date(t.now() + DAY + 2 * HOUR) }).where(eq(events.id, later.id));
  const pid = await person("Meera Rao", own, later); // 10 from own; next is later, the one they're on
  // actor's host is only an act on another host's event.
  const other = await publish(o2, await newHost(o2));
  await act(other, actor.hostId);
  // hid's host: a link-only and a cancelled one of its own, and an act on a private host's.
  const link = await publish(o4, hid.hostId), off = await publish(o4, hid.hostId), priv = await publish(o4, await newHost(o4));
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, link.id));
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, off.id));
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, priv.hostId));
  await act(priv, hid.hostId);
  const items = await loved();
  const next = (id: string) => items.find((i) => i.id === id)!.next;
  const n = next(own.hostId)!;
  assert.equal(n.id, sooner.id);
  assert.ok(n.slug && n.poster);
  assert.equal(n.tiers.length, 1);
  assert.equal(next(actor.hostId)!.id, other.id);
  assert.equal(next(pid)!.id, later.id);
  assert.equal(next(none.hostId), null);
  assert.equal(next(hid.hostId), null);
});

test("loved: a person on only a later date of a series gets that date as next", async () => {
  fresh();
  const o = await join();
  const e = await ev(HOUR, o);
  await love(e, 10);
  const first = await publish(o, e.hostId), second = await publish(o, e.hostId);
  const [s] = await t.db.insert(eventSeries).values({ hostId: e.hostId, every: "week", count: 2, anchor: new Date(t.now() + HOUR), lengthMs: 2 * HOUR, createdBy: o.me.id }).returning({ id: eventSeries.id });
  await t.db.update(events).set({ seriesId: s!.id, seriesIndex: 0 }).where(eq(events.id, first.id));
  await t.db.update(events).set({ seriesId: s!.id, seriesIndex: 1, startsAt: new Date(t.now() + 7 * DAY + HOUR), endsAt: new Date(t.now() + 7 * DAY + 3 * HOUR) }).where(eq(events.id, second.id));
  const pid = await person("Week Two", e, second);
  const items = await loved();
  assert.equal(items.find((i) => i.id === pid)!.next!.id, second.id);
  assert.equal(items.find((i) => i.id === e.hostId)!.next!.id, first.id);
});

// ---------- Totals on the host's and the person's page (APP13) ----------

const hostLoves = async (e: E) => {
  const [h] = await t.db.select({ slug: hosts.slug }).from(hosts).where(eq(hosts.id, e.hostId));
  const r = await t.call("GET", `/public/hosts/${h!.slug}`);
  assert.equal(r.status, 200);
  return r.body.loves;
};
const personLoves = async (id: string) => (await t.call("GET", `/public/people/${id}`)).body.loves;

test("totals: all time, from 10, on the host's page and the person's", async () => {
  const a = await ev(), b = await ev();
  const pid = await person("Tara Total", a, b);
  await love(a, 9);
  assert.equal(await hostLoves(a), null);
  assert.equal(await personLoves(pid), null);
  await love(a, 1);
  await love(b, 4);
  t.tick(90 * DAY); // long out of Most loved this month
  assert.deepEqual(await ids(), []);
  assert.equal(await hostLoves(a), 10);
  assert.equal(await hostLoves(b), null);
  assert.equal(await personLoves(pid), 14);
  // As an act on a, b's host gets a's too, each event once.
  await act(a, b.hostId);
  await act(b, b.hostId);
  assert.equal(await hostLoves(b), 14);
  assert.equal(await hostLoves(a), 10);
});

test("totals: only loves that count, on events anyone can see that are over", async () => {
  const e = await ev(), hidden = await ev(), future = await ev(-HOUR);
  const pid = await person("Uma Counted", e, hidden, future);
  await love(e, 10);
  await love(e, 1, { user: { deletedAt: new Date(t.now()) } });
  await love(e, 1, { user: { review: "guest2" } });
  await love(e, 1, { admitted: 0 });
  await love(e, 1, { status: "cancelled" });
  await love(hidden, 10);
  await love(future, 10);
  await t.db.update(events).set({ visibility: "link" }).where(eq(events.id, hidden.id));
  assert.equal(await hostLoves(e), 10);
  assert.equal(await hostLoves(hidden), null);
  assert.equal(await personLoves(pid), 10);
});
