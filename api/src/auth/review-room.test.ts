import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { count, eq, sql } from "drizzle-orm";
import { testApp } from "../testkit.ts";
import { bookings, events, hosts, roomMembers, ticketTypes, userBlocks, users } from "../db/schema.ts";
import { bookingDays, checkInCounts } from "../analytics.ts";
import { realPerson, reviewFrom } from "./review.ts";
import { seedReview } from "./review-seed.ts";
import { seedDemoRoom } from "./review-room.ts";

// Orbit's App Review account's demo room (auth/review-room.ts; Apple 2.1(a) and 1.2).

const CODE = "481203";
const ORBIT = "orbit-review@example.com";
const review = reviewFrom(CODE, ORBIT)!;
const device = { name: "iPhone", client: "app" as const };
const DAY = 86_400_000;

const orig = console.error;
const logged: string[] = [];
before(() => void (console.error = (...a: unknown[]) => void logged.push(a.map(String).join(" "))));
after(() => void (console.error = orig));

let t: Awaited<ReturnType<typeof testApp>>;
before(async () => {
  t = await testApp({ codes: { openTo: new Set(), dailyCap: Infinity }, review });
  await seedReview(t.db, review, t.now());
});
after(() => t?.close());

const signIn = async () => {
  t.tick(30_000);
  assert.deepEqual((await t.call("POST", "/auth/code", { to: ORBIT })).body, { retryIn: 30 });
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

test("the reviewer is in a room with five demo guests; a block hides one until the next seed", async () => {
  const access = await signIn();
  const r = await room(access);
  assert.equal(r.state, "in");
  assert.deepEqual(r.members.map((m: { name: string }) => m.name), ["Asha (demo)", "Ravi (demo)", "Meera (demo)", "Kiran (demo)", "Sana (demo)"]);
  assert.equal(r.members[1].line, "First meetup");
  assert.ok(Date.parse(r.event.endsAt) < t.now() && t.now() < Date.parse(r.closesAt)); // ended, room still open

  assert.equal((await t.call("POST", `/me/rooms/${r.eventId}/members/${r.members[0].id}/block`, {}, access)).status, 204);
  assert.equal((await room(access)).members.length, 4);

  await seedDemoRoom(t.db, t.now());
  assert.equal((await room(access)).members.length, 5);
  assert.equal((await t.db.select().from(userBlocks)).length, 0);
});

test("seeding again makes no new rows, and the dates follow the clock", async () => {
  const before = await rows();
  await seedDemoRoom(t.db, t.now());
  t.tick(3 * DAY);
  await seedDemoRoom(t.db, t.now());
  assert.deepEqual(await rows(), before);
  const [e] = await t.db.select().from(events).where(eq(events.category, "meetups"));
  assert.equal(e!.endsAt!.getTime(), t.now() - DAY);
});

test("never listed, and out of people counts and analytics", async () => {
  // Seeded as if it were three days from now, so only the private host keeps it out of the lists.
  await seedDemoRoom(t.db, t.now() + 3 * DAY);
  const [e] = await t.db.select().from(events).where(eq(events.category, "meetups"));
  assert.ok(e!.endsAt!.getTime() > t.now());
  const disc = (await t.call("GET", "/public/discover")).body;
  assert.equal([...disc.near, ...disc.elsewhere].length, 0);
  for (const q of ["coffee", "demo", "meetup"]) {
    const s = (await t.call("GET", `/public/search?q=${q}`)).body;
    assert.equal(s.events.length, 0, q);
    assert.equal(s.hosts.length, 0, q);
  }
  const [h] = await t.db.select().from(hosts).where(eq(hosts.id, e!.hostId));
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
