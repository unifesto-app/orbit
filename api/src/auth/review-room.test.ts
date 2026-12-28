import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { count, eq, sql } from "drizzle-orm";
import postgres from "postgres";
import { testApp } from "../testkit.ts";
import { bookings, events, follows, hosts, roomMembers, slotAlerts, stationClaims, stations, teamRoles, ticketTypes, userBlocks, users, venues } from "../db/schema.ts";
import { istDay } from "../activity.ts";
import { tokens } from "../bookings.ts";
import { audienceCount } from "../broadcasts.ts";
import { bookingDays, checkInCounts } from "../analytics.ts";
import { realPerson, REVIEW_LOCK, reviewFrom } from "./review.ts";
import { seedReview } from "./review-seed.ts";
import { seedDemoRoom } from "./review-room.ts";

// Orbit's App Review account's demo room (auth/review-room.ts; Apple 2.1(a) and 1.2).

const CODE = "481203";
const [ORBIT, LAUNCH, STATION] = ["orbit-review@example.com", "launch-review@example.com", "station-review@example.com"];
const review = reviewFrom(CODE, `${ORBIT},${LAUNCH},${STATION}`)!;
const device = { name: "iPhone", client: "app" as const };
const DAY = 86_400_000;

const orig = console.error;
const logged: string[] = [];
before(() => void (console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "))));
after(() => void (console.error = orig));

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => {
  t = await testApp({ review });
  await seedReview(t.db, review, t.now());
});
after(() => t?.close());

const askCode = async (to: string) => {
  t.tick(30_000);
  assert.deepEqual((await t.call("POST", "/auth/code", { to })).body, { retryIn: 30 });
};
const signIn = async () => {
  await askCode(ORBIT);
  const v = await t.call("POST", "/auth/code/verify", { to: ORBIT, code: CODE, device });
  assert.equal(v.body.step, "signedIn", JSON.stringify(v.body));
  return v.body.access as string;
};
// The room as the app reaches it: the ticket in GET /me/tickets' past, then GET /me/rooms/:eventId.
const room = async (access: string) => {
  const mine = await t.call("GET", "/me/tickets", undefined, access);
  const tk = mine.body.past.find((x: { event: { inRoom: boolean } }) => x.event.inRoom);
  assert.ok(tk && tk.admitted === 1 && tk.status === "confirmed", JSON.stringify(mine.body));
  const r = await t.call("GET", `/me/rooms/${tk.event.id}`, undefined, access);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return { eventId: tk.event.id as string, ...r.body };
};
const rows = async () =>
  Promise.all([users, hosts, events, ticketTypes, bookings, roomMembers].map(async (tb) => (await t.db.select({ n: count() }).from(tb))[0]!.n));
const demo = async () => (await t.db.select().from(events).where(eq(events.title, "Coffee Meetup (demo)")))[0]!; // not Book Club Meetup (review-events.ts)
const guest = async (n: number) => (await t.db.select().from(users).where(eq(users.review, `guest${n}` as "guest1")))[0]!;
const asha = async () => (await t.db.select().from(roomMembers).where(eq(roomMembers.userId, (await guest(1)).id)))[0]!;
const removeAsha = async () => void (await t.db.update(roomMembers).set({ removedAt: new Date(t.now()) }).where(eq(roomMembers.userId, (await guest(1)).id)));

test("the reviewer is in a room with five demo guests; a block hides one until the next seed", async () => {
  const access = await signIn();
  const r = await room(access);
  assert.equal(r.state, "in");
  assert.equal(r.event.title, "Coffee Meetup (demo)");
  assert.deepEqual(r.members.map((m: { name: string }) => m.name), ["Asha (demo)", "Ravi (demo)", "Meera (demo)", "Kiran (demo)", "Sana (demo)"]);
  assert.equal(r.members[1].line, "First meetup");
  assert.ok(Date.parse(r.event.endsAt) < t.now() && t.now() < Date.parse(r.closesAt)); // ended, room still open

  assert.equal((await t.call("POST", `/me/rooms/${r.eventId}/members/${r.members[0].id}/block`, {}, access)).status, 204);
  assert.equal((await room(access)).members.length, 4);

  await seedDemoRoom(t.db, t.now());
  assert.equal((await room(access)).members.length, 5);
  assert.equal((await t.db.select().from(userBlocks)).length, 0);
});

test("seeding again makes no new rows; the event is yesterday 10 AM to noon, India time", async () => {
  const before = await rows();
  await seedDemoRoom(t.db, t.now());
  t.tick(3 * DAY);
  await seedDemoRoom(t.db, t.now());
  assert.deepEqual(await rows(), before);
  const e = await demo();
  const y = istDay(t.now() - DAY);
  assert.equal(e.startsAt!.toISOString(), new Date(`${y}T10:00:00+05:30`).toISOString());
  assert.equal(e.endsAt!.toISOString(), new Date(`${y}T12:00:00+05:30`).toISOString());
});

test("puts back what staff or anyone did: a removed card, bars, suspensions, the host and the event", async () => {
  const [me, g2, e] = [(await t.db.select().from(users).where(eq(users.review, "orbit")))[0]!, await guest(2), await demo()];
  const at = new Date(t.now());
  await removeAsha();
  await t.db.update(users).set({ inRoomBarredAt: at, suspendedAt: at }).where(eq(users.id, g2.id));
  await t.db.update(users).set({ inRoomBarredAt: at, suspendedAt: at }).where(eq(users.id, me.id));
  await t.db.update(hosts).set({ status: "suspended", visibility: "public" }).where(eq(hosts.id, e.hostId));
  await t.db.update(events).set({ status: "cancelled", cancelledAt: at }).where(eq(events.id, e.id));
  // A block between the reviewer and a real person stays.
  const [real] = await t.db.insert(users).values({ name: "Real", phone: "+919800000001", createdAt: at, updatedAt: at }).returning();
  await t.db.insert(userBlocks).values({ blockerId: me.id, blockedId: real!.id, createdAt: at });

  await seedDemoRoom(t.db, t.now());
  assert.equal((await asha()).removedAt, null);
  const g = await guest(2);
  assert.equal(g.inRoomBarredAt, null);
  assert.equal(g.suspendedAt, null);
  const m = (await t.db.select().from(users).where(eq(users.id, me.id)))[0]!;
  assert.equal(m.inRoomBarredAt, null);
  assert.ok(m.suspendedAt); // staff suspending the review login stands
  const h = (await t.db.select().from(hosts).where(eq(hosts.id, e.hostId)))[0]!;
  assert.deepEqual([h.status, h.visibility], ["live", "private"]);
  const e2 = await demo();
  assert.deepEqual([e2.status, e2.cancelledAt], ["published", null]);
  assert.equal((await t.db.select().from(userBlocks)).length, 1);

  await t.db.update(users).set({ suspendedAt: null }).where(eq(users.id, me.id));
  await t.db.delete(userBlocks);
  await t.db.delete(users).where(eq(users.id, real!.id));
});

test("only Orbit's review email's code puts the room back", async () => {
  await removeAsha();
  await askCode("someone@example.com");
  await askCode(LAUNCH);
  assert.ok((await asha()).removedAt);
  await askCode(ORBIT);
  assert.equal((await asha()).removedAt, null);
});

test("a seed already holding the lock means this one skips, without an error", async () => {
  await removeAsha();
  const other = postgres(t.url, { max: 1, onnotice: () => {} });
  try {
    await other.begin(async (q) => {
      await q`select pg_advisory_xact_lock(${REVIEW_LOCK})`;
      await seedDemoRoom(t.db, t.now());
    });
  } finally {
    await other.end();
  }
  assert.ok((await asha()).removedAt);
  await seedReview(t.db, review, t.now()); // seedReview's own lock lets its nested call in
  assert.equal((await asha()).removedAt, null);
});

test("never listed, and out of people counts and analytics", async () => {
  // Seeded as if it were three days from now, so only the private host keeps it out of the lists.
  await seedDemoRoom(t.db, t.now() + 3 * DAY);
  const e = await demo();
  assert.ok(e.endsAt!.getTime() > t.now());
  const disc = (await t.call("GET", "/public/discover")).body;
  assert.equal([...disc.near, ...disc.elsewhere].length, 0);
  for (const q of ["coffee", "demo", "meetup"]) {
    const s = (await t.call("GET", `/public/search?q=${q}`)).body;
    assert.equal(s.events.length, 0, q);
    assert.equal(s.hosts.length, 0, q);
  }
  const [h] = await t.db.select().from(hosts).where(eq(hosts.id, e.hostId));
  assert.equal((await t.call("GET", `/public/hosts/${h!.slug}`)).status, 404);
  await seedDemoRoom(t.db, t.now());

  // Only review accounts here: no real person, booking or check-in counted.
  assert.equal((await t.db.select({ n: count() }).from(users).where(realPerson))[0]!.n, 0);
  assert.equal((await t.db.select({ n: count() }).from(users).where(sql`review like 'guest%'`))[0]!.n, 5);
  assert.equal((await bookingDays(t.db, t.now())).week, 0);
  assert.equal((await checkInCounts(t.db, t.now())).events, 0);
});

test("sign-in works when the room can't be put back, and the room survives Delete account", async () => {
  await t.db.execute(sql`create or replace function test_no_room() returns trigger language plpgsql as $$ begin raise exception 'no rooms'; end $$`);
  await t.db.execute(sql`create trigger test_no_room before update on room_members for each row execute function test_no_room()`);
  await seedReview(t.db, review, t.now()); // the rest of the seed still lands
  await signIn();
  await t.db.execute(sql`drop trigger test_no_room on room_members`);
  assert.deepEqual(logged, Array(2).fill("[review] the demo room couldn't be put back (P0001)")); // no email or code in it

  const access = await signIn();
  assert.equal((await t.call("POST", "/me/deletion", {}, access)).status, 200);
  assert.equal((await room(await signIn())).members.length, 5);
});

// Owner, 27 Dec 2026: HQ showed the review accounts and the demo room among the real ones.
test("HQ's lists and Dashboard leave review accounts and the demo room out; a search still finds them", async () => {
  await seedDemoRoom(t.db, t.now());
  t.tick(60_000);
  await t.call("POST", "/auth/code", { to: "9812345670" });
  const v = await t.call("POST", "/auth/code/verify", { to: "9812345670", code: t.lastCode("+919812345670"), device });
  const s = (await t.call("POST", "/auth/signup", { signup: v.body.signup, name: "Riya Kapoor", dob: "2000-05-01", device })).body;
  await t.db.update(users).set({ platformOwner: true }).where(eq(users.id, s.me.id));
  const get = async (path: string) => {
    const r = await t.call("GET", `/galaxy/${path}`, undefined, s.access);
    assert.equal(r.status, 200, `${path}: ${JSON.stringify(r.body)}`);
    return r.body;
  };
  // One real venue, with a real event and a booking on it, beside the three review hosts.
  const at = new Date(t.now());
  const [h] = await t.db.insert(hosts).values({ name: "Real Courts", slug: "real-courts", kind: "venue", city: "Pune", ownerId: s.me.id, createdBy: s.me.id, createdAt: at, updatedAt: at }).returning();
  await t.db.insert(teamRoles).values({ hostId: h!.id, userId: s.me.id, contact: "+919812345670", role: "admin", addedBy: s.me.id, addedAt: at, startedAt: at });
  const [e] = await t.db.insert(events).values({ hostId: h!.id, slug: "real-night", title: "Real Night", category: "meetups", status: "published", startsAt: at, endsAt: new Date(t.now() + DAY), createdBy: s.me.id, createdAt: at, updatedAt: at }).returning();
  const [tier] = await t.db.insert(ticketTypes).values({ eventId: e!.id, name: "Free", pricePaise: 0, createdAt: at, updatedAt: at }).returning();
  await t.db.insert(bookings).values({ userId: s.me.id, eventId: e!.id, ticketTypeId: tier!.id, quantity: 1, ...tokens(), createdAt: at });

  // On the review hosts, what a reviewer could leave: a draft, a follower, a held slot and a slot alert; one of each slot thing is real too.
  const demoHost = (await demo()).hostId;
  await t.db.insert(events).values({ hostId: demoHost, slug: "demo-draft", title: "Demo draft", category: "meetups", status: "draft", createdBy: s.me.id, createdAt: at, updatedAt: at });
  await t.db.insert(follows).values({ userId: s.me.id, hostId: demoHost, createdAt: at });
  const [theirs] = await t.db.select().from(stations);
  await t.db.insert(venues).values({ hostId: h!.id, address: "1 Real Road", area: "Baner", lat: 18.56, lng: 73.78, deskPhone: "+919812345670", week: Array(7).fill([9, 23]), createdAt: at, updatedAt: at });
  const [ours] = await t.db.insert(stations).values({ hostId: h!.id, name: "Court", unit: "court", tile: "sports", count: 1, whole: true, step: 60, pricePaise: 10000, createdAt: at, updatedAt: at }).returning();
  const slot = { startsAt: new Date(t.now() + DAY), endsAt: new Date(t.now() + DAY + 3_600_000), count: 1, userId: s.me.id, createdAt: at };
  for (const stationId of [theirs!.id, ours!.id]) {
    await t.db.insert(stationClaims).values({ ...slot, stationId, kind: "booking", status: "held", holdEndsAt: new Date(t.now() + 600_000), createdBy: s.me.id });
    await t.db.insert(slotAlerts).values({ ...slot, stationId });
  }

  const names = <T,>(list: T[], name: (x: T) => string) => list.map(name);
  assert.deepEqual(names((await get("hosts")) as { name: string }[], (x) => x.name), ["Real Courts"]);
  const ev = await get("events");
  assert.deepEqual([ev.total, ...names(ev.events as { title: string }[], (x) => x.title)], [1, "Real Night"]);
  const people = await get("people");
  assert.deepEqual([people.total, ...names(people.people as { name: string }[], (x) => x.name)], [1, "Riya Kapoor"]);
  const teams = await get("teams");
  assert.deepEqual([teams.total, ...names(teams.seats as { host: string }[], (x) => x.host)], [1, "Real Courts"]);
  const doors = await get("check-in");
  assert.deepEqual([doors.total, ...names(doors.events as { title: string }[], (x) => x.title)], [1, "Real Night"]);
  assert.deepEqual(names((await get("venues")).venues as { host: { name: string } }[], (x) => x.host.name), ["Real Courts"]);
  assert.deepEqual(names((await get("bookings")) as { eventTitle: string }[], (x) => x.eventTitle), ["Real Night"]);
  const fees = await get("money/fees?q=");
  assert.deepEqual([fees.total, ...names(fees.hosts as { name: string }[], (x) => x.name)], [1, "Real Courts"]);
  const slots = await get("slot-holds");
  assert.deepEqual([slots.holds, slots.alerts].map((l) => names(l as { venue: string }[], (x) => x.venue)), [["Real Courts"], ["Real Courts"]]);
  assert.equal(await audienceCount(t.db, { all: true }), 4); // the real person and the three reviewers, no demo guests
  assert.deepEqual((await get("rooms")).rooms, []); // the demo room was the only one
  const dash = await get("dashboard");
  assert.equal(dash.hosts.total, 1);
  assert.equal(dash.events.drafts, 0);
  assert.equal(dash.hosts.follows, 0);

  // Found by name, so staff can still open or suspend one.
  assert.ok((await get("hosts?q=Demo Meetups")).length);
  assert.ok((await get("events?q=Coffee")).total);
  assert.ok((await get("people?q=App Review")).length);
  assert.ok((await get(`events?host=${(await demo()).hostId}`)).total);
  assert.equal((await get(`bookings?event=${(await demo()).id}`)).length, 6);
});
