import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { MIN_PICKS, type Picks } from "@orbit/contract";
import { runDeletions } from "../auth/deletion.ts";
import { testApp } from "../testkit.ts";
import {
  bookings, coBookings, eventActs, eventLoves, eventPeople, events, eventSeries, eventWaitlist, hiddenHosts, hosts, notForMe, persons, pickLog, saves, stationClaims, stations, ticketTypes, users, venues,
} from "../db/schema.ts";
import { countCoBookings, orderKey, prunePicks } from "./routes.ts";

// For you this week (APP20), through the routes; the rules themselves are in rules.test.ts. Events are written straight to
// the tables. Each test has its own spot on the map, so no test sees another's.

let t: Awaited<ReturnType<typeof testApp>>;
let owner: P;
before(async () => {
  t = await testApp({ picks: true });
  owner = await join();
});
after(() => t.close());

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const device = { name: "iPhone", client: "app" as const };
let n = 0;
const join = async (dob = "2000-05-01") => {
  const p = `8${String(8_800_000 + ++n * 17).padStart(9, "0")}`;
  t.tick(30_000);
  assert.equal((await t.call("POST", "/auth/code", { to: p })).status, 200);
  const v = await t.call("POST", "/auth/code/verify", { to: p, code: t.lastCode(`+91${p}`), device });
  return (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob, device })).body as { access: string; me: { id: string } };
};
type P = { access: string; me: { id: string } };
const as = (u: P) => (m: string, path: string, body?: unknown) => t.call(m, path, body, u.access);
const at = (ms: number) => new Date(t.now() + ms);

type Spot = { lat: number; lng: number };
let spots = 0;
const spot = (): Spot => ({ lat: 9 + ++spots, lng: 77 });
const host = async (name = `Club ${++n}`) => (await t.db.insert(hosts).values({ name, slug: `club-${++n}`, kind: "other", city: "Hyderabad", ownerId: owner.me.id, createdBy: owner.me.id }).returning())[0]!;
// A published public event `km` north of the spot, with one ticket type.
const event = async (s: Spot, o: { km?: number; hostId?: string; category?: string; price?: number; quantity?: number; salesEndAt?: Date; tier?: false } & Partial<typeof events.$inferInsert> = {}) => {
  const { km = 20, hostId, category = "events", price = 0, quantity, salesEndAt, startsAt = at(3 * DAY), ...more } = o;
  const [e] = await t.db
    .insert(events)
    .values({
      hostId: hostId ?? (await host()).id, slug: `e-${++n}`, status: "published", title: "A night", category, startsAt, endsAt: new Date(startsAt!.getTime() + 2 * HOUR), publishedAt: at(0),
      venue: "Hall", address: "Road 1", area: "Centre", city: `City ${s.lat}`, lat: s.lat + km / 111.195, lng: s.lng, createdBy: owner.me.id, ...more,
    })
    .returning();
  const [tier] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "General", pricePaise: price, quantity, salesEndAt }).returning();
  return { ...e!, tier: tier!.id };
};
type E = Awaited<ReturnType<typeof event>>;
const rest = async (s: Spot, count = 4) => {
  const out: E[] = [];
  for (let i = 0; i < count; i++) out.push(await event(s, { category: ["events", "fests", "workshops", "meetups"][i % 4], startsAt: at(4 * DAY + i * HOUR) }));
  return out;
};
const booked = async (u: P | string, e: { id: string; tier: string }, more: Partial<typeof bookings.$inferInsert> = {}) =>
  (await t.db.insert(bookings).values({ userId: typeof u === "string" ? u : u.me.id, eventId: e.id, ticketTypeId: e.tier, quantity: 1, qr: randomUUID(), code: randomUUID(), createdAt: at(0), ...more }).returning())[0]!;
const past = (s: Spot, o: Parameters<typeof event>[1] = {}) => event(s, { startsAt: at(-10 * DAY), ...o });
const save = async (u: P, e: E) => assert.equal((await as(u)("PUT", `/me/saves/${e.id}`)).status, 204);
const picksOf = async (u: P, where: object): Promise<Picks> => {
  const r = await as(u)("POST", "/me/picks", where);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const ids = (p: Picks) => p.picks.map((x) => x.event.id);
const why = (p: Picks, e: { id: string }) => p.picks.find((x) => x.event.id === e.id)?.why;
const shown = (u: P) => t.db.select().from(pickLog).where(eq(pickLog.userId, u.me.id));

test("nothing without a sign-in, a sane place, some history or enough events", async () => {
  const s = spot();
  const u = await join();
  assert.equal((await t.call("POST", "/me/picks", s)).status, 401);
  for (const bad of [{ lat: 17 }, { lat: 60, lng: 78 }, { city: "a\u0000b" }, { city: "x".repeat(2000) }]) assert.equal((await as(u)("POST", "/me/picks", bad)).status, 400);
  const four = await rest(s);
  const empty = { on: true, ranked: false, picks: [], hidden: { events: [], hosts: [] } };
  assert.deepEqual(await picksOf(u, s), empty);
  await as(u)("PUT", "/me/interests", { interests: ["fests"] });
  assert.deepEqual(await picksOf(u, s), empty); // picked kinds alone aren't history
  await save(u, four[0]!);
  assert.equal((await picksOf(u, s)).ranked, true); // one save is
  assert.deepEqual(await picksOf(u, {}), empty); // nowhere to be near
  assert.deepEqual(await picksOf(u, spot()), empty);
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, four[1]!.id));
  assert.equal(MIN_PICKS, 4);
  assert.deepEqual(await picksOf(u, s), empty); // three left of the order
});

test("a city stands in for a point: the one sent, else the profile's", async () => {
  const s = spot(), u = await join();
  const four = await rest(s);
  await event(spot());
  await save(u, four[0]!);
  const got = await picksOf(u, { city: `City ${s.lat}` });
  assert.deepEqual(ids(got).sort(), four.map((e) => e.id).sort());
  assert.ok(got.picks.every((p) => p.event.distanceKm === null));
  await t.db.update(users).set({ city: `City ${s.lat}` }).where(eq(users.id, u.me.id));
  assert.deepEqual(ids(await picksOf(u, {})), ids(got));
});

test("each reason, end to end", async () => {
  const s = spot(), u = await join();
  const fan = await host("Fan Club"), act = await host("The Act"), was = await host("Old Haunt"), loved = await host("Loved House");
  const [pia] = await t.db.insert(persons).values({ name: "Pia", headline: "Poet" }).returning();
  await as(u)("POST", `/hosts/${fan.id}/follow`);
  const went = await past(spot(), { hostId: loved.id, category: "events" });
  await booked(u, went, { admitted: 1 });
  await t.db.insert(eventActs).values({ eventId: went.id, hostId: act.id, position: 0 });
  await t.db.insert(eventPeople).values({ eventId: went.id, personId: pia!.id, role: "Guest", position: 0 });
  assert.equal((await as(u)("PUT", `/me/loves/${went.id}`)).status, 204);
  await booked(u, await past(spot(), { hostId: was.id, category: "jams" }));

  const follow = await event(s, { hostId: fan.id }), again = await event(s, { hostId: loved.id });
  const withAct = await event(s, { category: "gaming" }), withPia = await event(s, { category: "sports" });
  await t.db.insert(eventActs).values({ eventId: withAct.id, hostId: act.id, position: 0 });
  await t.db.insert(eventPeople).values({ eventId: withPia.id, personId: pia!.id, role: "Guest", position: 0 });
  const host2 = await event(s, { hostId: was.id, category: "events" }), jam = await event(s, { category: "jams" });
  await save(u, await event(spot(), { category: "comedy" }));
  const comic = await event(s, { category: "comedy" }), fresh = await event(s, { category: "hackathons", km: 2 }), near = await event(s, { km: 3 });
  const got = await picksOf(u, s);
  assert.deepEqual([follow, again, withAct, withPia, host2, jam, comic, fresh, near].map((e) => why(got, e)), [
    "You follow Fan Club", "You loved Loved House’s event", "You loved an event with The Act", "You loved an event with Pia", "You’ve booked with Old Haunt", "You go to jams", "You like comedy", "New to you", "3 km from you",
  ]);
  assert.deepEqual(got.picks.flatMap((p, i) => (p.fresh ? [i] : [])), [4]);
  // The love goes with its ticket.
  await t.db.update(bookings).set({ status: "cancelled" }).where(and(eq(bookings.userId, u.me.id), eq(bookings.eventId, went.id)));
  t.tick(HOUR);
  assert.equal(why(await picksOf(u, s), again), "You’ve booked with Loved House");
});

test("the times they go out, and a slot at a venue", async () => {
  const s = spot(), u = await join(), v = await host("Turf Park");
  const [st] = await (async () => {
    await t.db.insert(venues).values({ hostId: v.id, address: "1", area: "A", lat: 17, lng: 78, deskPhone: "1", week: [] as never });
    return t.db.insert(stations).values({ hostId: v.id, name: "Turf", unit: "pitch", tile: "sports", count: 1, whole: true, step: 60, pricePaise: 100 }).returning();
  })();
  const when = at(3 * DAY);
  const slot = (o: object) => t.db.insert(stationClaims).values({ stationId: st!.id, kind: "booking", status: "paid", count: 1, startsAt: new Date(when.getTime() - 7 * DAY), endsAt: new Date(when.getTime() - 7 * DAY + HOUR), userId: u.me.id, createdAt: at(0), ...o });
  await slot({ status: "held", holdEndsAt: at(MIN) });
  const four = await rest(s);
  assert.equal((await picksOf(u, s)).ranked, false); // a hold isn't a booking
  await slot({ qr: randomUUID() });
  const sport = await event(s, { category: "sports", startsAt: at(5 * DAY) }), theirs = await event(s, { hostId: v.id, category: "events", startsAt: at(5 * DAY) });
  const got = await picksOf(u, s);
  assert.deepEqual([why(got, sport), why(got, theirs)], ["You go to sports", "You’ve booked with Turf Park"]);
  for (let i = 0; i < 2; i++) await booked(u, await event(spot(), { startsAt: new Date(when.getTime() - 14 * DAY) }));
  const usual = await event(s, { startsAt: when });
  t.tick(HOUR);
  assert.match(why(await picksOf(u, s), usual)!, /^Fits your [A-Z][a-z]+day (morning|afternoon|evening)s$/);
  assert.equal(four.length, 4);
});

test("never shown: booked, waited for, 21+ under 21, closed sales, too far, too late, link-only; sold out goes last", async () => {
  const s = spot(), u = await join(new Date(t.now() - 20 * 365.25 * DAY).toISOString().slice(0, 10));
  const four = await rest(s);
  const mine = await event(s), wait = await event(s);
  await booked(u, mine);
  await t.db.insert(eventWaitlist).values({ userId: u.me.id, eventId: wait.id, quantity: 1 });
  await event(s, { minAge: 21 });
  await event(s, { salesEndAt: at(-MIN) });
  await event(s, { km: 26 });
  await event(s, { startsAt: at(8 * DAY) });
  await event(s, { startsAt: at(-HOUR) });
  await event(s, { visibility: "link" });
  const gone = await event(s, { quantity: 1, km: 0 }), adult = await event(s, { minAge: 18 });
  await booked(await join(), gone);
  const got = await picksOf(u, s);
  assert.deepEqual(ids(got).sort(), [...four, adult, gone].map((e) => e.id).sort());
  assert.equal(ids(got).at(-1), gone.id);
  assert.equal(got.picks.at(-1)!.event.waitlist, true);
});

test("the order holds for an hour, drops what no longer passes, and is remade for another place", async () => {
  const s = spot(), u = await join();
  const six = await rest(s, 6);
  await save(u, six[0]!);
  const first = await picksOf(u, s);
  const kept = JSON.parse((await t.store.get(orderKey(u.me.id)))!); // the place only as a code
  assert.deepEqual([Object.keys(kept), Object.keys(kept.order[0]).sort()], [["sig", "order"], ["fresh", "id"]]); // never a reason: "2 km from you" says where
  assert.match(kept.sig, /^[\w-]{43}$/);
  const late = await event(s, { km: 0 });
  await as(u)("POST", `/hosts/${six[5]!.hostId}/follow`);
  assert.deepEqual(ids(await picksOf(u, { lat: s.lat + 0.001, lng: s.lng })), ids(first)); // the same kilometre
  await t.db.update(events).set({ status: "cancelled" }).where(eq(events.id, six[1]!.id));
  assert.deepEqual(ids(await picksOf(u, s)), ids(first).filter((id) => id !== six[1]!.id));
  const moved = await picksOf(u, { lat: s.lat + 0.02, lng: s.lng });
  assert.ok(ids(moved).includes(late.id));
  assert.equal(why(moved, six[5]!), `You follow ${moved.picks.find((p) => p.event.id === six[5]!.id)!.event.host.name}`);
  const later = await event(s, { km: 0 });
  assert.ok(!ids(await picksOf(u, { lat: s.lat + 0.02, lng: s.lng })).includes(later.id));
  t.tick(HOUR);
  assert.ok(ids(await picksOf(u, { lat: s.lat + 0.02, lng: s.lng })).includes(later.id));
});

test("within the hour the order stays but a reason never outlives what it says", async () => {
  const s = spot(), u = await join();
  const [a, b] = await rest(s, 6);
  await as(u)("POST", `/hosts/${a!.hostId}/follow`);
  const one = await picksOf(u, s);
  assert.match(why(one, a!)!, /^You follow /);
  await save(u, b!);
  await as(u)("DELETE", `/hosts/${a!.hostId}/follow`);
  const two = await picksOf(u, s);
  assert.deepEqual(ids(two), ids(one));
  assert.doesNotMatch(why(two, a!) ?? "", /follow/);
});

test("New to you goes once it isn't", async () => {
  const s = spot(), u = await join();
  const list = await rest(s, 5);
  await as(u)("POST", `/hosts/${list[0]!.hostId}/follow`);
  const one = (await picksOf(u, s)).picks;
  const near = await Promise.all(["jams", "sports", "hackathons", "gaming"].map((category) => event(s, { category, km: 2 })));
  t.tick(HOUR);
  const five = (await picksOf(u, s)).picks[4]!;
  assert.deepEqual([one.some((p) => p.fresh), five.fresh, five.why], [false, true, "New to you"]);
  assert.ok(near.some((e) => e.id === five.event.id));
  await booked(u, await past(s, { category: five.event.category! }));
  const now = (await picksOf(u, s)).picks.find((p) => p.event.id === five.event.id)!;
  assert.equal(now.fresh, false);
  assert.notEqual(now.why, "New to you");
});

test("Not for me hides a whole series and Undo brings it back where it was; Hide this host", async () => {
  const s = spot(), u = await join(), h = await host();
  const five = await rest(s, 5);
  await save(u, five[0]!);
  const [ser] = await t.db.insert(eventSeries).values({ hostId: h.id, every: "week", count: 3, anchor: at(2 * DAY), lengthMs: HOUR, createdBy: owner.me.id }).returning();
  const dates: E[] = [];
  for (let i = 0; i < 3; i++) dates.push(await event(s, { hostId: h.id, km: 1, seriesId: ser!.id, seriesIndex: i, startsAt: at((2 + 7 * i) * DAY) }));
  const first = await picksOf(u, s);
  assert.deepEqual(ids(first).filter((id) => dates.some((d) => d.id === id)), [dates[0]!.id]);
  const no = (m: string, id: string) => as(u)(m, `/me/picks/events/${id}`);
  assert.equal((await no("PUT", dates[1]!.id)).status, 204);
  assert.equal((await no("PUT", dates[0]!.id)).status, 204);
  assert.equal((await t.db.select().from(notForMe).where(eq(notForMe.userId, u.me.id))).length, 1); // one for the series
  let got = await picksOf(u, s);
  assert.deepEqual(got.hidden.events.sort(), dates.map((d) => d.id).sort());
  assert.deepEqual(ids(got), ids(first).filter((id) => id !== dates[0]!.id));
  assert.equal((await no("DELETE", dates[2]!.id)).status, 204);
  assert.deepEqual(await picksOf(u, s), first);

  const hide = (m: string, id: string) => as(u)(m, `/me/picks/hosts/${id}`);
  for (let i = 0; i < 2; i++) assert.equal((await hide("PUT", h.id)).status, 204);
  got = await picksOf(u, s);
  assert.deepEqual([got.hidden, ids(got).includes(dates[0]!.id)], [{ events: [], hosts: [h.id] }, false]);
  assert.deepEqual((await as(u)("GET", "/me/picks/settings")).body, { personalise: true, hosts: [{ id: h.id, slug: h.slug, name: h.name, kind: "other", city: "Hyderabad", verified: false, logo: null }] });
  assert.equal((await hide("DELETE", h.id)).status, 204);
  assert.deepEqual(await picksOf(u, s), first);

  const draft = await event(s, { status: "draft" });
  for (const id of [randomUUID(), "x", draft.id]) assert.deepEqual([(await no("PUT", id)).status, (await no("DELETE", id)).status], [404, 204]);
  for (const id of [randomUUID(), "x"]) assert.deepEqual([(await hide("PUT", id)).status, (await hide("DELETE", id)).status], [404, 204]);
});

test("the lists stop at 1,000", async () => {
  const s = spot(), u = await join(), h = await host();
  const e = await event(s);
  const values = Array.from({ length: 1000 }, (_, i) => ({ name: "Many", slug: `many-${i}`, kind: "other", city: "Hyderabad", ownerId: owner.me.id, createdBy: owner.me.id }));
  const many = await t.db.insert(hosts).values(values).returning({ id: hosts.id });
  await t.db.insert(hiddenHosts).values(many.map((m) => ({ userId: u.me.id, hostId: m.id })));
  assert.deepEqual([(await as(u)("PUT", `/me/picks/hosts/${h.id}`)).body.error, (await as(u)("PUT", `/me/picks/hosts/${many[0]!.id}`)).status], ["full", 204]);
  const nights = await t.db.insert(events).values(many.map((m, i) => ({ hostId: m.id, slug: `night-${i}`, title: "N", createdBy: owner.me.id }))).returning({ id: events.id });
  await t.db.insert(notForMe).values(nights.map((x) => ({ userId: u.me.id, eventId: x.id })));
  assert.equal((await as(u)("PUT", `/me/picks/events/${e.id}`)).body.error, "full");
});

test("Reset and Don't personalise start again; what they hid stays", async () => {
  const s = spot(), u = await join(), h = await host();
  const five = await rest(s, 5);
  await save(u, five[0]!);
  await as(u)("PUT", `/me/picks/hosts/${h.id}`);
  assert.equal((await picksOf(u, s)).ranked, true);
  t.tick(MIN);
  assert.equal((await as(u)("POST", "/me/picks/reset")).status, 204);
  assert.deepEqual(await picksOf(u, s), { on: true, ranked: false, picks: [], hidden: { events: [], hosts: [h.id] } });
  await as(u)("POST", `/hosts/${five[1]!.hostId}/follow`);
  assert.equal((await picksOf(u, s)).ranked, true);
  t.tick(MIN);
  await as(u)("POST", "/me/picks/reset");
  assert.equal((await picksOf(u, s)).ranked, true); // a follow stands

  const set = (personalise: unknown) => as(u)("PUT", "/me/picks/settings", { personalise });
  assert.equal((await set("no")).status, 400);
  assert.ok((await shown(u)).length);
  const off = await set(false);
  assert.deepEqual([off.status, off.body.personalise, off.body.hosts.length, (await shown(u)).length, await t.store.get(orderKey(u.me.id))], [200, false, 1, 0, null]);
  assert.deepEqual(await picksOf(u, s), { on: true, ranked: false, picks: [], hidden: { events: [], hosts: [h.id] } });
  await as(u)("DELETE", `/hosts/${five[1]!.hostId}/follow`);
  await save(u, five[2]!); // while it's off
  t.tick(MIN);
  assert.equal((await set(true)).body.personalise, true);
  assert.equal((await picksOf(u, s)).ranked, false);
  t.tick(MIN);
  await save(u, five[3]!);
  assert.equal((await picksOf(u, s)).ranked, true);
  await set(true); // already on: nothing changes
  assert.equal((await picksOf(u, s)).ranked, true);
});

test("what was shown is kept once a day; opened marks the latest, once; both go at 90 days", async () => {
  const s = spot(), u = await join(), other = await join();
  const four = await rest(s);
  await save(u, four[0]!);
  const got = await picksOf(u, s);
  const rows = (await shown(u)).sort((a, b) => a.position - b.position);
  assert.deepEqual(rows.map((r) => [r.eventId, r.position, r.fresh, r.openedAt]), got.picks.map((p, i) => [p.event.id, i + 1, p.fresh, null]));
  assert.ok(rows.every((r) => r.why !== undefined && !r.why?.includes(" "))); // the reason's kind, not its words
  t.tick(DAY);
  await picksOf(u, s);
  assert.equal((await shown(u)).length, 8);
  const open = (who: P, eventId: string) => as(who)("POST", "/me/picks/opened", { eventId });
  assert.equal((await open(other, four[1]!.id)).status, 204);
  assert.equal((await open(u, randomUUID())).status, 204);
  assert.equal((await open(u, "x")).status, 400);
  const opened = async () => (await shown(u)).filter((r) => r.openedAt);
  assert.equal((await opened()).length, 0);
  await open(u, four[1]!.id);
  const [one] = await opened();
  t.tick(MIN);
  await open(u, four[1]!.id);
  assert.deepEqual(await opened(), [one]);
  assert.equal(one!.eventId, four[1]!.id);
  assert.equal(one!.day, (await shown(u)).map((r) => r.day).sort().at(-1));

  await as(u)("PUT", `/me/picks/events/${four[2]!.id}`);
  const kept = async () => [(await shown(u)).length, (await t.db.select().from(notForMe).where(eq(notForMe.userId, u.me.id))).length];
  await prunePicks(t.db, t.now() + 88 * DAY);
  assert.deepEqual(await kept(), [8, 1]);
  await prunePicks(t.db, t.now() + 89 * DAY + HOUR);
  assert.deepEqual(await kept(), [4, 1]);
  // A series stays hidden while it still has dates.
  const [ser] = await t.db.insert(eventSeries).values({ hostId: four[2]!.hostId, every: "month", count: 2, anchor: at(0), lengthMs: HOUR, createdBy: owner.me.id }).returning();
  await t.db.update(events).set({ seriesId: ser!.id, seriesIndex: 0 }).where(eq(events.id, four[2]!.id));
  const next = await event(s, { hostId: four[2]!.hostId, seriesId: ser!.id, seriesIndex: 1, startsAt: at(35 * DAY) });
  await prunePicks(t.db, t.now() + 95 * DAY);
  assert.deepEqual(await kept(), [0, 1]);
  await t.db.delete(events).where(eq(events.id, next.id));
  await prunePicks(t.db, t.now() + 95 * DAY);
  assert.deepEqual(await kept(), [0, 0]);
});

test("a log that can't be written never fails the read", async () => {
  const s = spot(), u = await join();
  await save(u, (await rest(s))[0]!);
  await t.db.execute(sql`alter table pick_log rename to pick_log_away`);
  const got = await picksOf(u, s).finally(() => t.db.execute(sql`alter table pick_log_away rename to pick_log`));
  assert.deepEqual([got.ranked, got.picks.length, (await shown(u)).length], [true, 4, 0]);
});

test("people like them: 20 people at two different hosts, and nothing else of anyone's", async () => {
  const s = spot(), u = await join();
  const a = await past(spot(), { category: "comedy" }), b = await past(spot(), { category: "jams" }), same = await past(spot(), { category: "sports", hostId: a.hostId });
  const mk = (count: number, more: object = {}) => t.db.insert(users).values(Array.from({ length: count }, () => ({ name: "X", ...more }))).returning({ id: users.id });
  const both = await mk(19), only = await mk(20);
  for (const x of both) for (const e of [a, b, same]) await booked(x.id, e);
  for (const x of only) await booked(x.id, a);
  const pair = async (from: string, to: string) => (await t.db.select().from(coBookings).where(and(eq(coBookings.from, from), eq(coBookings.to, to))))[0];
  const [ka, kb] = [`h:${a.hostId}`, `h:${b.hostId}`];
  // Left out: not personalising, reviewers, gone, before a reset, over a year ago.
  const left = [...(await mk(1, { personalise: false })), ...(await mk(1, { review: "launch" })), ...(await mk(1, { deletedAt: at(0) })), ...(await mk(1, { picksSince: at(HOUR) })), ...(await mk(1, { deletionRequestedAt: at(0) }))];
  for (const x of left) for (const e of [a, b]) await booked(x.id, e);
  const [old] = await mk(1);
  for (const e of [a, b]) await booked(old!.id, e, { createdAt: at(-366 * DAY) });
  // Nor a private event, one with only a link, or a seat a friend booked.
  const secret = [await past(s, { hostId: b.hostId, category: "jams", visibility: "link" }), await past(s, { hostId: (await t.db.insert(hosts).values({ name: "Private", slug: `p-${++n}`, kind: "other", city: "Hyderabad", visibility: "private", ownerId: owner.me.id, createdBy: owner.me.id }).returning())[0]!.id })];
  const friend = await booked(owner, b);
  for (const x of await mk(1)) {
    await booked(x.id, a);
    for (const e of secret) await booked(x.id, e);
    await booked(x.id, b, { parentId: friend.id });
  }
  await countCoBookings(t.db, t.now());
  assert.equal(await pair(ka, kb), undefined);

  const four = await rest(s), theirs = await event(s, { hostId: b.hostId, category: "events" });
  await booked(u, a); // the 20th of a, not of b
  assert.notEqual(why(await picksOf(u, s), theirs), "Popular with people who go to comedy");
  const [last] = await mk(1);
  for (const e of [a, b]) await booked(last!.id, e, { status: "cancelled" });
  await countCoBookings(t.db, t.now());
  const got = await pair(ka, kb);
  assert.deepEqual([got!.people, got!.share], [20, 20 / 42]);
  assert.equal(await pair("c:comedy", "c:sports"), undefined); // both at one host
  assert.equal((await pair("c:comedy", "c:jams"))!.people, 20);
  t.tick(HOUR);
  const after = await picksOf(u, s);
  assert.equal(why(after, theirs), "Popular with people who go to comedy");
  assert.equal(after.picks.length, four.length + 1);
  await countCoBookings(t.db, t.now()); // again: replaced, not added
  assert.equal((await pair(ka, kb))!.people, 20);
});

test("another person's saves, lists and reset never change mine", async () => {
  const s = spot(), u = await join(), other = await join();
  const five = await rest(s, 5);
  await save(u, five[0]!);
  const mine = await picksOf(u, s);
  await save(other, five[1]!);
  await as(other)("PUT", `/me/picks/events/${five[2]!.id}`);
  await as(other)("PUT", `/me/picks/hosts/${five[3]!.hostId}`);
  await as(other)("POST", "/me/picks/reset");
  await as(other)("DELETE", `/me/picks/events/${five[2]!.id}`);
  assert.deepEqual(await picksOf(u, s), mine);
  t.tick(HOUR);
  assert.deepEqual(ids(await picksOf(u, s)), ids(mine));
});

test("asking to delete the account drops it all at once, and day 30 again", async () => {
  const s = spot(), u = await join();
  const five = await rest(s, 5);
  await save(u, five[0]!);
  const fill = async () => {
    await t.db.insert(notForMe).values({ userId: u.me.id, eventId: five[1]!.id });
    await t.db.insert(hiddenHosts).values({ userId: u.me.id, hostId: five[2]!.hostId });
  };
  const counts = () => Promise.all([notForMe, hiddenHosts, pickLog].map((x) => t.db.$count(x, eq(x.userId, u.me.id))));
  await picksOf(u, s);
  await fill();
  assert.deepEqual(await counts(), [1, 1, 5]);
  assert.ok(await t.store.get(orderKey(u.me.id)));
  const r = await as(u)("POST", "/me/deletion");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([await counts(), await t.store.get(orderKey(u.me.id))], [[0, 0, 0], null]);
  await fill();
  t.tick(31 * DAY);
  await runDeletions(t.db, async () => {}, t.now());
  assert.deepEqual(await counts(), [0, 0, 0]);
});

test("switched off: only POST /me/picks answers, and says so", async () => {
  await t.close();
  t = await testApp();
  const u = await join();
  owner = u;
  const e = await event(spot());
  assert.deepEqual(await picksOf(u, { lat: e.lat!, lng: e.lng! }), { on: false, ranked: false, picks: [], hidden: { events: [], hosts: [] } });
  for (const [m, path, body] of [
    ["POST", "/me/picks/opened", { eventId: e.id }], ["PUT", `/me/picks/events/${e.id}`], ["DELETE", `/me/picks/events/${e.id}`], ["PUT", `/me/picks/hosts/${e.hostId}`],
    ["DELETE", `/me/picks/hosts/${e.hostId}`], ["GET", "/me/picks/settings"], ["PUT", "/me/picks/settings", { personalise: false }], ["POST", "/me/picks/reset"],
  ] as const) assert.equal((await as(u)(m, path, body)).status, 404, `${m} ${path}`);
  assert.equal((await t.db.select().from(notForMe)).length + (await t.db.select().from(hiddenHosts)).length + (await t.db.select().from(pickLog)).length, 0);
});
