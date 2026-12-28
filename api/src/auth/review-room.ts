import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { Db } from "../db/index.ts";
import { bookings, events, eventSlugs, hosts, roomAsks, roomMembers, ticketTypes, userBlocks, users } from "../db/schema.ts";
import { istDay } from "../activity.ts";
import { tokens } from "../bookings.ts";
import type { Tx } from "../http.ts";
import { startHost } from "../roles/routes.ts";
import { slugFor } from "../slugs.ts";
import { seedDemoEvents } from "./review-events.ts";
import { REVIEW_LOCK } from "./review.ts";

// Orbit's App Review account's demo room (Apple 2.1(a) and 1.2, 10 Dec 2026: "demo account has populated users"; they
// must see, report and block people). People only meet in an inRoom (rooms.ts), so the reviewer holds a checked-in
// ticket to a meetup that ended yesterday, its room open for the week after, already joined, with five made-up guests
// in it: Home's Thanks for coming › See who was there opens it.
// The guests are accounts marked users.review guest1–5, so every review rule holds for them: out of analytics, tagged
// in HQ, never deleted. No email, and a +91 0… phone nobody can type (review.ts reviewPhone), so nobody signs in as one.
// The host is guest1's (so the reviewer owns nothing and Delete account isn't blocked) and private, so its event is
// link-only: never in discover, search or a host page. Reports the reviewer makes reach the real staff queue.
// Put back at every API start (seedReview) and whenever a code goes to the reviewer (POST /auth/code, under its send
// limits): yesterday's dates, every card up, no asks, no blocks between the reviewer and a guest, no bars or
// suspensions on the guests and no room bar on the reviewer. Staff suspending the review login itself keeps it
// suspended. Direct writes, so nobody is notified. Under the review seeds' lock, only if it's free: a seed already
// running does the same work, so this one skips rather than parking a pool connection on the lock.

const DAY = 86_400_000;
const MIN = 60_000;
const DOB = "1990-01-01";
const TITLE = "Coffee Meetup (demo)";
const OFF = { tomorrow: false, startingSoon: false, thanks: false }; // no reminders to anyone as the dates move
// Each guest's name and card line; guest1 hosts.
const GUESTS = [
  ["Asha (demo)", "Here for the music"],
  ["Ravi (demo)", "First meetup"],
  ["Meera (demo)", "Into books and long walks"],
  ["Kiran (demo)", "New in town, say hi"],
  ["Sana (demo)", "Came with friends"],
] as const;
const MINE = "Just looking around";
// +91 00000 001NN: as review.ts's reviewPhone, a number nobody holds or can type.
const phoneOf = (n: number) => `+9100000001${String(n).padStart(2, "0")}`;

// The callers' catch: Postgres's code only, as server.ts logs a failed seed (its message quotes values).
export const roomFailed = (e: unknown) =>
  console.error(`[review] the demo room couldn't be put back (${(e as { cause?: { code?: string } }).cause?.code ?? "no code"})`);

export async function seedDemoRoom(db: Db | Tx, now = Date.now()) {
  const at = new Date(now);
  await db.transaction(async (tx) => {
    // Re-entrant: seedReview's transaction already holds it, so its nested call gets it.
    const [lock] = (await tx.execute(sql`select pg_try_advisory_xact_lock(${REVIEW_LOCK}) as ok`)) as unknown as { ok: boolean }[];
    if (!lock?.ok) return;
    const [me] = await tx.select().from(users).where(eq(users.review, "orbit"));
    if (!me) return;

    const guests: (typeof users.$inferSelect)[] = [];
    for (const [i, [name]] of GUESTS.entries()) {
      const review = `guest${i + 1}` as `guest${1 | 2 | 3 | 4 | 5}`, phone = phoneOf(i + 1);
      const [g] = await tx
        .insert(users)
        .values({ review, name, phone, phoneVerifiedAt: at, dob: DOB, createdAt: at, updatedAt: at })
        .onConflictDoUpdate({ target: users.review, set: { name, phone, updatedAt: at } })
        .returning();
      guests.push(g!);
    }
    const owner = guests[0]!;

    // Not archived, as seedReview picks; live and private whatever staff or anyone did to it.
    let [host] = await tx.select().from(hosts).where(and(eq(hosts.ownerId, owner.id), ne(hosts.status, "archived"))).orderBy(hosts.createdAt).limit(1);
    host ??= await startHost(tx, { name: "Demo Meetups", kind: "other", city: "Hyderabad", about: "A demo host for App Store review. Not a real host." }, owner, at);
    await tx.update(hosts).set({ status: "live", visibility: "private", suspendedWith: null, suspendReason: null, liftTo: null, updatedAt: at }).where(eq(hosts.id, host.id));

    // Yesterday 10 AM to noon, India time: always over, so Thanks for coming shows, and the room is open (ROOM_OPEN_DAYS
    // after the end).
    const yesterday = istDay(now - DAY);
    const startsAt = new Date(`${yesterday}T10:00:00+05:30`), endsAt = new Date(`${yesterday}T12:00:00+05:30`);
    const set = { status: "published", visibility: "link", category: "meetups", inRoom: true, startsAt, endsAt, autoMessages: OFF, cancelledAt: null, cancelledBy: null, cancelledAs: null, cancelChargePaise: 0, cancelReason: null, updatedAt: at } as const;
    let [event] = await tx.select({ id: events.id }).from(events).where(eq(events.hostId, host.id)).orderBy(events.createdAt).limit(1);
    if (event) await tx.update(events).set(set).where(eq(events.id, event.id));
    else {
      const [e] = await tx
        .insert(events)
        .values({
          ...set, hostId: host.id, slug: slugFor(TITLE, "event"), title: TITLE, about: "A demo meetup for App Store review. Not a real event.",
          venue: "Demo cafe", address: "Demo venue, not a real place", area: "Demo", city: "Hyderabad", createdBy: owner.id,
          publishedAt: new Date(now - 30 * DAY), createdAt: at, // a month back: never "published this week" on the Dashboard
        })
        .returning({ id: events.id, slug: events.slug });
      await tx.insert(eventSlugs).values({ slug: e!.slug, eventId: e!.id, createdAt: at });
      event = e;
    }
    const eventId = event!.id;
    let [tier] = await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(eq(ticketTypes.eventId, eventId)).limit(1);
    tier ??= (await tx.insert(ticketTypes).values({ eventId, name: "Free", pricePaise: 0, createdAt: at, updatedAt: at }).returning({ id: ticketTypes.id }))[0]!;

    // A confirmed ticket, let in at the start, and a card up, for each of the six.
    const six = [me, ...guests];
    for (const [i, u] of six.entries()) {
      const live = and(eq(bookings.userId, u.id), eq(bookings.ticketTypeId, tier.id), eq(bookings.status, "confirmed"));
      const [had] = await tx.update(bookings).set({ admitted: 1, checkedInAt: startsAt }).where(live).returning({ id: bookings.id });
      if (!had) await tx.insert(bookings).values({ userId: u.id, eventId, ticketTypeId: tier.id, quantity: 1, ...tokens(), admitted: 1, checkedInAt: startsAt, createdAt: at });
      const card = { line: i ? GUESTS[i - 1]![1] : MINE, reach: [{ label: "Phone", value: u.phone ?? "Not given" }] };
      await tx
        .insert(roomMembers)
        .values({ eventId, userId: u.id, ...card, joinedAt: new Date(startsAt.getTime() + i * MIN) })
        .onConflictDoUpdate({ target: [roomMembers.eventId, roomMembers.userId], set: { ...card, leftAt: null, removedAt: null, removedBy: null } });
    }
    await tx.delete(roomAsks).where(eq(roomAsks.eventId, eventId));
    const ids = guests.map((g) => g.id);
    await tx
      .delete(userBlocks)
      .where(or(and(eq(userBlocks.blockerId, me.id), inArray(userBlocks.blockedId, ids)), and(eq(userBlocks.blockedId, me.id), inArray(userBlocks.blockerId, ids))));
    await tx.update(users).set({ inRoomBarredAt: null, inRoomBarredBy: null, suspendedAt: null, suspendedUntil: null, suspensionReason: null }).where(inArray(users.id, ids));
    // The reviewer's room bar only: a staff suspension of the review login stands.
    await tx.update(users).set({ inRoomBarredAt: null, inRoomBarredBy: null }).where(eq(users.id, me.id));
    // And what Home and Search show this account, in a savepoint: one that fails is logged and the room still stands.
    await tx.transaction((sp) => seedDemoEvents(sp, me, guests, now)).catch((e: unknown) =>
      console.error(`[review] the demo events couldn't be put back (${(e as { cause?: { code?: string } }).cause?.code ?? "no code"})`));
  });
}
