import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, isNull } from "drizzle-orm";
import postgres from "postgres";
import { HostEvents, TeamEvent } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { eventActs, events, eventSlugs, hosts, teamRoles, ticketTypes } from "../db/schema.ts";

let t: Awaited<ReturnType<typeof testApp>>;
// A second connection that holds the host's row lock, so a change can land while requests wait on it.
let lock: ReturnType<typeof postgres>;
before(async () => {
  t = await testApp();
  lock = postgres(t.url, { max: 1, onnotice: () => {} });
});
after(async () => {
  await lock.end();
  await t.close();
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Holds the host's row FOR UPDATE, starts the requests, lets them queue, makes `change` in the same transaction, then
// commits: the requests read the host only after the change.
const during = async <T>(hostId: string, requests: (() => Promise<T>)[], change: (sql: any) => Promise<unknown>) => {
  let started: Promise<T>[] = [];
  await lock.begin(async (sql: any) => {
    await sql`select 1 from hosts where id = ${hostId} for update`;
    started = requests.map((r) => r());
    await sleep(400);
    await change(sql);
    await sleep(200);
  });
  return Promise.all(started);
};

const device = { name: "iPhone", client: "app" as const };
let n = 0;
const phone = () => `8${String(4_000_000 + ++n * 11).padStart(9, "0")}`;
const e164 = (p: string) => `+91${p}`;
const HOUR = 3600_000, DAY = 24 * HOUR;

const join = async (p = phone()) => {
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(e164(p)), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  assert.equal(s.body.step, "signedIn");
  return { p, ...s.body } as { p: string; access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const start = async (u: P, name = "Punchline Collective") => (await as(u)("POST", "/hosts", { name, kind: "comedy-group", city: "Hyderabad" })).body as { id: string; slug: string };
const addAdmin = async (owner: P, hostId: string, who: P) => {
  const inv = await as(owner)("POST", `/hosts/${hostId}/team`, { to: who.p });
  assert.equal((await as(who)("POST", `/invites/${inv.body.id}/accept`)).status, 200);
  assert.equal((await as(owner)("POST", `/hosts/${hostId}/team/${inv.body.id}/confirm`)).status, 200);
  return inv.body.id as string;
};
const draft = async (u: P, hostId: string, title = "Open Mic Night") => {
  const r = await as(u)("POST", `/hosts/${hostId}/events`, { title });
  assert.equal(r.status, 201);
  return TeamEvent.parse(r.body);
};
// A published event always has a place (publishing needed one), so a seeded one gets it unless the seed sets its own.
const seed = (id: string, set: Partial<typeof events.$inferInsert>) =>
  t.db.update(events).set({ ...(set.status === "published" ? { ...place, placeId: null } : {}), ...set }).where(eq(events.id, id));
const row = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!;
const slugsOf = async (id: string) => (await t.db.select().from(eventSlugs).where(eq(eventSlugs.eventId, id))).map((s) => s.slug);
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
const ago = (ms: number) => new Date(t.now() - ms);
const ahead = (ms: number) => new Date(t.now() + ms);

test("an Admin creates a draft from its name", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  const e = await draft(a, h.id, "Open Mic Night!");
  assert.match(e.slug, /^open-mic-night-[0-9a-f]{6}$/);
  assert.equal(e.status, "draft");
  assert.equal(e.visibility, "public");
  assert.equal(e.hostId, h.id);
  assert.equal(e.title, "Open Mic Night!");
  assert.deepEqual(await slugsOf(e.id), [e.slug]);
  assert.equal((await row(e.id)).createdBy, a.me.id);

  assert.equal((await as(out)("POST", `/hosts/${h.id}/events`, { title: "Nope" })).status, 404);
  assert.equal((await as(a)("POST", "/hosts/not-a-uuid/events", { title: "Nope" })).status, 404);
  assert.equal((await as(a)("POST", `/hosts/${h.id}/events`, { title: "   " })).status, 400);
});

test("a private host's draft is link-only; a paused host may still create, a suspended one may not", async () => {
  const a = await join();
  const h = await start(a);
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, h.id));
  assert.equal((await draft(a, h.id)).visibility, "link");
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, h.id));
  await draft(a, h.id);
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, h.id));
  const r = await as(a)("POST", `/hosts/${h.id}/events`, { title: "Nope" });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "hostClosed");
});

test("an Admin edits a draft: several fields, a place, dates and a cleared date", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  const start1 = "2026-12-20T13:00:00.000Z", end1 = "2026-12-20T16:00:00.000Z";
  const r = await as(a)("PATCH", `/events/${e.id}`, {
    title: "Big Night", category: "comedy", startsAt: start1, endsAt: end1, place, online: true, onlineLink: "https://meet.example.com/x",
    about: "Laughs", agenda: [{ at: start1, item: "Doors" }], faq: [{ q: "Parking?", a: "Yes" }], terms: ["No refunds"],
  });
  assert.equal(r.status, 200);
  const p = TeamEvent.parse(r.body);
  assert.equal(p.title, "Big Night");
  assert.equal(p.startsAt, start1);
  assert.equal(p.place?.venue, "Hall");
  assert.equal(p.place?.placeId, null);
  assert.equal(p.online, true);
  assert.equal(p.agenda.length, 1);
  assert.deepEqual(p.terms, ["No refunds"]);
  assert.equal(p.slug, e.slug); // not asked
  assert.ok(Date.parse(p.updatedAt) >= Date.parse(e.updatedAt));

  // Only what was sent changes.
  assert.equal(TeamEvent.parse((await as(a)("PATCH", `/events/${e.id}`, { about: null })).body).title, "Big Night");

  // A place cleared clears all seven columns.
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { place: null })).status, 200);
  const cleared = await row(e.id);
  for (const k of ["venue", "address", "area", "city", "lat", "lng", "placeId"] as const) assert.equal(cleared[k], null, k);

  const nulled = await as(a)("PATCH", `/events/${e.id}`, { startsAt: null });
  assert.equal(nulled.body.startsAt, null);
  assert.equal(nulled.body.endsAt, end1);
});

test("start and end are checked against what's stored; empty and bad bodies are refused", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  await as(a)("PATCH", `/events/${e.id}`, { startsAt: "2026-12-20T13:00:00.000Z" });
  const r = await as(a)("PATCH", `/events/${e.id}`, { endsAt: "2026-12-20T12:00:00.000Z" });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "endsBeforeStart");
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, {})).status, 400);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { title: "" })).status, 400);
});

test("a new link keeps the old; the old comes back; another event's doesn't", async () => {
  const a = await join();
  const h = await start(a);
  const e1 = await draft(a, h.id, "First");
  const e2 = await draft(a, h.id, "Second");
  const r = await as(a)("PATCH", `/events/${e1.id}`, { slug: "first-night" });
  assert.equal(r.status, 200);
  assert.equal(r.body.slug, "first-night");
  assert.deepEqual((await slugsOf(e1.id)).sort(), [e1.slug, "first-night"].sort());
  assert.equal((await as(a)("PATCH", `/events/${e1.id}`, { slug: e1.slug })).body.slug, e1.slug);

  const clash = await as(a)("PATCH", `/events/${e2.id}`, { slug: "first-night" });
  assert.equal(clash.status, 409);
  assert.equal(clash.body.error, "linkTaken");
  const old = await as(a)("PATCH", `/events/${e2.id}`, { slug: e1.slug });
  assert.equal(old.status, 409);
  assert.equal(old.body.error, "linkTaken");
  assert.equal((await row(e2.id)).slug, e2.slug);
});

test("a cancelled event can't be edited; an ended one keeps its date and place locked", async () => {
  const a = await join();
  const h = await start(a);
  const gone = await draft(a, h.id, "Cancelled");
  await seed(gone.id, { status: "cancelled", cancelledAt: ago(HOUR), cancelledBy: a.me.id, cancelReason: "Rain", publishedAt: ago(DAY), startsAt: ahead(DAY), endsAt: ahead(DAY + HOUR) });
  const c = await as(a)("PATCH", `/events/${gone.id}`, { title: "Back" });
  assert.equal(c.status, 409);
  assert.equal(c.body.error, "cancelled");

  const done = await draft(a, h.id, "Ended");
  await seed(done.id, { status: "published", publishedAt: ago(3 * DAY), startsAt: ago(2 * DAY), endsAt: ago(DAY) });
  const locked = await as(a)("PATCH", `/events/${done.id}`, { startsAt: ahead(DAY).toISOString() });
  assert.equal(locked.status, 409);
  assert.equal(locked.body.error, "ended");
  assert.equal((await as(a)("PATCH", `/events/${done.id}`, { place: { ...place, venue: "Other" } })).status, 409);
  const ok = await as(a)("PATCH", `/events/${done.id}`, { title: "Ended, renamed" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.title, "Ended, renamed");
});

test("a private host's event can't be made public", async () => {
  const a = await join();
  const h = await start(a);
  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, h.id));
  const e = await draft(a, h.id);
  const r = await as(a)("PATCH", `/events/${e.id}`, { visibility: "public" });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "linkOnly");
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { visibility: "link" })).status, 200);
});

test("an Admin whose seat has ended, and anyone outside the team, finds nothing", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  assert.equal((await as(out)("PATCH", `/events/${e.id}`, { title: "Mine" })).status, 404);
  assert.equal((await as(out)("GET", `/events/${e.id}`)).status, 404);
  assert.equal((await as(a)("PATCH", "/events/not-a-uuid", { title: "Mine" })).status, 404);
  await t.db.update(teamRoles).set({ endedAt: ago(1000) }).where(and(eq(teamRoles.hostId, h.id), eq(teamRoles.userId, a.me.id), isNull(teamRoles.endedAt)));
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { title: "Mine" })).status, 404);
  assert.equal((await as(a)("GET", `/events/${e.id}`)).status, 404);
  assert.equal((await row(e.id)).title, "Open Mic Night");
});

test("a suspended host's events can be read but not edited", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, h.id));
  const r = await as(a)("PATCH", `/events/${e.id}`, { title: "Nope" });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "hostClosed");
  assert.equal((await as(a)("GET", `/events/${e.id}`)).status, 200);
});

test("GET /events/:id: an Admin reads it", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  const r = await as(a)("GET", `/events/${e.id}`);
  assert.equal(r.status, 200);
  assert.deepEqual(TeamEvent.parse(r.body), e);
  assert.equal((await as(out)("GET", `/events/${e.id}`)).status, 404);
  assert.equal((await as(a)("GET", "/events/nope")).status, 404);
});

test("a host's events split into drafts, upcoming and past, each in its order", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  const mk = async (title: string, set: Partial<typeof events.$inferInsert>) => {
    const e = await draft(a, h.id, title);
    await seed(e.id, set);
    return e.id;
  };
  const d1 = await mk("Draft old", { updatedAt: ago(3 * DAY) });
  const d2 = await mk("Draft new", { updatedAt: ago(HOUR) });
  const pub = { status: "published" as const, publishedAt: ago(10 * DAY) };
  const u2 = await mk("Later", { ...pub, startsAt: ahead(5 * DAY), endsAt: ahead(5 * DAY + HOUR) });
  const u1 = await mk("Sooner", { ...pub, startsAt: ahead(DAY), endsAt: ahead(DAY + HOUR) });
  const u3 = await mk("Open ended", { ...pub, startsAt: null, endsAt: null });
  const p1 = await mk("Older", { ...pub, startsAt: ago(5 * DAY), endsAt: ago(5 * DAY - HOUR) });
  const p2 = await mk("Newer", { ...pub, startsAt: ago(2 * DAY), endsAt: ago(2 * DAY - HOUR) });
  const x = await mk("Cancelled gone", { status: "cancelled", cancelledAt: ago(DAY), startsAt: ago(3 * DAY), endsAt: ago(3 * DAY - HOUR) });
  // Another host's events never show.
  const other = await start(a, "Other Host");
  await draft(a, other.id, "Elsewhere");

  const r = await as(a)("GET", `/hosts/${h.id}/events`);
  assert.equal(r.status, 200);
  const list = HostEvents.parse(r.body);
  assert.deepEqual(list.drafts.map((e) => e.id), [d2, d1]);
  assert.deepEqual(list.upcoming.map((e) => e.id), [u1, u2, u3]);
  assert.deepEqual(list.past.map((e) => e.id), [p2, x, p1]);

  assert.equal((await as(out)("GET", `/hosts/${h.id}/events`)).status, 404);
  assert.equal((await as(a)("GET", "/hosts/nope/events")).status, 404);
});

test("a list row carries its picture, place, price, sales window and what a draft still needs", async () => {
  const a = await join();
  const h = await start(a);
  const d = await draft(a, h.id, "Bare");
  const e = await draft(a, h.id, "Full");
  const set = { status: "published" as const, publishedAt: ago(DAY), startsAt: ahead(DAY), endsAt: ahead(DAY + HOUR), category: "comedy", poster: "p.webp", wide: "w.webp" };
  await seed(e.id, set);
  await t.db.insert(ticketTypes).values([
    { eventId: e.id, name: "Early", pricePaise: 10000, quantity: 20, salesStartAt: ago(DAY), salesEndAt: ahead(HOUR) },
    { eventId: e.id, name: "Door", pricePaise: 25000, quantity: 10, salesStartAt: ago(2 * DAY), salesEndAt: ahead(2 * HOUR) },
  ]);
  const list = HostEvents.parse((await as(a)("GET", `/hosts/${h.id}/events`)).body);
  const bare = list.drafts.find((r) => r.id === d.id)!;
  assert.deepEqual(bare.missing, ["poster", "when", "where", "category", "tickets"]);
  assert.deepEqual([bare.picture, bare.venue, bare.publishedAt, bare.pricePaise, bare.salesStartAt, bare.salesEndAt], [null, null, null, null, null, null]);
  const full = list.upcoming[0]!;
  assert.deepEqual(full.missing, []);
  assert.equal(full.picture, "w.webp"); // the 4:3 over the poster
  assert.equal(full.venue, place.venue);
  assert.equal(full.publishedAt, set.publishedAt.toISOString());
  assert.equal(full.pricePaise, 10000);
  assert.equal(full.salesStartAt, ago(2 * DAY).toISOString());
  assert.equal(full.salesEndAt, ahead(2 * HOUR).toISOString());
  assert.equal(full.capacity, 30);
  // One type with no sales end: no end for the event; a draft lacking only a poster says just that.
  await t.db.insert(ticketTypes).values({ eventId: e.id, name: "Late", pricePaise: 0, quantity: null, salesStartAt: ago(DAY) });
  await seed(d.id, { ...set, status: "draft", publishedAt: null, poster: null, wide: null, ...place, placeId: null });
  await t.db.insert(ticketTypes).values({ eventId: d.id, name: "Free", pricePaise: 0 });
  const again = HostEvents.parse((await as(a)("GET", `/hosts/${h.id}/events`)).body);
  const up = again.upcoming[0]!;
  assert.deepEqual([up.salesStartAt, up.salesEndAt, up.capacity, up.pricePaise], [ago(2 * DAY).toISOString(), null, null, 0]);
  const dr = again.drafts.find((r) => r.id === d.id)!;
  assert.deepEqual([dr.missing, dr.pricePaise, dr.picture], [["poster"], 0, null]);
  // Publish refuses it for the same.
  const pub = await as(a)("POST", `/events/${d.id}/publish`);
  assert.deepEqual([pub.status, pub.body.missing], [409, ["poster"]]);
});

test("a running event is upcoming; past shows the newest 50", async () => {
  const a = await join();
  const h = await start(a);
  const running = await draft(a, h.id, "Running");
  await seed(running.id, { status: "published", publishedAt: ago(DAY), startsAt: ago(HOUR), endsAt: ahead(HOUR) });
  const first = await draft(a, h.id, "Seed");
  await t.db.delete(eventSlugs).where(eq(eventSlugs.eventId, first.id));
  await t.db.delete(events).where(eq(events.id, first.id));
  // 51 past events, one an hour older than the last.
  await t.db.insert(events).values(
    Array.from({ length: 51 }, (_, i) => ({
      hostId: h.id, slug: `past-${i}-aaaaaa`, title: `Past ${i}`, status: "published" as const, publishedAt: ago(100 * DAY), createdBy: a.me.id,
      startsAt: ago((i + 2) * DAY), endsAt: ago((i + 2) * DAY - HOUR),
    })),
  );
  const list = HostEvents.parse((await as(a)("GET", `/hosts/${h.id}/events`)).body);
  assert.deepEqual(list.upcoming.map((e) => e.id), [running.id]);
  assert.equal(list.past.length, 50);
  assert.equal(list.past[0]!.title, "Past 0");
  assert.equal(list.past[49]!.title, "Past 49");
});

test("a second Admin creates, edits and reads; an unconfirmed seat, and another host's Admin, find nothing", async () => {
  const owner = await join(), second = await join(), waiting = await join(), elsewhere = await join();
  const h = await start(owner);
  await addAdmin(owner, h.id, second);
  const inv = await as(owner)("POST", `/hosts/${h.id}/team`, { to: waiting.p });
  assert.equal((await as(waiting)("POST", `/invites/${inv.body.id}/accept`)).status, 200); // accepted, never confirmed
  const other = await start(elsewhere, "Another Host");
  await draft(elsewhere, other.id);

  const e = await draft(second, h.id, "By the second");
  assert.equal((await as(second)("PATCH", `/events/${e.id}`, { about: "Hello" })).status, 200);
  assert.equal((await as(second)("GET", `/events/${e.id}`)).status, 200);
  assert.equal(HostEvents.parse((await as(second)("GET", `/hosts/${h.id}/events`)).body).drafts.length, 1);

  for (const u of [waiting, elsewhere]) {
    assert.equal((await as(u)("POST", `/hosts/${h.id}/events`, { title: "No" })).status, 404);
    assert.equal((await as(u)("GET", `/hosts/${h.id}/events`)).status, 404);
    assert.equal((await as(u)("GET", `/events/${e.id}`)).status, 404);
    assert.equal((await as(u)("PATCH", `/events/${e.id}`, { title: "No" })).status, 404);
  }
});

test("an archived host's owner is told it's closed; its other Admins find nothing", async () => {
  const owner = await join(), second = await join();
  const h = await start(owner);
  await addAdmin(owner, h.id, second);
  const e = await draft(owner, h.id);
  assert.equal((await as(owner)("POST", `/hosts/${h.id}/archive`)).status, 200);
  for (const r of [await as(owner)("POST", `/hosts/${h.id}/events`, { title: "No" }), await as(owner)("PATCH", `/events/${e.id}`, { title: "No" })]) {
    assert.equal(r.status, 409);
    assert.equal(r.body.error, "hostClosed");
  }
  assert.equal((await as(second)("POST", `/hosts/${h.id}/events`, { title: "No" })).status, 404);
  assert.equal((await as(second)("GET", `/events/${e.id}`)).status, 404);
  assert.equal((await as(second)("GET", `/hosts/${h.id}/events`)).status, 404);
});

test("a seat removed while requests wait on the host lock finds nothing", async () => {
  const owner = await join(), second = await join();
  const h = await start(owner);
  await addAdmin(owner, h.id, second);
  const e = await draft(second, h.id);
  const [post, patch] = await during(
    h.id,
    [() => as(second)("POST", `/hosts/${h.id}/events`, { title: "Late" }), () => as(second)("PATCH", `/events/${e.id}`, { title: "Late" })],
    (sql) => sql`update team_roles set ended_at = now() where host_id = ${h.id} and user_id = ${second.me.id} and ended_at is null`,
  );
  assert.equal(post!.status, 404);
  assert.equal(patch!.status, 404);
  assert.equal((await row(e.id)).title, "Open Mic Night");
});

test("a host suspended while requests wait on the host lock is closed", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  const [post, patch] = await during(
    h.id,
    [() => as(a)("POST", `/hosts/${h.id}/events`, { title: "Late" }), () => as(a)("PATCH", `/events/${e.id}`, { title: "Late" })],
    (sql) => sql`update hosts set status = 'suspended' where id = ${h.id}`,
  );
  for (const r of [post!, patch!]) {
    assert.equal(r.status, 409);
    assert.equal(r.body.error, "hostClosed");
  }
  assert.equal((await row(e.id)).title, "Open Mic Night");
});

test("a host holds at most 50 drafts", async () => {
  const a = await join();
  const h = await start(a);
  await t.db.insert(events).values(
    Array.from({ length: 50 }, (_, i) => ({ hostId: h.id, slug: `many-${i}-bbbbbb`, title: `Draft ${i}`, createdBy: a.me.id })),
  );
  const r = await as(a)("POST", `/hosts/${h.id}/events`, { title: "One too many" });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "tooManyDrafts");
  // A published event isn't a draft: freeing one makes room.
  const [one] = await t.db.select().from(events).where(eq(events.hostId, h.id)).limit(1);
  await seed(one!.id, { status: "published" });
  assert.equal((await as(a)("POST", `/hosts/${h.id}/events`, { title: "Room again" })).status, 201);
});

test("an event keeps at most 10 links; one it had comes back", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  for (let i = 1; i <= 9; i++) assert.equal((await as(a)("PATCH", `/events/${e.id}`, { slug: `link-number-${i}` })).status, 200, `link ${i}`);
  assert.equal((await slugsOf(e.id)).length, 10);
  const r = await as(a)("PATCH", `/events/${e.id}`, { slug: "link-number-10" });
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "tooManyLinks");
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { slug: e.slug })).body.slug, e.slug);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { slug: "link-number-3" })).status, 200);
});

test("a host that goes private shows its events as link-only; the event keeps its own choice", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  assert.equal(e.visibility, "public");
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { visibility: "private" })).status, 200);
  assert.equal((await as(a)("GET", `/events/${e.id}`)).body.visibility, "link");
  assert.equal(HostEvents.parse((await as(a)("GET", `/hosts/${h.id}/events`)).body).drafts[0]!.visibility, "link");
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { title: "Renamed" })).body.visibility, "link");
  assert.equal((await row(e.id)).visibility, "public");
  assert.equal((await as(a)("PATCH", `/hosts/${h.id}`, { visibility: "public" })).status, 200);
  assert.equal((await as(a)("GET", `/events/${e.id}`)).body.visibility, "public");
});

test("a published event can't have its end moved into the past, and a whole form sent back after it ended is fine", async () => {
  const a = await join();
  const h = await start(a);
  const live = await draft(a, h.id, "Live");
  await seed(live.id, { status: "published", publishedAt: ago(DAY), startsAt: ago(HOUR), endsAt: ahead(HOUR) });
  const early = await as(a)("PATCH", `/events/${live.id}`, { endsAt: ago(1000).toISOString() });
  assert.equal(early.status, 400);
  assert.equal(early.body.error, "endInPast");
  assert.equal((await as(a)("PATCH", `/events/${live.id}`, { endsAt: ahead(2 * HOUR).toISOString() })).status, 200);

  const done = await draft(a, h.id, "Done");
  const startsAt = ago(2 * DAY), endsAt = ago(DAY);
  await seed(done.id, { status: "published", publishedAt: ago(3 * DAY), startsAt, endsAt, timezone: "Asia/Kolkata", online: false });
  const form = await as(a)("PATCH", `/events/${done.id}`, { title: "Renamed", startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), timezone: "Asia/Kolkata", place, online: false, onlineLink: null });
  assert.equal(form.status, 200);
  assert.equal(form.body.title, "Renamed");
});

test("an agenda's times are stored in one form", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  const r = await as(a)("PATCH", `/events/${e.id}`, { agenda: [{ at: "2026-12-20T18:30:00+05:30", item: "Doors" }] });
  assert.equal(r.body.agenda[0].at, "2026-12-20T13:00:00.000Z");
});

test("a team event carries exactly its documented keys", async () => {
  const a = await join();
  const h = await start(a);
  const keys = [
    "id", "hostId", "slug", "status", "visibility", "title", "category", "startsAt", "endsAt", "movedFrom", "timezone", "place", "online", "onlineLink",
    "about", "agenda", "faq", "terms", "vibes", "details", "inRoom", "minAge", "languages", "poster", "wide", "wideEdge", "tone", "publishedAt", "cancelledAt", "cancelReason", "saved", "venueAsk", "venueWaits", "series", "createdAt", "updatedAt",
  ].sort();
  const made = await as(a)("POST", `/hosts/${h.id}/events`, { title: "Keys" });
  assert.deepEqual(Object.keys(made.body).sort(), keys);
  assert.deepEqual(Object.keys((await as(a)("GET", `/events/${made.body.id}`)).body).sort(), keys);
  assert.deepEqual(Object.keys((await as(a)("PATCH", `/events/${made.body.id}`, { title: "Keys 2" })).body).sort(), keys);
  const rowKeys = ["id", "slug", "status", "visibility", "title", "category", "startsAt", "endsAt", "timezone", "area", "city", "online", "sold", "checkedIn", "capacity", "refundsOpen", "soldDays",
    "picture", "venue", "publishedAt", "updatedAt", "pricePaise", "salesStartAt", "salesEndAt", "missing", "series"].sort();
  assert.deepEqual(Object.keys((await as(a)("GET", `/hosts/${h.id}/events`)).body.drafts[0]).sort(), rowKeys);
});

test("the refund cut-off's control off (this app's default): the team's reads leave it out and a change is refused; buyers still read it", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  await seed(e.id, { status: "published", publishedAt: ago(DAY), startsAt: ahead(DAY), endsAt: ahead(DAY + HOUR), refundCutoffHours: 48 });
  const no = await as(a)("PATCH", `/events/${e.id}`, { refundCutoffHours: 12, about: "Nope" });
  assert.deepEqual([no.status, no.body.error, no.body.message], [409, "cutoffOff", "The refund cut-off can't be changed yet."]);
  const same = await as(a)("PATCH", `/events/${e.id}`, { refundCutoffHours: 48, about: "Same" });
  assert.deepEqual([same.status, same.body.about], [200, "Same"]);
  for (const r of [same, await as(a)("GET", `/events/${e.id}`)]) assert.ok(!("refundCutoffHours" in r.body) && !("refundCutoffLocked" in r.body));
  assert.equal((await row(e.id)).refundCutoffHours, 48);
  assert.equal((await t.call("GET", `/public/events/${e.slug}`)).body.refundCutoffHours, 48);
});

test("the questions' control off (this app's default): the team's reads leave them out and a change is refused; buyers are still asked", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  const q = { id: "0b8f6f0e-1111-4111-8111-111111111111", kind: "text" as const, ask: "T-shirt size", must: true, tickets: null };
  await seed(e.id, { status: "published", publishedAt: ago(DAY), startsAt: ahead(DAY), endsAt: ahead(DAY + HOUR), questions: [q] });
  const no = await as(a)("PATCH", `/events/${e.id}`, { questions: [], about: "Nope" });
  assert.deepEqual([no.status, no.body.error], [409, "questionsOff"]);
  const same = await as(a)("PATCH", `/events/${e.id}`, { questions: [q], about: "Same" });
  assert.deepEqual([same.status, same.body.about], [200, "Same"]);
  for (const r of [same, await as(a)("GET", `/events/${e.id}`)]) assert.ok(!("questions" in r.body));
  assert.deepEqual((await t.call("GET", `/public/events/${e.slug}`)).body.questions, [q]);
});

test("kind details, inRoom and age round-trip; once it has started, the host can't flip the room", async () => {
  const a = await join();
  const h = await start(a);
  const e = await draft(a, h.id);
  const details = { teamMin: 2, teamMax: 4, tracks: [{ name: "AI", brief: "Build with models" }], criteria: [{ name: "Idea", weight: 100 }] };
  const r = await as(a)("PATCH", `/events/${e.id}`, { category: "hackathons", details: { ...details, language: "Hindi" }, inRoom: true, minAge: 18 });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.details, r.body.inRoom, r.body.minAge], [details, false, 18]); // the category's keys; a room only on a meetup
  const got = TeamEvent.parse((await as(a)("GET", `/events/${e.id}`)).body);
  assert.deepEqual([got.details, got.inRoom, got.minAge], [details, false, 18]);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { minAge: 16 })).status, 400);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { details: { teamMin: 5, teamMax: 4 } })).status, 400);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { minAge: null })).body.minAge, null);
  // With no category yet, details stay as they are.
  assert.deepEqual((await as(a)("PATCH", `/events/${e.id}`, { category: null, details: { language: "Hindi" } })).body.details, details);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { category: "meetups", inRoom: true })).body.inRoom, true);

  await seed(e.id, { status: "published", startsAt: ago(HOUR), endsAt: ahead(HOUR) });
  const no = await as(a)("PATCH", `/events/${e.id}`, { inRoom: false });
  assert.equal(no.status, 409);
  assert.equal(no.body.error, "started");
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { category: "comedy" })).body.error, "started"); // leaving meetups ends the room
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { inRoom: true, title: "Same switch" })).status, 200); // unchanged is fine
  // A stored switch on another category doesn't open a room by moving to meetups either.
  await seed(e.id, { category: "comedy", inRoom: true });
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { category: "meetups" })).body.error, "started");
  await seed(e.id, { category: "meetups", startsAt: ahead(HOUR), endsAt: ahead(2 * HOUR) });
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { inRoom: false })).body.inRoom, false);
});

test("a new draft may start with a category; an unknown one is refused", async () => {
  const a = await join();
  const h = await start(a);
  const r = await as(a)("POST", `/hosts/${h.id}/events`, { title: "Open Mic", category: "comedy" });
  assert.equal(r.status, 201);
  assert.equal(TeamEvent.parse(r.body).category, "comedy");
  assert.equal((await as(a)("POST", `/hosts/${h.id}/events`, { title: "Open Mic", category: "not-a-category" })).status, 400);
  assert.equal((await draft(a, h.id)).category, null);
});

// A picture straight in the test bucket under the event, as an upload leaves it.
const picture = async (eventId: string, bytes: number[]) => {
  const key = `events/${eventId}/${"a".repeat(18)}${String(++n).padStart(4, "0")}.webp`;
  await t.media.files.put(key, new Uint8Array(bytes), "image/webp");
  return `${t.media.url}/${key}`;
};
const keyOf = (link: string) => link.slice(t.media.url.length + 1);
const copy = (u: P, id: string) => as(u)("POST", `/events/${id}/copy`);

test("a copy is a new draft with the page, its own pictures, the tickets and the live acts, and no date", async () => {
  const a = await join();
  const h = await start(a);
  const act = await start(a, "Live Act"), hidden = await start(a, "Hidden Act");
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, hidden.id));
  const src = await draft(a, h.id, "Big Night");
  const poster = await picture(src.id, [1, 2, 3]), wide = await picture(src.id, [4, 5]);
  const page = {
    category: "comedy", about: "Laughs", faq: [{ q: "Parking?", a: "Yes" }], terms: ["No refunds"], vibes: ["Chill"],
    agenda: [{ at: "2026-12-20T13:00:00.000Z", item: "Doors" }], online: true, onlineLink: "https://meet.example.com/x",
    details: {}, minAge: 18 as const, refundCutoffHours: 48 as const, timezone: "Asia/Kolkata", ...place, placeId: "place-1",
  };
  await seed(src.id, {
    ...page, status: "published", publishedAt: ago(DAY), startsAt: ahead(DAY), endsAt: ahead(DAY + HOUR),
    poster, posterTone: "#111111", wide, wideEdge: "#222222", wideTone: "#333333",
  });
  await t.db.insert(ticketTypes).values([
    { eventId: src.id, name: "Early", pricePaise: 10000, quantity: 20, note: "Hurry", perPersonLimit: 4, sortOrder: 0, salesStartAt: ago(DAY), salesEndAt: ahead(HOUR) },
    { eventId: src.id, name: "Door", pricePaise: 20000, quantity: null, sortOrder: 1, salesStartAt: ago(DAY), salesEndAt: ahead(DAY) },
  ]);
  await t.db.insert(eventActs).values([{ eventId: src.id, hostId: hidden.id, position: 0 }, { eventId: src.id, hostId: act.id, position: 1 }]);
  const before = await row(src.id);

  const r = await copy(a, src.id);
  assert.equal(r.status, 201);
  const c = TeamEvent.parse(r.body);
  const got = await row(c.id);
  assert.notEqual(c.id, src.id);
  assert.notEqual(c.slug, src.slug);
  assert.deepEqual(await slugsOf(c.id), [c.slug]);
  assert.equal(c.status, "draft");
  for (const k of ["startsAt", "endsAt", "publishedAt", "cancelledAt", "cancelledBy", "cancelReason"] as const) assert.equal(got[k], null, k);
  for (const k of Object.keys(page) as (keyof typeof page)[]) assert.deepEqual(got[k], before[k], k);
  assert.equal(got.title, "Big Night");
  assert.deepEqual([got.posterTone, got.wideEdge, got.wideTone], ["#111111", "#222222", "#333333"]);
  for (const [mine, theirs] of [[got.poster!, poster], [got.wide!, wide]] as const) {
    assert.notEqual(mine, theirs);
    assert.match(keyOf(mine), new RegExp(`^events/${c.id}/[\\w-]{22}\\.webp$`));
    assert.deepEqual((await t.media.files.get(keyOf(mine)))!.bytes, (await t.media.files.get(keyOf(theirs)))!.bytes);
  }

  const tiers = await t.db.select().from(ticketTypes).where(eq(ticketTypes.eventId, c.id)).orderBy(ticketTypes.sortOrder);
  assert.deepEqual(tiers.map((k) => [k.name, k.pricePaise, k.quantity, k.note, k.perPersonLimit, k.sortOrder, k.salesStartAt, k.salesEndAt]), [
    ["Early", 10000, 20, "Hurry", 4, 0, null, null],
    ["Door", 20000, null, null, 10, 1, null, null],
  ]);
  const acts = await t.db.select().from(eventActs).where(eq(eventActs.eventId, c.id));
  assert.deepEqual(acts.map((x) => [x.hostId, x.position, x.addedBy]), [[act.id, 0, a.me.id]]);
  assert.deepEqual(await row(src.id), before); // the source doesn't change
  assert.ok(await t.media.files.get(keyOf(poster)));
  assert.ok(await t.media.files.get(keyOf(wide)));
});

test("a copy with no pictures has none; a cancelled source copies; a link-only one stays link-only", async () => {
  const a = await join();
  const h = await start(a);
  const src = await draft(a, h.id);
  await seed(src.id, { status: "cancelled", cancelledAt: ago(HOUR), cancelledBy: a.me.id, cancelReason: "Rain", visibility: "link" });
  const r = await copy(a, src.id);
  assert.equal(r.status, 201);
  const c = TeamEvent.parse(r.body);
  assert.deepEqual([c.status, c.visibility, c.poster, c.wide, c.tone, c.cancelReason], ["draft", "link", null, null, null, null]);
});

test("a copy counts against the 50 drafts and leaves no file behind when refused", async () => {
  const a = await join();
  const h = await start(a);
  const src = await draft(a, h.id);
  await seed(src.id, { poster: await picture(src.id, [9]), posterTone: "#000000" });
  await t.db.insert(events).values(
    Array.from({ length: 49 }, (_, i) => ({ hostId: h.id, slug: `copies-${i}-cccccc`, title: `Draft ${i}`, createdBy: a.me.id })),
  );
  const files = t.media.files.keys().length;
  const r = await copy(a, src.id);
  assert.equal(r.status, 409);
  assert.equal(r.body.error, "tooManyDrafts");
  assert.equal(t.media.files.keys().length, files);
});

test("only the host's Admins may copy", async () => {
  const a = await join(), out = await join();
  const h = await start(a);
  const src = await draft(a, h.id);
  assert.equal((await t.call("POST", `/events/${src.id}/copy`)).status, 401);
  assert.equal((await copy(out, src.id)).status, 404);
  assert.equal((await copy(a, "not-a-uuid")).status, 404);
  // An Admin of another host can't copy this host's event onto theirs, or anywhere.
  await start(out, "Another Collective");
  assert.equal((await copy(out, src.id)).status, 404);
});
