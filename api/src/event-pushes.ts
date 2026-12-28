import { and, eq, gt, inArray, isNotNull, isNull, lt, lte, notExists, or, sql, type SQLWrapper } from "drizzle-orm";
import { hiddenFrom, oldEnough } from "@orbit/contract";
import { istDay } from "./activity.ts";
import type { User } from "./auth/sessions.ts";
import type { Db } from "./db/index.ts";
import { bookings, events, follows, hosts, inboxItems, notificationPrefs, saves, stationClaims, stations, teamRoles, users, venues } from "./db/schema.ts";
import { cards, counts, distance, listed, openable, sameCity } from "./events/public.ts";
import { salesNow } from "./events/rules.ts";
import { type Notify, pgCode } from "./http.ts";
import { quietUntil, settingsFor } from "./notifications.ts";
import { forPush } from "./picks/rules.ts";
import { candidates, scoring } from "./picks/routes.ts";
import { indiaMidnight } from "./slots/rules.ts";

// Two pushes about events someone holds no ticket for (APP21): booking opened on one they saved, and the one near-you push
// a day. Both are minute ticks (server.ts), keyed, so a second box or a second run tells nobody twice. The person's
// switches, caps and quiet hours are notify's.

type Tick = { db: Db; notify: Notify; now: () => number };

const DAY = 86_400_000;
const HOUR = 3_600_000;
const AT = 18; // o'clock, India time
const AHEAD = 14 * DAY;
const NEAR_KM = 10;
const CITY_KM = 100; // further off is another city: where they lived before says nothing of this one

// On the event's team: its host's owner, or anyone with a seat on the host or on this event.
const onTeam = (userId: SQLWrapper) =>
  sql`(${hosts.ownerId} = ${userId} or exists (select 1 from ${teamRoles} r where r.host_id = ${events.hostId} and r.user_id = ${userId}
    and r.ended_at is null and (r.event_id is null or r.event_id = ${events.id})))`;
// An account that hears of events: not suspended, deleted or waiting to be.
const active = (at: Date) => and(counts(at.toISOString()), isNull(users.deletionRequestedAt));

/**
 * "Booking is open" to each person who saved an event before there was anything to buy, once there is: once ever, keyed by
 * the event. The save says it waits (saves.waits), so however the host opened it is the same, and nobody who could have
 * booked when they saved it hears. Not in quiet hours, whatever their switch: at 07:00, those still saved and on sale.
 * Someone it isn't for by then (a ticket, their own event, too young) stops waiting too.
 */
export async function sendSavedOpens({ db, notify, now }: Tick) {
  const at = new Date(now());
  if (quietUntil(at.getTime())) return;
  const over = db.select({ id: events.id }).from(events).where(or(eq(events.status, "cancelled"), lte(events.startsAt, at)));
  await db.update(saves).set({ waits: false }).where(and(saves.waits, inArray(saves.eventId, over)));
  const waiting = db.select({ id: saves.eventId }).from(saves).where(sql`${saves.waits}`);
  const on = await cards(db, { where: and(eq(events.status, "published"), openable, inArray(events.id, waiting)), order: [] });
  for (const e of on) {
    if (salesNow(e.tiers, at.getTime()) !== "free") continue;
    const people = await db.select({ id: saves.userId }).from(saves).where(and(eq(saves.eventId, e.id), sql`${saves.waits}`));
    for (const { id } of people) {
      try {
        await db.transaction(async (tx) => {
          // The person first, as saving, booking (mine) and a deletion do, so none waits on another in a circle; then only one
          // box's update takes it. Whether it's for them is read under that hold: they may have booked while others were told.
          await tx.select({ id: users.id }).from(users).where(eq(users.id, id)).for("no key update");
          const [was] = await tx.update(saves).set({ waits: false }).where(and(eq(saves.userId, id), eq(saves.eventId, e.id), sql`${saves.waits}`)).returning({ id: saves.eventId });
          if (!was) return;
          const [p] = await tx
            .select({
              dob: users.dob,
              for: sql<boolean>`(${active(at)} and not ${onTeam(users.id)}
                and not exists (select 1 from ${bookings} b where b.user_id = ${users.id} and b.event_id = ${events.id} and b.status = 'confirmed'))`,
            })
            .from(users)
            .innerJoin(events, eq(events.id, e.id))
            .innerJoin(hosts, eq(hosts.id, events.hostId))
            .where(eq(users.id, id));
          if (!p?.for || hiddenFrom(e, p, at.getTime()) || (e.minAge && p.dob && !oldEnough(p.dob, e.minAge, at.getTime()))) return;
          await notify({ to: { userId: id }, kind: "savedEventOpens", key: e.id, data: { eventId: e.id, title: e.title, hostName: e.host.name } }, tx);
        });
      } catch (err) {
        console.error(`[saved] one not told (${pgCode(err) ?? "error"})`);
      }
    }
  }
}

/**
 * The near-you push (Recommendations flow, decision 10): between 18:00 and 19:00 India time, each person with some history
 * hears of at most one event first published in their city in the 24 hours before 18:00, and only if it's among their top 5
 * there and fits them (picks/rules.ts forPush). True once it has run for the day. Nothing is logged of who or why.
 * ponytail: people one at a time, each reading their city's list again; share a city's list between them, or run it from a
 * queue, when a run nears an hour.
 */
export async function sendNearYou({ db, notify, now, picks }: Tick & { picks: boolean }): Promise<boolean> {
  const at = new Date(now());
  const six = indiaMidnight(at.getTime()) + AT * HOUR;
  if (!picks || at.getTime() < six || at.getTime() >= six + HOUR) return false;
  const fresh = await freshIn(db, at, six);
  if (!fresh.length) return true;
  const day = istDay(at.getTime());
  const cities = [...new Set(fresh.map((e) => e.place!.city.toLowerCase()))];
  const people = await db
    .select({ id: users.id, city: users.city, prefs: notificationPrefs })
    .from(users)
    .leftJoin(notificationPrefs, eq(notificationPrefs.userId, users.id))
    .where(
      and(
        inArray(sql`lower(${users.city})`, cities), users.personalise, isNull(users.review), active(at),
        notExists(db.select({ one: sql`1` }).from(inboxItems).where(and(eq(inboxItems.userId, users.id), sql`${inboxItems.dedupeKey} = 'nearYou:' || ${users.id} || ':' || ${day}`))),
      ),
    );
  for (const { id: who, city, prefs } of people) {
    if (!settingsFor(prefs ?? undefined, city).switches["push.near"]) continue;
    try {
      // As they are now: a long run may reach them after Don't personalise or a deletion.
      const [u] = await db.select().from(users).where(and(eq(users.id, who), users.personalise, active(at)));
      if (!u?.city) continue;
      const may = await mayHear(db, u, fresh.filter((e) => e.place!.city.toLowerCase() === u.city!.toLowerCase()).map((e) => e.id));
      if (!may.size) continue;
      const list = await candidates(db, u, sameCity(events.city, u.city!), {}, at.getTime(), AHEAD / DAY);
      const by = await scoring(db, u, list, at.getTime());
      const id = by && forPush(by.scored, by.p, at.getTime(), may)?.id;
      const e = id && list.find((x) => x.id === id);
      if (e) await notify({ to: { userId: u.id }, kind: "nearYou", key: day, data: { eventId: e.id, title: e.title, area: e.place!.area, startsAt: e.startsAt } });
    } catch (err) {
      console.error(`[near] one not worked out (${pgCode(err) ?? "error"})`);
    }
  }
  return true;
}

// The events up for it today: first published in the 24 hours to 18:00, by a verified host, at a place, starting in the
// next 14 days, with seats to sell now or later. Of a series, the next date, and only from its first publish.
const freshIn = async (db: Db, at: Date, six: number) => {
  const w = { from: at, to: new Date(at.getTime() + AHEAD), starts: true };
  const list = await cards(db, {
    where: and(
      listed(at, w), gt(events.startsAt, w.from), lt(events.startsAt, w.to), isNotNull(hosts.verifiedAt), isNotNull(events.venue),
      gt(events.publishedAt, new Date(six - DAY)), lte(events.publishedAt, new Date(six)),
      sql`not exists (select 1 from events s where s.series_id = ${events.seriesId} and s.published_at < ${events.publishedAt})`,
    ),
    order: [],
  });
  return list.filter((e) => ["free", "later"].includes(salesNow(e.tiers, at.getTime())));
};

// Which of these this person may be told of: not saved, not by a host they follow (that push is the follow's), not their
// own team's, and within 10 km of somewhere they've booked, played or saved since they last started again. With no such
// place in this city, or no point on the event, their city is near enough. What candidates() leaves out isn't asked again here.
const mayHear = async (db: Db, u: User, ids: string[]) => {
  const since = sql`${(u.picksSince ?? new Date(0)).toISOString()}::timestamptz`;
  const been = sql`(select e.lat, e.lng from ${bookings} b join events e on e.id = b.event_id where b.user_id = ${u.id} and b.created_at >= ${since}
    union select e.lat, e.lng from ${saves} s join events e on e.id = s.event_id where s.user_id = ${u.id} and s.saved_at >= ${since}
    union select v.lat, v.lng from ${stationClaims} c join ${stations} st on st.id = c.station_id join ${venues} v on v.host_id = st.host_id
      where c.user_id = ${u.id} and c.kind = 'booking' and c.qr is not null and c.created_at >= ${since})`;
  const km = distance({ lat: sql`p.lat`, lng: sql`p.lng` });
  const rows = await db
    .select({ id: events.id })
    .from(events)
    .innerJoin(hosts, eq(hosts.id, events.hostId))
    .where(
      and(
        inArray(events.id, ids), sql`not ${onTeam(sql`${u.id}::uuid`)}`,
        notExists(db.select({ one: sql`1` }).from(saves).where(and(eq(saves.userId, u.id), eq(saves.eventId, events.id)))),
        notExists(db.select({ one: sql`1` }).from(follows).where(and(eq(follows.userId, u.id), eq(follows.hostId, events.hostId)))),
        sql`(${events.lat} is null or not exists (select 1 from ${been} p where p.lat is not null and ${km} <= ${CITY_KM}) or exists (select 1 from ${been} p where p.lat is not null and ${km} <= ${NEAR_KM}))`,
      ),
    );
  return new Set(rows.map((r) => r.id));
};
