import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { asc, eq, inArray, sql } from "drizzle-orm";
import sharp from "sharp";
import { EventRow, TeamEvent } from "@orbit/contract";
import { testApp } from "../testkit.ts";
import { bookings, eventActs, events, eventSeries, follows, hosts, staffGrants, teamRoles, ticketTypes, venueAsks, venues } from "../db/schema.ts";

// EVENT16: a draft repeats weekly or monthly; publish makes its first 12 dates, each its own event; "Add dates" tops
// them up; "edit the rest" moves this date and every later one; Discover shows a series' next date only.

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => (t = await testApp()));
after(() => t.close());

const HOUR = 3600_000, DAY = 24 * HOUR, WEEK = 7 * DAY;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async () => {
  const p = `8${String(7_600_000 + ++n * 13).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  const s = await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device });
  return s.body as { access: string; me: { id: string } };
};
type P = Awaited<ReturnType<typeof join>>;
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const place = { venue: "Hall", address: "Road 1", area: "Jubilee Hills", city: "Hyderabad", lat: 17.4, lng: 78.4 };
const IST = 5.5 * HOUR;
const dayEnd = (ms: number) => Math.floor((ms + IST) / DAY) * DAY + DAY - 1 - IST; // the end of ms's India day
const iso = (ms: number) => new Date(t.now() + ms).toISOString();
let hn = 0;
const start = async (u: P, name = `Series Club ${++hn}`) => (await as(u)("POST", "/hosts", { name, kind: "comedy-group", city: "Hyderabad" })).body as { id: string; slug: string };

// A ready draft on its own host, starting `startIn` from now, two hours long, with a ticket type on sale until an hour
// before it starts, and an agenda item at its start.
const ready = async (u: P, o: { title?: string; startIn?: number } = {}) => {
  const h = await start(u);
  const e = (await as(u)("POST", `/hosts/${h.id}/events`, { title: o.title ?? "Open Mic Night" })).body as { id: string; slug: string };
  const form = new FormData();
  const png = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#1D372A" } }).png().toBuffer();
  form.set("image", new File([png as BlobPart], "p.png", { type: "image/png" }));
  const up = await t.app.request(`/events/${e.id}/poster`, { method: "PUT", headers: { authorization: `Bearer ${u.access}`, "x-forwarded-for": "203.0.113.7" }, body: form });
  assert.equal(up.status, 200);
  const s = o.startIn ?? 2 * DAY;
  const set = await as(u)("PATCH", `/events/${e.id}`, { category: "comedy", startsAt: iso(s), endsAt: iso(s + 2 * HOUR), place, agenda: [{ at: iso(s), item: "Doors" }] });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  const tier = await as(u)("POST", `/events/${e.id}/tickets`, { name: "General", pricePaise: 0, quantity: 50, salesStartAt: iso(0), salesEndAt: iso(s - HOUR) });
  assert.equal(tier.status, 201, JSON.stringify(tier.body));
  return { ...e, hostId: h.id, hostSlug: h.slug, start: t.now() + s };
};
const repeat = (u: P, id: string, body: object) => as(u)("PUT", `/events/${id}/repeat`, body);
const publish = (u: P, id: string) => as(u)("POST", `/events/${id}/publish`);
const datesOf = (seriesId: string) => t.db.select().from(events).where(eq(events.seriesId, seriesId)).orderBy(asc(events.seriesIndex));
const eventOf = async (id: string) => (await t.db.select().from(events).where(eq(events.id, id)))[0]!;
const ofHost = (hostId: string) => t.db.select().from(events).where(eq(events.hostId, hostId));
const tiersOf = (id: string) => t.db.select().from(ticketTypes).where(eq(ticketTypes.eventId, id));
const waitFor = async <T,>(read: () => T[], want: number) => {
  for (let i = 0; i < 100 && read().length < want; i++) await sleep(20);
  return read();
};
// A published weekly series of `count` dates; answers its draft (date 0) and series id.
const series = async (u: P, count = 52, o: { title?: string; startIn?: number } = {}) => {
  const d = await ready(u, o);
  assert.equal((await repeat(u, d.id, { every: "week", count })).status, 200);
  const p = await publish(u, d.id);
  assert.equal(p.status, 200, JSON.stringify(p.body));
  return { ...d, seriesId: (await eventOf(d.id)).seriesId! };
};
let code = 0;
const book = (userId: string, eventId: string, ticketTypeId: string) =>
  t.db.insert(bookings).values({ userId, eventId, ticketTypeId, quantity: 1, qr: `qr-s${++code}`, code: `S${String(code).padStart(7, "0")}` });

test("repeat: a draft with a day and hours takes one, a second date needed; refused on a published event, with no date, or with a venue ask", async () => {
  const a = await join(), out = await join();
  const d = await ready(a);
  for (const bad of [{ every: "week" }, { every: "week", count: 1 }, { every: "week", count: 53 }, { every: "day", count: 3 }, { every: "week", count: 3, until: iso(30 * DAY) }])
    assert.equal((await repeat(a, d.id, bad)).status, 400, JSON.stringify(bad));
  assert.equal((await repeat(out, d.id, { every: "week", count: 3 })).status, 404);
  // An end before the second date gives one date.
  const one = await repeat(a, d.id, { every: "week", until: new Date(d.start + WEEK - DAY).toISOString() });
  assert.deepEqual([one.status, one.body.error], [409, "oneDate"]);

  const r = await repeat(a, d.id, { every: "week", until: new Date(d.start + WEEK).toISOString() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const e = TeamEvent.parse(r.body);
  assert.deepEqual({ ...e.series, id: undefined }, { id: undefined, every: "week", until: new Date(dayEnd(d.start + WEEK)).toISOString(), count: null, index: 0 });
  // Changed in place: the same series.
  const again = TeamEvent.parse((await repeat(a, d.id, { every: "month", count: 4 })).body);
  assert.deepEqual([again.series!.id, again.series!.every, again.series!.until, again.series!.count], [e.series!.id, "month", null, 4]);
  assert.equal((await t.db.select().from(eventSeries).where(eq(eventSeries.hostId, d.hostId))).length, 1);
  assert.equal(TeamEvent.parse((await as(a)("GET", `/events/${d.id}`)).body).series!.every, "month");
  const rows = EventRow.array().parse((await as(a)("GET", `/hosts/${d.hostId}/events`)).body.drafts);
  assert.equal(rows[0]!.series!.count, 4);

  // A draft that repeats can't ask a venue, and one that asked can't repeat.
  const venue = await start(a, "The Courtyard");
  await t.db.insert(venues).values({ hostId: venue.id, address: "Road 2", area: "Banjara Hills", lat: 17.41, lng: 78.44, deskPhone: "+919000000000", week: [null, null, null, null, null, null, null] });
  const ask = await as(a)("PUT", `/events/${d.id}/venue-ask`, { venueHostId: venue.id, unitIds: [`${venue.id}:1`] });
  assert.deepEqual([ask.status, ask.body.error], [409, "venueRepeat"]);
  const removed = await as(a)("DELETE", `/events/${d.id}/repeat`);
  assert.equal(removed.status, 200);
  assert.equal(removed.body.series, null);
  assert.equal((await t.db.select().from(eventSeries).where(eq(eventSeries.hostId, d.hostId))).length, 0);
  assert.deepEqual([(await eventOf(d.id)).seriesId, (await eventOf(d.id)).seriesIndex], [null, null]);
  const ev = await eventOf(d.id);
  await t.db.insert(venueAsks).values({ eventId: d.id, venueHostId: venue.id, units: [{ id: `${venue.id}:1`, name: "Hall" }], startsAt: ev.startsAt!, endsAt: ev.endsAt!, askedBy: a.me.id, askedAt: new Date(t.now()) });
  const asked = await repeat(a, d.id, { every: "week", count: 3 });
  assert.deepEqual([asked.status, asked.body.error], [409, "venueRepeat"]);

  // No day and hours yet.
  const h = await start(a);
  const bare = (await as(a)("POST", `/hosts/${h.id}/events`, { title: "Bare" })).body as { id: string };
  assert.deepEqual([(await repeat(a, bare.id, { every: "week", count: 3 })).body.error], ["needsDate"]);
  // Published: no repeat added or removed.
  const p = await ready(a);
  assert.equal((await publish(a, p.id)).status, 200);
  assert.deepEqual((await repeat(a, p.id, { every: "week", count: 3 })).body.error, "notDraft");
  assert.deepEqual((await as(a)("DELETE", `/events/${p.id}/repeat`)).body.error, "notDraft");
});

test("publish makes 12 of 52, each its own event with the dates, sale windows and agenda moved, and the tickets, acts, seats and pictures; followers hear once", async () => {
  const a = await join(), fan = await join(), lead = await join();
  const d = await ready(a);
  const act = await start(a, "Live Act");
  await t.db.insert(eventActs).values({ eventId: d.id, hostId: act.id, position: 0 });
  await t.db.insert(teamRoles).values({ hostId: d.hostId, role: "lead", eventId: d.id, contact: "lead@example.com", userId: lead.me.id, addedBy: a.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()) });
  await t.db.insert(follows).values({ userId: fan.me.id, hostId: d.hostId });
  assert.equal((await repeat(a, d.id, { every: "week", count: 52 })).status, 200);
  const files = t.media.files.keys().length;
  const r = await publish(a, d.id);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(TeamEvent.parse(r.body).series!.index, 0);
  const src = await eventOf(d.id);
  const all = await datesOf(src.seriesId!);
  assert.equal(all.length, 12);
  assert.deepEqual(all.map((e) => e.seriesIndex), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(new Set(all.map((e) => e.slug)).size, 12);
  assert.equal(t.media.files.keys().length, files + 11); // a poster each, no 4:3
  const [srcTier] = await tiersOf(d.id);
  for (const e of all) {
    const k = e.seriesIndex!;
    assert.equal(e.status, "published");
    assert.equal(e.startsAt!.getTime(), src.startsAt!.getTime() + k * WEEK);
    assert.equal(e.endsAt!.getTime(), src.endsAt!.getTime() + k * WEEK);
    assert.deepEqual([e.title, e.category, e.venue, e.about], [src.title, src.category, src.venue, src.about]);
    assert.equal(e.agenda[0]!.at, new Date(Date.parse(src.agenda[0]!.at) + k * WEEK).toISOString());
    if (k === 0) continue;
    assert.notEqual(e.poster, src.poster);
    assert.deepEqual((await t.media.files.get(e.poster!.slice(t.media.url.length + 1)))!.bytes, (await t.media.files.get(src.poster!.slice(t.media.url.length + 1)))!.bytes);
    const [tier] = await tiersOf(e.id);
    assert.deepEqual([tier!.name, tier!.quantity], ["General", 50]);
    assert.equal(tier!.salesStartAt!.getTime(), srcTier!.salesStartAt!.getTime() + k * WEEK);
    assert.equal(tier!.salesEndAt!.getTime(), srcTier!.salesEndAt!.getTime() + k * WEEK);
    assert.deepEqual((await t.db.select().from(eventActs).where(eq(eventActs.eventId, e.id))).map((x) => x.hostId), [act.id]);
    const seats = await t.db.select().from(teamRoles).where(eq(teamRoles.eventId, e.id));
    assert.deepEqual(seats.map((s) => [s.role, s.userId, !!s.startedAt]), [["lead", lead.me.id, true]]);
  }
  // The lead's seat works on a later date.
  assert.equal((await as(lead)("GET", `/events/${all[5]!.id}`)).status, 200);
  // The host's list: every date carries its series.
  const up = EventRow.array().parse((await as(a)("GET", `/hosts/${d.hostId}/events`)).body.upcoming);
  assert.deepEqual(up.map((e) => e.series!.index), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  const told = await waitFor(() => t.notices.filter((x) => x.kind === "followedHostEvent" && "userId" in x.to && x.to.userId === fan.me.id), 1);
  await sleep(100);
  assert.equal(told.length, 1);
  assert.equal((told[0]!.data as { eventId: string }).eventId, d.id);
});

test("publish: monthly and until; fewer dates than 12 when the rule ends first", async () => {
  const a = await join();
  const d = await ready(a);
  const ev = await eventOf(d.id);
  assert.equal((await repeat(a, d.id, { every: "week", until: new Date(ev.startsAt!.getTime() + 3 * WEEK).toISOString() })).status, 200);
  assert.equal((await publish(a, d.id)).status, 200);
  assert.equal((await datesOf(ev.seriesId ?? (await eventOf(d.id)).seriesId!)).length, 4);
  const m = await ready(a);
  assert.equal((await repeat(a, m.id, { every: "month", count: 3 })).status, 200);
  assert.equal((await publish(a, m.id)).status, 200);
  const dates = await datesOf((await eventOf(m.id)).seriesId!);
  assert.equal(dates.length, 3);
  for (const e of dates) assert.equal(new Date(e.startsAt!.getTime() + 5.5 * HOUR).getUTCHours(), new Date(dates[0]!.startsAt!.getTime() + 5.5 * HOUR).getUTCHours());
});

// Fails each insert of a later date's link while `when` says so: a slug clash, as a taken link answers.
const clashes = async (title: string, times: number | "always", errcode = "unique_violation") => {
  await t.db.execute(sql.raw(`create sequence if not exists test_clash; select setval('test_clash', 1, false);
    create or replace function test_clash() returns trigger language plpgsql as $$ begin
      if new.slug like '${title}-%' and exists (select 1 from events where id = new.event_id and series_index > 0)
        and (${times === "always" ? "true" : `nextval('test_clash') <= ${times}`}) then raise exception 'clash' using errcode = '${errcode}'; end if;
      return new; end $$;
    drop trigger if exists test_clash on event_slugs;
    create trigger test_clash before insert on event_slugs for each row execute function test_clash();`));
  return () => t.db.execute(sql`drop trigger test_clash on event_slugs`);
};

test("publish is all or nothing: a clash every time or any other throw leaves no dates, tickets or files; two clashes then it goes", async () => {
  const a = await join();
  for (const [title, times, errcode] of [["clash-always", "always", "unique_violation"], ["clash-throw", "always", "P0001"]] as const) {
    const d = await ready(a, { title });
    assert.equal((await repeat(a, d.id, { every: "week", count: 12 })).status, 200);
    const files = t.media.files.keys().length;
    const tiers = (await t.db.select().from(ticketTypes)).length;
    const undo = await clashes(title, times, errcode);
    const r = await publish(a, d.id);
    await undo();
    assert.equal(r.status, 500, title);
    assert.equal((await ofHost(d.hostId)).length, 1, title);
    assert.equal((await eventOf(d.id)).status, "draft", title);
    assert.equal((await t.db.select().from(ticketTypes)).length, tiers, title);
    assert.equal(t.media.files.keys().length, files, title);
  }
  const d = await ready(a, { title: "clash-twice" });
  assert.equal((await repeat(a, d.id, { every: "week", count: 12 })).status, 200);
  const files = t.media.files.keys().length;
  const undo = await clashes("clash-twice", 2);
  const r = await publish(a, d.id);
  await undo();
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await ofHost(d.hostId)).length, 12);
  assert.equal(t.media.files.keys().length, files + 11); // the tries' copies went
});

test("add dates tops up to 12 upcoming within the rule's end, from the last date, and tells each act host's Admins", async () => {
  const a = await join(), other = await join(), actAdmin = await join();
  const s = await series(a, 14);
  const more = (u: P) => as(u)("POST", `/series/${s.seriesId}/more`);
  assert.equal((await more(other)).status, 404);
  assert.equal((await as(a)("POST", "/series/not-a-uuid/more")).status, 404);
  assert.deepEqual((await more(a)).body.error, "noMore"); // 12 upcoming already
  // Two dates end, an act joins the last date, and its 4:3 goes: the new ones copy it.
  const act = await start(actAdmin, "Live Act");
  const dates = await datesOf(s.seriesId);
  await t.db.insert(eventActs).values({ eventId: dates[11]!.id, hostId: act.id, position: 0 });
  await t.db.update(events).set({ about: "Last one's words" }).where(eq(events.id, dates[11]!.id));
  t.tick(WEEK + 3 * DAY);
  const r = await more(a);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const rows = EventRow.array().parse(r.body);
  assert.deepEqual(rows.map((e) => e.series!.index), [12, 13]);
  const now = await datesOf(s.seriesId);
  assert.equal(now.length, 14);
  for (const e of now.slice(12)) {
    assert.equal(e.startsAt!.getTime(), dates[0]!.startsAt!.getTime() + e.seriesIndex! * WEEK);
    assert.equal(e.about, "Last one's words");
    assert.equal((await tiersOf(e.id)).length, 1);
  }
  const told = t.notices.filter((x) => x.kind === "seriesDatesAdded" && "userId" in x.to && x.to.userId === actAdmin.me.id);
  assert.equal(told.length, 1);
  assert.deepEqual(told[0]!.data, { eventId: now[12]!.id, title: "Open Mic Night", hostName: (await t.db.select().from(hosts).where(eq(hosts.id, s.hostId)))[0]!.name });
  // 14 was the count: none left, though only 12 are upcoming.
  t.tick(WEEK);
  assert.deepEqual((await more(a)).body.error, "noMore");
});

test("add dates carries an edit of the rest on", async () => {
  const a = await join();
  const d = await ready(a, { startIn: 2 * DAY });
  assert.equal((await repeat(a, d.id, { every: "week", count: 20 })).status, 200);
  assert.equal((await publish(a, d.id)).status, 200);
  const sid = (await eventOf(d.id)).seriesId!;
  const dates = await datesOf(sid);
  // Date 3 onward an hour later and an hour longer; then the last date alone a day later: that one doesn't carry.
  const r = await as(a)("PATCH", `/events/${dates[3]!.id}/rest`, { startsAt: new Date(dates[3]!.startsAt!.getTime() + HOUR).toISOString(), endsAt: new Date(dates[3]!.endsAt!.getTime() + 2 * HOUR).toISOString() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const last = (await datesOf(sid))[11]!;
  const alone = await as(a)("PATCH", `/events/${last.id}`, { startsAt: new Date(last.startsAt!.getTime() + DAY).toISOString(), endsAt: new Date(last.endsAt!.getTime() + DAY + 5 * HOUR).toISOString() });
  assert.equal(alone.status, 200, JSON.stringify(alone.body));
  t.tick(WEEK + 3 * DAY);
  assert.equal((await as(a)("POST", `/series/${sid}/more`)).status, 201);
  const now = await datesOf(sid);
  assert.equal(now.length, 14);
  for (const e of now.slice(12)) {
    assert.equal(e.startsAt!.getTime(), dates[0]!.startsAt!.getTime() + e.seriesIndex! * WEEK + HOUR);
    assert.equal(e.endsAt!.getTime() - e.startsAt!.getTime(), 3 * HOUR);
  }
});

test("edit the rest moves this date and every later one by as much, tells their holders, and leaves earlier and ended dates", async () => {
  const a = await join(), b = await join();
  const s = await series(a, 12);
  const dates = await datesOf(s.seriesId);
  const [tier] = await tiersOf(dates[6]!.id);
  await book(b.me.id, dates[6]!.id, tier!.id);
  const before = await datesOf(s.seriesId);
  const body = { startsAt: new Date(dates[4]!.startsAt!.getTime() + 3 * HOUR).toISOString(), endsAt: new Date(dates[4]!.endsAt!.getTime() + 4 * HOUR).toISOString(), about: "Later now" };
  assert.equal((await as(a)("PATCH", `/events/${dates[4]!.id}/rest`, { ...body, slug: "my-own-link" })).status, 400);
  t.tick(1000);
  const r = await as(a)("PATCH", `/events/${dates[4]!.id}/rest`, body);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const got = TeamEvent.array().parse(r.body);
  assert.deepEqual(got.map((e) => e.series!.index), [4, 5, 6, 7, 8, 9, 10, 11]);
  const after = await datesOf(s.seriesId);
  for (const e of after) {
    const was = before[e.seriesIndex!]!;
    const k = e.seriesIndex! >= 4;
    assert.equal(e.startsAt!.getTime(), was.startsAt!.getTime() + (k ? 3 * HOUR : 0));
    assert.equal(e.endsAt!.getTime(), was.endsAt!.getTime() + (k ? 4 * HOUR : 0));
    assert.equal(e.about, k ? "Later now" : was.about);
    assert.equal(e.agenda[0]!.at, new Date(Date.parse(was.agenda[0]!.at)).toISOString()); // not sent, not moved
    if (k) assert.ok(e.movedAt); // a move over 2 hours
  }
  const told = await waitFor(() => t.notices.filter((x) => x.kind === "eventChanged" && "userId" in x.to && x.to.userId === b.me.id), 1);
  assert.equal(told.length, 1);
  assert.equal((told[0]!.data as { eventId: string }).eventId, dates[6]!.id);

  // Date 0 has ended: edit the rest from it refuses, from date 1 it skips it.
  t.tick(2 * DAY + 3 * HOUR);
  assert.deepEqual((await as(a)("PATCH", `/events/${dates[0]!.id}/rest`, { about: "x" })).body.error, "ended");
  const from1 = await as(a)("PATCH", `/events/${dates[1]!.id}/rest`, { about: "From one" });
  assert.equal(from1.status, 200);
  assert.equal(from1.body.length, 11);
  assert.equal((await eventOf(dates[0]!.id)).about, before[0]!.about);
  // A cancelled date is left out.
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(events.id, dates[8]!.id));
  const skip = await as(a)("PATCH", `/events/${dates[7]!.id}/rest`, { about: "Skip eight" });
  assert.deepEqual(TeamEvent.array().parse(skip.body).map((e) => e.series!.index), [7, 9, 10, 11]);
  assert.equal((await eventOf(dates[8]!.id)).about, "From one");
});

test("edit the rest is all or nothing: one date refusing refuses it, naming the day", async () => {
  const a = await join(), out = await join();
  const s = await series(a, 12);
  const dates = await datesOf(s.seriesId);
  assert.equal((await as(out)("PATCH", `/events/${dates[2]!.id}/rest`, { about: "x" })).status, 404);
  // Date 7 is half an hour long: an hour later start with the same ends puts its end before its start.
  await t.db.update(events).set({ endsAt: new Date(dates[7]!.startsAt!.getTime() + HOUR / 2) }).where(eq(events.id, dates[7]!.id));
  const before = await datesOf(s.seriesId);
  const r = await as(a)("PATCH", `/events/${dates[2]!.id}/rest`, { startsAt: new Date(dates[2]!.startsAt!.getTime() + HOUR).toISOString(), about: "Nope" });
  assert.equal(r.status, 400);
  assert.equal(r.body.error, "endsBeforeStart");
  assert.equal(r.body.eventId, dates[7]!.id);
  const day = dates[7]!.startsAt!.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  assert.ok(r.body.message.startsWith(`${day}: `), r.body.message);
  assert.deepEqual(await datesOf(s.seriesId), before);
  await sleep(100);
  assert.equal(t.notices.filter((x) => x.kind === "eventChanged" && dates.some((d) => d.id === (x.data as { eventId?: string })?.eventId)).length, 0);
});

test("Discover, search and the host page show a series' next date only; each date's own link opens it", async () => {
  const a = await join();
  // Other tests' events are listed too: the lists are read for this series' title only.
  const s = await series(a, 12, { title: "Weekly Laughs" });
  const dates = await datesOf(s.seriesId);
  const mine = (cards: { title: string }[]) => cards.filter((e) => e.title === "Weekly Laughs");
  const disc = await t.call("GET", "/public/discover?city=Hyderabad");
  const near = mine([...disc.body.near, ...disc.body.elsewhere]);
  assert.deepEqual(near.map((e: any) => [e.id, e.series]), [[dates[0]!.id, { every: "week", id: s.seriesId }]]);
  assert.deepEqual(mine((await t.call("GET", "/public/search?q=weekly")).body.events).map((e: any) => e.id), [dates[0]!.id]);
  const host = await t.call("GET", `/public/hosts/${s.hostSlug}/events`);
  assert.deepEqual(host.body.upcoming.map((e: any) => e.id), [dates[0]!.id]);
  const one = await t.call("GET", `/public/events/${dates[5]!.slug}`);
  assert.equal(one.status, 200);
  assert.equal(one.body.id, dates[5]!.id);
  // Date 0 cancelled, then date 1 ended: the next one shows.
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(events.id, dates[0]!.id));
  assert.deepEqual(mine((await t.call("GET", "/public/search?q=weekly")).body.events).map((e: any) => e.id), [dates[1]!.id]);
  t.tick(WEEK + 3 * DAY);
  assert.deepEqual(mine((await t.call("GET", "/public/search?q=weekly")).body.events).map((e: any) => e.id), [dates[2]!.id]);
  // A lone event has no series.
  const lone = await ready(a, { title: "Weekly Lone" });
  assert.equal((await publish(a, lone.id)).status, 200);
  const found = (await t.call("GET", "/public/search?q=lone")).body.events.filter((e: any) => e.id === lone.id);
  assert.equal(found[0].series, null);
});

test("add dates follows the series, not a last date moved alone or made long, and a monthly one from the 31st across February", async () => {
  const a = await join();
  const s = await series(a, 14);
  const dates = await datesOf(s.seriesId);
  const last = dates[11]!;
  // The last date alone: two days later and a long finale.
  const alone = await as(a)("PATCH", `/events/${last.id}`, { startsAt: new Date(last.startsAt!.getTime() + 2 * DAY).toISOString(), endsAt: new Date(last.startsAt!.getTime() + 2 * DAY + 6 * HOUR).toISOString() });
  assert.equal(alone.status, 200, JSON.stringify(alone.body));
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(inArray(events.id, [dates[1]!.id, dates[2]!.id]));
  assert.equal((await as(a)("POST", `/series/${s.seriesId}/more`)).status, 201);
  for (const e of (await datesOf(s.seriesId)).slice(12)) {
    assert.equal(e.startsAt!.getTime(), dates[0]!.startsAt!.getTime() + e.seriesIndex! * WEEK);
    assert.equal(e.endsAt!.getTime() - e.startsAt!.getTime(), 2 * HOUR);
  }

  // Monthly from 31 January, 7 pm India: date 13 is the next February's last day. Date 0 moved alone to the 29th
  // changes nothing.
  const y = new Date(t.now() + 3 * DAY).getUTCFullYear() + 1;
  const jan31 = Date.UTC(y, 0, 31, 19) - IST;
  const m = await ready(a, { startIn: jan31 - t.now() });
  assert.equal((await repeat(a, m.id, { every: "month", count: 14 })).status, 200);
  assert.equal((await publish(a, m.id)).status, 200);
  const sid = (await eventOf(m.id)).seriesId!;
  const ms = await datesOf(sid);
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(inArray(events.id, [ms[3]!.id, ms[4]!.id]));
  const moved = await as(a)("PATCH", `/events/${ms[11]!.id}`, { startsAt: new Date(ms[11]!.startsAt!.getTime() - 2 * DAY).toISOString(), endsAt: new Date(ms[11]!.endsAt!.getTime() - 2 * DAY).toISOString() });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  assert.equal((await as(a)("POST", `/series/${sid}/more`)).status, 201);
  const got = (await datesOf(sid)).slice(12).map((e) => new Date(e.startsAt!.getTime() + IST).toISOString().slice(0, 16));
  const feb = new Date(Date.UTC(y + 1, 2, 0)).getUTCDate();
  assert.deepEqual(got, [`${y + 1}-01-31T19:00`, `${y + 1}-02-${feb}T19:00`]);
});

test("a lead's edit of the rest that moves a date on sale is refused adminOnly, naming the day", async () => {
  const a = await join(), lead = await join();
  const d = await ready(a);
  await t.db.insert(teamRoles).values({ hostId: d.hostId, role: "lead", eventId: d.id, contact: "lead2@example.com", userId: lead.me.id, addedBy: a.me.id, addedAt: new Date(t.now()), acceptedAt: new Date(t.now()), startedAt: new Date(t.now()) });
  assert.equal((await repeat(a, d.id, { every: "week", count: 4 })).status, 200);
  assert.equal((await publish(a, d.id)).status, 200);
  const dates = await datesOf((await eventOf(d.id)).seriesId!);
  const r = await as(lead)("PATCH", `/events/${dates[2]!.id}/rest`, { startsAt: new Date(dates[2]!.startsAt!.getTime() + HOUR).toISOString() });
  assert.deepEqual([r.status, r.body.error, r.body.eventId], [403, "adminOnly", dates[2]!.id]);
  const day = dates[2]!.startsAt!.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  assert.ok(r.body.message.startsWith(`${day}: `), r.body.message);
  // Words only: the lead may.
  assert.equal((await as(lead)("PATCH", `/events/${dates[2]!.id}/rest`, { about: "From the lead" })).status, 200);
});

test("until is kept as the end of its India day; publish refuses a repeat the draft's start has moved past", async () => {
  const a = await join();
  const d = await ready(a);
  // Midnight India of date 1's day: date 1 still counts.
  const midnight = dayEnd(d.start + WEEK) + 1 - DAY;
  const r = await repeat(a, d.id, { every: "week", until: new Date(midnight).toISOString() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(TeamEvent.parse(r.body).series!.until, new Date(dayEnd(d.start + WEEK)).toISOString());
  // Two days later: only one date before the end.
  const ev = await eventOf(d.id);
  const later = await as(a)("PATCH", `/events/${d.id}`, { startsAt: new Date(ev.startsAt!.getTime() + 2 * DAY).toISOString(), endsAt: new Date(ev.endsAt!.getTime() + 2 * DAY).toISOString() });
  assert.equal(later.status, 200, JSON.stringify(later.body));
  const files = t.media.files.keys().length;
  const no = await publish(a, d.id);
  assert.deepEqual([no.status, no.body.error], [409, "oneDate"]);
  assert.equal((await eventOf(d.id)).status, "draft");
  assert.equal(t.media.files.keys().length, files);
  // Back: two dates.
  assert.equal((await as(a)("PATCH", `/events/${d.id}`, { startsAt: ev.startsAt!.toISOString(), endsAt: ev.endsAt!.toISOString() })).status, 200);
  assert.equal((await publish(a, d.id)).status, 200);
  assert.equal((await datesOf(ev.seriesId!)).length, 2);
});

test("search with a when filter and Big show a series' date in their window, though an earlier date is outside it", async () => {
  const a = await join(), b = await join();
  // A Monday: date 0 on Thursday, date 1 moved alone to this Saturday.
  const wd = new Date(t.now() + IST).getUTCDay();
  t.tick(((8 - wd) % 7) * DAY);
  const s = await series(a, 12, { title: "Weekend Laughs", startIn: 3 * DAY });
  const dates = await datesOf(s.seriesId);
  const sat = await as(a)("PATCH", `/events/${dates[1]!.id}`, { startsAt: iso(5 * DAY), endsAt: iso(5 * DAY + 2 * HOUR) });
  assert.equal(sat.status, 200, JSON.stringify(sat.body));
  const mine = (cards: { title: string; id: string }[]) => cards.filter((e) => e.title === "Weekend Laughs").map((e) => e.id);
  assert.deepEqual(mine((await t.call("GET", "/public/search?q=weekend")).body.events), [dates[0]!.id]);
  assert.deepEqual(mine((await t.call("GET", "/public/search?q=weekend&when=weekend")).body.events), [dates[1]!.id]);
  // Big (India days 8 to 90): date 2, its first there, with 50 seats taken, though dates 0 and 1 come first.
  const [tier] = await tiersOf(dates[2]!.id);
  for (let i = 0; i < 5; i++)
    await t.db.insert(bookings).values({ userId: (i ? await join() : b).me.id, eventId: dates[2]!.id, ticketTypeId: tier!.id, quantity: 10, qr: `qr-s${++code}`, code: `S${String(code).padStart(7, "0")}` });
  assert.deepEqual(mine((await t.call("GET", "/public/big")).body.events), [dates[2]!.id]);
});

test("two adds at once make one batch", async () => {
  const a = await join();
  const s = await series(a, 20);
  const dates = await datesOf(s.seriesId);
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(eq(events.id, dates[5]!.id));
  const files = t.media.files.keys().length;
  const rs = await Promise.all([1, 2].map(() => as(a)("POST", `/series/${s.seriesId}/more`)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 409]);
  assert.equal(rs.find((r) => r.status === 409)!.body.error, "noMore");
  assert.deepEqual((await datesOf(s.seriesId)).map((e) => e.seriesIndex), [...Array(13).keys()]);
  assert.equal(t.media.files.keys().length, files + 1);
});

test("an edit of the rest from a date made long alone takes that date's length; publish racing an edit of the rest on the draft doesn't deadlock", async () => {
  const a = await join();
  const s = await series(a, 14);
  const dates = await datesOf(s.seriesId);
  const last = dates[11]!;
  // The last date alone 3 h longer (5 h); then the rest from it starts 3 h later, its end kept: 2 h long.
  assert.equal((await as(a)("PATCH", `/events/${last.id}`, { endsAt: new Date(last.endsAt!.getTime() + 3 * HOUR).toISOString() })).status, 200);
  const r = await as(a)("PATCH", `/events/${last.id}/rest`, { startsAt: new Date(last.startsAt!.getTime() + 3 * HOUR).toISOString() });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const [ser] = await t.db.select().from(eventSeries).where(eq(eventSeries.id, s.seriesId));
  assert.deepEqual([ser!.shiftMs, ser!.lengthMs], [3 * HOUR, 2 * HOUR]);
  await t.db.update(events).set({ status: "cancelled", cancelledAt: new Date(t.now()) }).where(inArray(events.id, [dates[1]!.id, dates[2]!.id]));
  assert.equal((await as(a)("POST", `/series/${s.seriesId}/more`)).status, 201);
  for (const e of (await datesOf(s.seriesId)).slice(12)) {
    assert.equal(e.startsAt!.getTime(), dates[0]!.startsAt!.getTime() + e.seriesIndex! * WEEK + 3 * HOUR);
    assert.equal(e.endsAt!.getTime() - e.startsAt!.getTime(), 2 * HOUR);
  }

  // Publish locks the series before the draft, as an edit of the rest does: neither is a deadlock's victim.
  for (let i = 0; i < 6; i++) {
    const u = await join(); // a host each: a person's hosts are capped
    const d = await ready(u);
    assert.equal((await repeat(u, d.id, { every: "week", count: 3 })).status, 200);
    const [p, rest] = await Promise.all([publish(u, d.id), sleep(i * 5).then(() => as(u)("PATCH", `/events/${d.id}/rest`, { title: `Open Mic ${i}` }))]);
    assert.equal(p.status, 200, JSON.stringify(p.body));
    assert.notEqual(rest.status, 500, JSON.stringify(rest.body));
  }
});

test("a date staff unpublished from a series that's out: its repeat can't change or go, and it publishes again as itself only", async () => {
  const a = await join(), fan = await join(), st = await join();
  await t.db.insert(staffGrants).values({ userId: st.me.id, roleId: t.roles.hosts, addedBy: st.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const s = await series(a, 14);
  await t.db.insert(follows).values({ userId: fan.me.id, hostId: s.hostId });
  const rule = async () => (await t.db.select().from(eventSeries).where(eq(eventSeries.id, s.seriesId)))[0]!;
  const was = await datesOf(s.seriesId), ruleWas = await rule();
  const files = t.media.files.keys().length;
  const same = async () => {
    assert.deepEqual((await datesOf(s.seriesId)).map((e) => [e.id, e.seriesIndex, e.startsAt]), was.map((e) => [e.id, e.seriesIndex, e.startsAt]));
    assert.deepEqual(await rule(), ruleWas);
    assert.equal(t.media.files.keys().length, files);
  };
  // The first date, one between, and the last; then two at once.
  for (const some of [[was[0]!], [was[5]!], [was[11]!], [was[0]!, was[5]!]]) {
    for (const e of some) assert.equal((await as(st)("POST", `/galaxy/events/${e.id}/unpublish`, { reason: "Checked with the host" })).status, 200);
    for (const e of some) {
      const put = await repeat(a, e.id, { every: "month", count: 3 });
      assert.deepEqual([put.status, put.body.error], [409, "seriesOut"]);
      const del = await as(a)("DELETE", `/events/${e.id}/repeat`);
      assert.deepEqual([del.status, del.body.error], [409, "seriesOut"]);
      await same();
    }
    for (const e of some) {
      const p = await publish(a, e.id);
      assert.deepEqual([p.status, p.body.status, p.body.series?.index], [200, "published", e.seriesIndex], JSON.stringify(p.body));
      await same();
    }
  }
  // Followers hear of date 0 only, as at the first publish.
  const told = await waitFor(() => t.notices.filter((x) => x.kind === "followedHostEvent" && "userId" in x.to && x.to.userId === fan.me.id), 1);
  await sleep(100);
  assert.deepEqual([...new Set(told.map((x) => (x.data as { eventId: string }).eventId))], [was[0]!.id]);
  assert.equal(t.notices.some((x) => x.kind === "followedHostEvent" && [was[5]!.id, was[11]!.id].includes((x.data as { eventId: string }).eventId)), false);
  // One moved past the rule's end still goes out: the rule isn't asked again.
  const last = was[11]!;
  await t.db.update(eventSeries).set({ count: null, until: last.startsAt }).where(eq(eventSeries.id, s.seriesId));
  assert.equal((await as(st)("POST", `/galaxy/events/${last.id}/unpublish`, { reason: "Checked with the host" })).status, 200);
  assert.equal((await publish(a, last.id)).status, 200);
  assert.equal((await datesOf(s.seriesId)).length, 12);
});

test("a date staff unpublished: an edit of the rest from it carries on to Add dates, and Cancel the rest leaves it a draft", async () => {
  const a = await join(), st = await join();
  await t.db.insert(staffGrants).values({ userId: st.me.id, roleId: t.roles.hosts, addedBy: st.me.id, addedAt: new Date(t.now() - 2 * DAY), startsAt: new Date(t.now() - DAY) });
  const s = await series(a, 14);
  const was = await datesOf(s.seriesId);
  assert.equal((await as(st)("POST", `/galaxy/events/${was[5]!.id}/unpublish`, { reason: "Checked with the host" })).status, 200);
  const moved = await as(a)("PATCH", `/events/${was[5]!.id}/rest`, { startsAt: new Date(was[5]!.startsAt!.getTime() + HOUR).toISOString() });
  assert.equal(moved.status, 200, JSON.stringify(moved.body));
  const [ser] = await t.db.select().from(eventSeries).where(eq(eventSeries.id, s.seriesId));
  assert.deepEqual([ser!.shiftMs, ser!.lengthMs], [HOUR, HOUR]);

  const live = [3, 4, 6, 7, 8, 9, 10, 11].map((k) => was[k]!.id);
  const seen = await as(a)("GET", `/events/${was[3]!.id}/rest`);
  assert.deepEqual(seen.body.dates.map((d: { id: string }) => d.id), live);
  const r = await as(a)("POST", `/events/${was[3]!.id}/cancel-rest`, { reason: "Hall shut", dateIds: live });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual((await datesOf(s.seriesId)).map((e) => e.status), [...Array(3).fill("published"), "cancelled", "cancelled", "draft", ...Array(6).fill("cancelled")]);
  // From the draft itself there's nothing to cancel.
  assert.equal((await as(a)("POST", `/events/${was[5]!.id}/cancel-rest`, { reason: "Hall shut" })).body.error, "notNow");
});
