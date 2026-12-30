import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { and, asc, eq, inArray } from "drizzle-orm";
import sharp from "sharp";
import type { HostShows } from "@orbit/contract";
import { testApp } from "./testkit.ts";
import { runDeletions } from "./auth/deletion.ts";
import { bookings, deliveries, eventActLeaves, eventActs, events, hosts, inboxItems, staffGrants, teamRoles, ticketTypes, users } from "./db/schema.ts";

// EVENT25: a host sees the shows it's an act on and can leave one until it starts; the start's lock; and what each side hears.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR, WEEK = 7 * DAY;
const ZERO = "00000000-0000-4000-8000-000000000000";
const device = { name: "iPhone", client: "app" as const };
const place = { venue: "Hall", address: "14 Secret Lane", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
let n = 0;
const join = async (name = "Riya Kapoor") => {
  const p = `8${String(8_300_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name, dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const staff = async () => {
  const s = await join();
  await t.db.insert(staffGrants).values({ userId: s.me.id, roleId: t.roles.hosts, addedBy: s.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  return s;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
let hn = 0;
type H = { id: string; slug: string; name: string };
const start = async (u: P, name = `Act ${++hn}`) => ({ ...((await as(u)("POST", "/hosts", { name, kind: "comedy-group", city: "Hyderabad" })).body as { id: string; slug: string }), name }) as H;
const seat = (hostId: string, u: P, by: P, role: "admin" | "lead" | "crew", o: { eventId?: string; ended?: boolean } = {}) =>
  t.db.insert(teamRoles).values({
    hostId, role, eventId: o.eventId, contact: `${u.me.id}@example.com`, userId: u.me.id, addedBy: by.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()),
    ...(o.ended && { endedAt: new Date(t.now()), endReason: "removed" as const }),
  });

// A draft ready to publish, starting `s` from now, two hours long.
const draft = async (u: P, hostId: string, s = 2 * DAY, title = "Open Mic Night") => {
  const e = (await as(u)("POST", `/hosts/${hostId}/events`, { title })).body as { id: string; slug: string };
  const form = new FormData();
  form.set("image", new File([(await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer()) as BlobPart], "p.png", { type: "image/png" }));
  assert.equal((await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form })).status, 200);
  assert.equal((await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(s), endsAt: iso(s + 2 * HOUR), place, online: true, onlineLink: "https://meet.example.com/secret-room" })).status, 200);
  assert.equal((await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 0 })).status, 201);
  return e;
};
const publish = async (u: P, id: string) => {
  const r = await as(u)("POST", `/events/${id}/publish`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const actsNow = async (id: string) => (await t.db.select().from(eventActs).where(eq(eventActs.eventId, id)).orderBy(asc(eventActs.position))).map((a) => a.hostId);
const put = async (u: P, id: string, hostIds: string[], shown?: string[]) => as(u)("PUT", `/events/${id}/acts`, { shown: shown ?? (await actsNow(id)), hostIds });
const hqPut = async (st: P, id: string, hostIds: string[]) => as(st)("PUT", `/galaxy/events/${id}/acts`, { shown: await actsNow(id), hostIds });
const leave = (u: P, h: H, id: string, rest = false) => as(u)("DELETE", `/hosts/${h.id}/shows/${id}${rest ? "?rest=1" : ""}`);
const shows = async (u: P, h: H) => {
  const r = await as(u)("GET", `/hosts/${h.id}/shows`);
  assert.equal(r.status, 200);
  return r.body as HostShows;
};
const leaves = (hostId: string) => t.db.select().from(eventActLeaves).where(eq(eventActLeaves.hostId, hostId));
const setEvent = (id: string, set: Partial<typeof events.$inferInsert>) => t.db.update(events).set(set).where(eq(events.id, id));
// What one person was told, in the order sent; waits for the background sends, then a moment more for any extra.
const told = async (u: P, kind: "showUpdate" | "actLeft", want: number) => {
  const read = () => t.notices.filter((x) => x.kind === kind && "userId" in x.to && x.to.userId === u.me.id).map((x) => x.data as Record<string, any>);
  for (let i = 0; i < 100 && read().length < want; i++) await sleep(20);
  await sleep(80);
  return read();
};
// The inbox rows those made: a dedupe key that repeats writes none.
const rows = async (u: P, kind: string) => t.db.select().from(inboxItems).where(and(eq(inboxItems.userId, u.me.id), eq(inboxItems.kind, kind)));

// An event's host and an act on its published event, each with its own Admin.
const pair = async (s = 2 * DAY) => {
  const a = await join(), b = await join("Tara Rao");
  const h = await start(a, `Jam Circle ${++hn}`), act = await start(b, `Tara Menon ${++hn}`);
  const e = await draft(a, h.id, s);
  assert.equal((await put(a, e.id, [act.id])).status, 200);
  await publish(a, e.id);
  return { a, b, h, act, e };
};
// The same as a weekly series of `count` dates, in order.
const weekly = async (count = 4) => {
  const a = await join(), b = await join("Tara Rao");
  const h = await start(a, `Jam Circle ${++hn}`), act = await start(b, `Tara Menon ${++hn}`);
  const e = await draft(a, h.id);
  assert.equal((await put(a, e.id, [act.id])).status, 200);
  assert.equal((await as(a)("PUT", `/events/${e.id}/repeat`, { every: "week", count })).status, 200);
  await publish(a, e.id);
  const [row] = await t.db.select().from(events).where(eq(events.id, e.id));
  const dates = () => t.db.select().from(events).where(eq(events.seriesId, row!.seriesId!)).orderBy(asc(events.seriesIndex));
  return { a, b, h, act, seriesId: row!.seriesId!, dates, d: await dates() };
};
// Runs `ask` while the event's row is held, then `change` in the holder's transaction, which commits: what the ask finds.
const during = async <T,>(eventId: string, ask: () => Promise<T>, change: (tx: Parameters<Parameters<typeof t.db.transaction>[0]>[0]) => Promise<unknown>) => {
  let waiting: Promise<T>;
  let answered = false;
  await t.db.transaction(async (tx) => {
    await tx.select({ id: events.id }).from(events).where(eq(events.id, eventId)).for("update");
    waiting = ask().finally(() => (answered = true));
    await sleep(150);
    assert.equal(answered, false, "waits for the event's row");
    await change(tx);
  });
  return waiting!;
};

test("shows: the act's Admins alone read them; a draft is never there; nothing private is said", async () => {
  const { a, b, h, act, e } = await pair();
  const lead = await join(), crew = await join(), ex = await join(), stranger = await join();
  const own = await draft(b, act.id); // the act's own event, for its lead and Crew
  await seat(act.id, lead, b, "lead", { eventId: own.id });
  await seat(act.id, crew, b, "crew", { eventId: own.id });
  await seat(act.id, ex, b, "admin", { ended: true });
  for (const u of [a, lead, crew, ex, stranger]) {
    assert.equal((await as(u)("GET", `/hosts/${act.id}/shows`)).status, 404);
    assert.equal((await leave(u, act, e.id)).status, 404);
  }
  assert.equal((await t.call("GET", `/hosts/${act.id}/shows`)).status, 401);
  assert.equal((await as(b)("GET", "/hosts/nope/shows")).status, 404);
  assert.deepEqual(await actsNow(e.id), [act.id]);

  const hidden = await draft(a, h.id, 3 * DAY, "Unannounced");
  assert.equal((await put(a, hidden.id, [act.id])).status, 200);
  const [row] = await t.db.select().from(events).where(eq(events.id, e.id));
  const got = await shows(b, act);
  assert.deepEqual(got, {
    upcoming: [{
      eventId: e.id, slug: e.slug, title: "Open Mic Night", startsAt: row!.startsAt!.toISOString(), endsAt: row!.endsAt!.toISOString(), timezone: row!.timezone,
      venue: "Hall", area: "Jubilee Hills", city: "Hyderabad", online: true, host: { name: h.name, slug: h.slug }, status: "published", canLeave: true, later: 0,
    }],
    past: [],
  }); // every field there is: no online link, address, sales or guests
  const said = JSON.stringify(got);
  for (const secret of ["secret-room", "14 Secret Lane", "Unannounced", hidden.id]) assert.ok(!said.includes(secret), secret);

  // A draft, an event it isn't on, no such event and a bad id all answer the same.
  const other = await draft(a, h.id, 3 * DAY, "Not theirs");
  await publish(a, other.id);
  const no = await Promise.all([hidden.id, other.id, ZERO, "nope"].map((id) => leave(b, act, id)));
  for (const r of no) assert.deepEqual([r.status, r.body], [404, no[0]!.body]);
  assert.deepEqual(await actsNow(hidden.id), [act.id]);
});

test("shows: upcoming soonest first with a cancelled one until its end, then past; link-only, private and paused hosts' too", async () => {
  const { a, b, h, act, e } = await pair(5 * DAY);
  const soon = await draft(a, h.id, DAY, "Soon"), off = await draft(a, h.id, 2 * DAY, "Off"), over = await draft(a, h.id, 3 * DAY, "Over");
  for (const d of [soon, off, over]) {
    assert.equal((await put(a, d.id, [act.id])).status, 200);
    await publish(a, d.id);
  }
  await setEvent(over.id, { startsAt: new Date(t.now() - 3 * HOUR), endsAt: new Date(t.now()) }); // ends now: past
  assert.equal((await as(a)("POST", `/events/${off.id}/cancel`, { reason: "Hall shut" })).status, 200);
  await setEvent(soon.id, { visibility: "link" });
  let got = await shows(b, act);
  assert.deepEqual(got.upcoming.map((x) => [x.eventId, x.status, x.canLeave]), [[soon.id, "published", true], [off.id, "cancelled", false], [e.id, "published", true]]);
  assert.deepEqual(got.past.map((x) => [x.eventId, x.canLeave]), [[over.id, false]]);
  const no = await leave(b, act, off.id);
  assert.deepEqual([no.status, no.body.error], [409, "cancelled"]);
  assert.equal((await leave(b, act, over.id)).body.error, "started");
  await setEvent(off.id, { startsAt: new Date(t.now() - 3 * HOUR), endsAt: new Date(t.now() - 1) });
  got = await shows(b, act);
  assert.ok(![...got.upcoming, ...got.past].some((x) => x.eventId === off.id)); // cancelled and over: gone

  await t.db.update(hosts).set({ visibility: "private" }).where(eq(hosts.id, h.id));
  assert.equal((await shows(b, act)).upcoming[0]!.slug, soon.slug); // its link still opens
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, h.id));
  got = await shows(b, act);
  assert.deepEqual(got.upcoming.map((x) => [x.eventId, x.slug, x.canLeave]), [[soon.id, null, true], [e.id, null, true]]);
  assert.equal((await leave(b, act, soon.id)).status, 204);

  // The act's own host: paused may leave, suspended reads only.
  await t.db.update(hosts).set({ status: "suspended" }).where(eq(hosts.id, act.id));
  assert.equal((await shows(b, act)).upcoming[0]!.canLeave, false);
  assert.equal((await leave(b, act, e.id)).body.error, "hostClosed");
  await t.db.update(hosts).set({ status: "paused" }).where(eq(hosts.id, act.id));
  assert.equal((await leave(b, act, e.id)).status, 204);
});

test("leaving takes the name off, records it, and tells the act's other Admins and the event's Admins and lead once", async () => {
  const { a, b, h, act, e } = await pair();
  const second = await join(), lead = await join(), crew = await join();
  await seat(act.id, second, b, "admin");
  await seat(h.id, lead, a, "lead", { eventId: e.id });
  await seat(h.id, crew, a, "crew", { eventId: e.id });
  assert.equal((await leave(b, act, e.id)).status, 204);
  assert.deepEqual((await t.call("GET", `/public/events/${e.slug}`)).body.acts, []);
  assert.deepEqual((await leaves(act.id)).map((l) => [l.eventId, l.leftBy, l.leftAt.getTime()]), [[e.id, b.me.id, t.now()]]);
  assert.deepEqual((await shows(b, act)).upcoming, []);
  // A second tap: the same answer, and nobody hears again.
  assert.equal((await leave(b, act, e.id)).status, 204);

  const [mine] = (await told(second, "showUpdate", 1)).filter((d) => d.change === "left");
  assert.deepEqual([mine!.hostId, mine!.eventId, mine!.name, mine!.later], [act.id, e.id, "Tara Rao", 0]);
  assert.equal((await told(second, "showUpdate", 1)).length, 1);
  assert.deepEqual((await told(b, "showUpdate", 1)).map((d) => d.change), ["added"]); // not of their own leaving
  for (const u of [a, lead]) assert.deepEqual((await told(u, "actLeft", 1)).map((d) => [d.actName, d.eventId, d.hostId]), [[act.name, e.id, h.id]]);
  assert.equal((await told(crew, "actLeft", 0)).length, 0);
  const [item] = await rows(a, "actLeft");
  assert.deepEqual([item!.app, item!.opens], ["launch", { to: "event", host: h.id, event: e.id }]);
  assert.deepEqual((await rows(second, "showUpdate"))[0]!.opens, { to: "shows", host: act.id });
  assert.ok((await t.db.select().from(deliveries).where(and(eq(deliveries.userId, a.me.id), eq(deliveries.kind, "actLeft"), eq(deliveries.channel, "push")))).length);
});

test("the start's lock: 1 ms before it can leave, at it and after it can't; canLeave agrees", async () => {
  const { b, act, e } = await pair();
  const at = (ms: number) => setEvent(e.id, { startsAt: new Date(t.now() + ms), endsAt: new Date(t.now() + DAY) });
  for (const ms of [0, -1]) {
    await at(ms);
    assert.equal((await shows(b, act)).upcoming[0]!.canLeave, false);
    const r = await leave(b, act, e.id);
    assert.deepEqual([r.status, r.body.error], [409, "started"], String(ms));
  }
  assert.deepEqual(await actsNow(e.id), [act.id]);
  await at(1);
  assert.equal((await shows(b, act)).upcoming[0]!.canLeave, true);
  assert.equal((await leave(b, act, e.id)).status, 204);
});

test("race: leaving against the host saving its acts", async () => {
  // The save first, and it took them off: off already.
  const x = await pair();
  const r = await during(x.e.id, () => leave(x.b, x.act, x.e.id), (tx) => tx.delete(eventActs).where(eq(eventActs.eventId, x.e.id)));
  assert.equal(r.status, 204);
  assert.equal((await leaves(x.act.id)).length, 0); // the host took them off, so the host can put them back
  assert.equal((await told(x.a, "actLeft", 0)).length, 0);
  assert.equal((await leave(x.b, x.act, x.e.id)).status, 404); // and later it's an event they're not on
  assert.equal((await put(x.a, x.e.id, [x.act.id])).status, 200);
  // The leave first: the host's page is stale.
  const y = await pair();
  assert.equal((await leave(y.b, y.act, y.e.id)).status, 204);
  assert.equal((await put(y.a, y.e.id, [y.act.id], [y.act.id])).body.error, "stale");
  // Truly at once, whichever is first.
  for (let i = 0; i < 4; i++) {
    const z = await pair();
    const [l, p] = await Promise.all([leave(z.b, z.act, z.e.id), sleep(i * 3).then(() => put(z.a, z.e.id, [], [z.act.id]))]);
    assert.equal(l.status, 204);
    assert.ok(p.status === 200 || p.body.error === "stale", JSON.stringify(p.body));
    assert.deepEqual(await actsNow(z.e.id), []);
  }
});

test("race: the event is cancelled, starts, or moves while the leave waits; the seat goes", async () => {
  const c = await pair();
  const no = await during(c.e.id, () => leave(c.b, c.act, c.e.id), (tx) => tx.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(events.id, c.e.id)));
  assert.deepEqual([no.status, no.body.error], [409, "cancelled"]);

  const s = await pair(DAY);
  const late = await during(s.e.id, () => leave(s.b, s.act, s.e.id), async () => t.tick(DAY));
  assert.deepEqual([late.status, late.body.error], [409, "started"]);
  assert.deepEqual(await actsNow(s.e.id), [s.act.id]);

  // Judged on the date that's stored once it has the lock: later is open though the old start went by, earlier is shut.
  const m = await pair(DAY);
  const open = await during(m.e.id, () => leave(m.b, m.act, m.e.id), async (tx) => {
    t.tick(DAY + HOUR);
    await tx.update(events).set({ startsAt: new Date(t.now() + DAY), endsAt: new Date(t.now() + 2 * DAY) }).where(eq(events.id, m.e.id));
  });
  assert.equal(open.status, 204);
  const f = await pair(DAY);
  const shut = await during(f.e.id, () => leave(f.b, f.act, f.e.id), (tx) => tx.update(events).set({ startsAt: new Date(t.now()) }).where(eq(events.id, f.e.id)));
  assert.equal(shut.body.error, "started");

  const g = await pair();
  const gone = await during(g.e.id, () => leave(g.b, g.act, g.e.id), (tx) => tx.update(teamRoles).set({ endedAt: new Date(t.now()), endReason: "removed" }).where(and(eq(teamRoles.hostId, g.act.id), eq(teamRoles.userId, g.b.me.id))));
  assert.equal(gone.status, 404);
  assert.deepEqual(await actsNow(g.e.id), [g.act.id]);

  // Sent back to draft while it waited: as if it was never there.
  const d = await pair();
  assert.equal((await during(d.e.id, () => leave(d.b, d.act, d.e.id), (tx) => tx.update(events).set({ status: "draft" }).where(eq(events.id, d.e.id)))).status, 404);
});

test("race: two Admins leave at once: both 204, one leave, one message each side", async () => {
  const { a, b, act, e } = await pair();
  const second = await join("Second Admin");
  await seat(act.id, second, b, "admin");
  const rs = await Promise.all([leave(b, act, e.id), leave(second, act, e.id)]);
  assert.deepEqual(rs.map((r) => r.status), [204, 204]);
  const [l] = await leaves(act.id);
  assert.equal((await told(a, "actLeft", 1)).length, 1);
  const left = [...(await told(b, "showUpdate", 1)), ...(await told(second, "showUpdate", 0))].filter((d) => d.change === "left");
  assert.equal(left.length, 1);
  assert.equal(left[0]!.name, l!.leftBy === b.me.id ? "Tara Rao" : "Second Admin");
});

test("a series: this date alone, or this and later; started, cancelled and other acts' dates are skipped; one message", async () => {
  const { a, b, act, dates, d } = await weekly(6);
  assert.deepEqual((await told(b, "showUpdate", 1)).map((x) => [x.change, x.eventId, x.later]), [["added", d[0]!.id, 5]]);
  assert.deepEqual((await shows(b, act)).upcoming.map((x) => x.later), [5, 4, 3, 2, 1, 0]);
  assert.equal((await leave(b, act, d[1]!.id)).status, 204);
  assert.deepEqual((await leaves(act.id)).map((l) => l.eventId), [d[1]!.id]);
  assert.deepEqual((await shows(b, act)).upcoming.map((x) => [x.eventId, x.later]), [[d[0]!.id, 4], [d[2]!.id, 3], [d[3]!.id, 2], [d[4]!.id, 1], [d[5]!.id, 0]]);
  // Date 3 is cancelled, and date 5 staff sent back to draft: seen by nobody on the act, but left with the rest.
  assert.equal((await as(a)("POST", `/events/${d[3]!.id}/cancel`, { reason: "Hall shut" })).status, 200);
  const st = await staff();
  assert.equal((await as(st)("POST", `/galaxy/events/${d[5]!.id}/unpublish`, { reason: "Checked with the host" })).status, 200);
  assert.deepEqual((await shows(b, act)).upcoming.map((x) => [x.eventId, x.later]), [[d[0]!.id, 2], [d[2]!.id, 1], [d[3]!.id, 0], [d[4]!.id, 0]]);
  // From a cancelled date nothing goes; from date 2, dates 2, 4 and 5.
  assert.equal((await leave(b, act, d[3]!.id, true)).body.error, "cancelled");
  // Date 0 under way: it's locked though later ones aren't.
  await setEvent(d[0]!.id, { startsAt: new Date(t.now()) });
  assert.equal((await leave(b, act, d[0]!.id, true)).body.error, "started");
  assert.equal((await leaves(act.id)).length, 1);
  const second = await join();
  await seat(act.id, second, b, "admin");
  assert.equal((await leave(b, act, d[2]!.id, true)).status, 204);
  for (const [k, e] of (await dates()).entries()) assert.deepEqual(await actsNow(e.id), [0, 3].includes(k) ? [act.id] : [], String(k));
  assert.deepEqual((await told(a, "actLeft", 2)).map((x) => [x.eventId, x.later]), [[d[1]!.id, 0], [d[2]!.id, 2]]);
  assert.deepEqual((await told(second, "showUpdate", 1)).map((x) => [x.change, x.eventId, x.later]), [["left", d[2]!.id, 1]]); // never of the draft
  // Two taps, the first for one date and this for the rest: the later ones still go.
  const y = await weekly(3);
  assert.equal((await leave(y.b, y.act, y.d[0]!.id)).status, 204);
  assert.equal((await leave(y.b, y.act, y.d[0]!.id, true)).status, 204);
  assert.equal((await leaves(y.act.id)).length, 3);
  assert.equal((await leave(y.b, y.act, y.d[0]!.id, true)).status, 204);
  assert.equal((await told(y.a, "actLeft", 2)).length, 2);
});

test("a series: each lead hears of the dates they lead", async () => {
  const { a, b, h, act, d } = await weekly(4);
  const lead = await join(), waiting = await join();
  // One who hasn't started yet leads date 1: not told.
  await t.db.insert(teamRoles).values({ hostId: h.id, role: "lead", eventId: d[1]!.id, contact: "waiting@example.com", userId: waiting.me.id, addedBy: a.me.id, addedAt: new Date(t.now()) });
  for (const k of [2, 3]) await seat(h.id, lead, a, "lead", { eventId: d[k]!.id });
  assert.equal((await leave(b, act, d[1]!.id, true)).status, 204);
  assert.deepEqual((await told(lead, "actLeft", 1)).map((x) => [x.eventId, x.later]), [[d[2]!.id, 1]]);
  assert.deepEqual((await told(a, "actLeft", 1)).map((x) => [x.eventId, x.later]), [[d[1]!.id, 2]]);
  assert.equal((await told(waiting, "actLeft", 0)).length, 0);
});

test("dates added later: who left the last date isn't on new ones and can't be put on; a middle date alone doesn't count", async () => {
  for (const [k, on] of [[11, false], [5, true]] as const) {
    const { a, b, act, seriesId, d, dates } = await weekly(14);
    assert.equal((await leave(b, act, d[k]!.id)).status, 204);
    await setEvent(d[0]!.id, { status: "cancelled", cancelledAt: new Date(t.now()) });
    assert.equal((await as(a)("POST", `/series/${seriesId}/more`)).status, 201);
    const added = (await dates())[12]!;
    assert.deepEqual(await actsNow(added.id), on ? [act.id] : []);
    const again = await put(a, added.id, [act.id]);
    assert.deepEqual([again.status, again.body.error], on ? [200, undefined] : [409, "actLeft"]);
  }
  // A copy is another event: no leaves come along.
  const { a, b, act, e } = await pair();
  assert.equal((await leave(b, act, e.id)).status, 204);
  const c = await as(a)("POST", `/events/${e.id}/copy`);
  assert.equal((await put(a, c.body.id, [act.id])).status, 200);
});

test("race: leaving this and later against Add dates: off every date, whichever is first", async () => {
  for (let i = 0; i < 4; i++) {
    const { a, b, act, seriesId, d, dates } = await weekly(14);
    await setEvent(d[0]!.id, { status: "cancelled", cancelledAt: new Date(t.now()) });
    const more = () => as(a)("POST", `/series/${seriesId}/more`);
    const [l, m] = await Promise.all(i % 2 ? [leave(b, act, d[1]!.id, true), sleep(i * 5).then(more)] : [sleep(i * 20).then(() => leave(b, act, d[1]!.id, true)), more()]);
    assert.deepEqual([l!.status, m!.status], [204, 201]);
    const all = await dates();
    assert.equal(all.length, 13);
    const ids = all.slice(1).map((e) => e.id);
    assert.equal((await t.db.select().from(eventActs).where(inArray(eventActs.eventId, ids))).length, 0);
    assert.equal((await leaves(act.id)).length, 12);
  }
});

test("an act that left: its host can't put it back on that event, HQ can, and then the host can too", async () => {
  const { a, b, act, e } = await pair();
  const st = await staff();
  assert.equal((await leave(b, act, e.id)).status, 204);
  const no = await put(a, e.id, [act.id]);
  assert.deepEqual([no.status, no.body.error, no.body.message], [409, "actLeft", `${act.name} left this event, so you can't add them again.`]);
  assert.equal((await hqPut(st, e.id, [act.id])).status, 200);
  assert.equal((await leaves(act.id)).length, 0);
  // Off by the host, back by the host.
  assert.equal((await put(a, e.id, [])).status, 200);
  t.tick(1000);
  assert.equal((await put(a, e.id, [act.id])).status, 200);
  // It can leave again, and it's told each time it's put on or taken off: at publish, by Orbit, off, on.
  const got = await told(b, "showUpdate", 4);
  assert.deepEqual(got.map((x) => [x.change, !!x.hostName]), [["added", true], ["added", false], ["removed", true], ["added", true]]);
  assert.equal((await rows(b, "showUpdate")).length, 4);
  assert.deepEqual((await rows(b, "showUpdate")).map((r) => r.fromName).filter((x) => x === "Orbit").length, 1);
  t.tick(1000);
  assert.equal((await leave(b, act, e.id)).status, 204);
  assert.equal((await told(a, "actLeft", 2)).length, 2);
  // HQ takes one off after the start, and off a cancelled event: told.
  assert.equal((await hqPut(st, e.id, [act.id])).status, 200);
  await setEvent(e.id, { startsAt: new Date(t.now() - HOUR) });
  assert.equal((await hqPut(st, e.id, [])).status, 200);
  const last = (await told(b, "showUpdate", 6)).at(-1)!;
  assert.deepEqual([last.change, last.hostName], ["removed", undefined]);
});

test("once each: a draft tells nobody, publishing does, a republish doesn't again; only an act put on since", async () => {
  const a = await join(), b = await join(), c = await join(), st = await staff();
  const h = await start(a), x = await start(b), y = await start(c);
  const e = await draft(a, h.id);
  assert.equal((await put(a, e.id, [x.id, y.id])).status, 200);
  assert.equal((await put(a, e.id, [x.id])).status, 200);
  assert.equal((await told(b, "showUpdate", 0)).length, 0);
  t.tick(1000);
  await publish(a, e.id);
  assert.deepEqual((await told(b, "showUpdate", 1)).map((d) => [d.change, d.hostName]), [["added", h.name]]);
  assert.equal((await told(c, "showUpdate", 0)).length, 0);
  t.tick(1000);
  assert.equal((await as(st)("POST", `/galaxy/events/${e.id}/unpublish`, { reason: "Checked with the host" })).status, 200);
  assert.deepEqual((await shows(b, x)).upcoming, []);
  assert.equal((await put(a, e.id, [x.id, y.id])).status, 200);
  await publish(a, e.id);
  assert.equal((await told(c, "showUpdate", 1)).length, 1);
  assert.equal((await told(b, "showUpdate", 1)).length, 1);
  assert.equal((await rows(b, "showUpdate")).length, 1);
  // One of a series staff took back, out again: its acts heard with the series.
  const s = await weekly(3);
  t.tick(1000);
  assert.equal((await as(st)("POST", `/galaxy/events/${s.d[1]!.id}/unpublish`, { reason: "Checked with the host" })).status, 200);
  await publish(s.a, s.d[1]!.id);
  assert.equal((await told(s.b, "showUpdate", 1)).length, 1);
});

test("moved and cancelled: told once, once for a series; words, tickets and nobody's act don't tell; staff's cancel is Orbit's", async () => {
  const { a, b, e } = await pair();
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { about: "New words" })).status, 200);
  assert.equal((await told(b, "showUpdate", 1)).length, 1); // put on
  t.tick(1000);
  const to = iso(4 * DAY);
  assert.equal((await as(a)("PATCH", `/events/${e.id}`, { startsAt: to, endsAt: iso(4 * DAY + HOUR) })).status, 200);
  assert.deepEqual((await told(b, "showUpdate", 2)).slice(1).map((d) => [d.change, d.start, d.later]), [["moved", to, 0]]);
  assert.equal((await as(await staff())("POST", `/galaxy/events/${e.id}/cancel`, { reason: "Unsafe" })).status, 200);
  assert.deepEqual((await told(b, "showUpdate", 3)).slice(2).map((d) => [d.change, d.hostName]), [["cancelled", undefined]]);

  const s = await weekly(5);
  assert.equal((await leave(s.b, s.act, s.d[2]!.id)).status, 204);
  t.tick(1000);
  const later = new Date(s.d[1]!.startsAt!.getTime() + HOUR).toISOString();
  assert.equal((await as(s.a)("PATCH", `/events/${s.d[1]!.id}/rest`, { startsAt: later })).status, 200);
  assert.deepEqual((await told(s.b, "showUpdate", 2)).slice(1).map((d) => [d.change, d.eventId, d.start, d.later]), [["moved", s.d[1]!.id, later, 2]]); // 1, 3, 4
  // Cancelled from a date it left: about the first it's on.
  assert.equal((await as(s.a)("POST", `/events/${s.d[2]!.id}/cancel-rest`, { reason: "Hall shut" })).status, 200);
  assert.deepEqual((await told(s.b, "showUpdate", 3)).slice(2).map((d) => [d.change, d.eventId, d.later, d.hostName]), [["cancelled", s.d[3]!.id, 1, s.h.name]]);
  assert.equal((await as(s.a)("POST", `/events/${s.d[0]!.id}/cancel`, { reason: "Hall shut" })).status, 200);
  assert.deepEqual((await told(s.b, "showUpdate", 4)).slice(3).map((d) => [d.change, d.eventId]), [["cancelled", s.d[0]!.id]]);
  assert.equal((await rows(s.b, "showUpdate")).length, 4);
});

test("a notice that can't be written changes nothing: the leave stands", async () => {
  const { a, b, act, e } = await pair();
  await t.db.execute(`create or replace function test_no_left() returns trigger language plpgsql as $$ begin
    if new.kind = 'actLeft' then raise exception 'no'; end if; return new; end $$;
    create trigger test_no_left before insert on inbox_items for each row execute function test_no_left();`);
  assert.equal((await leave(b, act, e.id)).status, 204);
  await told(a, "actLeft", 1);
  await t.db.execute("drop trigger test_no_left on inbox_items");
  assert.equal((await rows(a, "actLeft")).length, 0);
  assert.deepEqual(await actsNow(e.id), []);
});

test("startedIn: once it has started and someone is in, its start can't move later, on its own or with the rest; with nobody in it can", async () => {
  const { a, b, act, d } = await weekly(3);
  const guest = await join();
  const [tier] = await t.db.select().from(ticketTypes).where(eq(ticketTypes.eventId, d[0]!.id));
  const [bk] = await t.db.insert(bookings).values({ userId: guest.me.id, eventId: d[0]!.id, ticketTypeId: tier!.id, quantity: 2, admitted: 1, qr: "qr-in", code: "IN000001" }).returning();
  const startsAt = new Date(t.now() + 1);
  await setEvent(d[0]!.id, { startsAt, endsAt: new Date(t.now() + 5 * HOUR) });
  const move = (to: number, rest = false) => as(a)("PATCH", `/events/${d[0]!.id}${rest ? "/rest" : ""}`, { startsAt: new Date(to).toISOString() });
  // Someone in early and not started yet: it can move.
  assert.equal((await move(t.now() + 2)).status, 200);
  t.tick(2); // now it has, to the ms
  const no = await move(t.now() + HOUR);
  assert.deepEqual([no.status, no.body.error, no.body.message], [409, "startedIn", "People are already in, so the start can't move."]);
  const rest = await move(t.now() + HOUR, true);
  assert.deepEqual([rest.status, rest.body.error, rest.body.eventId], [409, "startedIn", d[0]!.id]);
  assert.ok(rest.body.message.endsWith("People are already in, so the start can't move."));
  // The same start, an earlier one, and anything else still save.
  assert.equal((await move(t.now())).status, 200);
  assert.equal((await as(a)("PATCH", `/events/${d[0]!.id}`, { about: "On now" })).status, 200);
  assert.equal((await move(t.now() - HOUR)).status, 200);
  // Let in and then out, or their ticket cancelled: nobody is in, so it's put off, and the act can leave again.
  assert.equal((await leave(b, act, d[0]!.id)).body.error, "started");
  await t.db.update(bookings).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(bookings.id, bk!.id));
  assert.equal((await move(t.now() + HOUR)).status, 200);
  assert.equal((await leave(b, act, d[0]!.id)).status, 204);
});

test("a deleted account's leave stays, without who; a deleted event's goes", async () => {
  const { b, act, e } = await pair();
  const second = await join();
  await seat(act.id, second, b, "admin");
  assert.equal((await leave(second, act, e.id)).status, 204);
  assert.equal((await leaves(act.id))[0]!.leftBy, second.me.id);
  await t.db.update(users).set({ deletionRequestedAt: new Date(t.now() - 30 * DAY), deletionDueAt: new Date(t.now() - 1) }).where(eq(users.id, second.me.id));
  assert.equal(await runDeletions(t.db, t.notify, t.now()), 1);
  assert.deepEqual((await leaves(act.id)).map((l) => [l.eventId, l.leftBy]), [[e.id, null]]);
  await t.db.delete(events).where(eq(events.id, e.id));
  assert.equal((await leaves(act.id)).length, 0);
});
