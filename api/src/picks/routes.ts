import { createHmac } from "node:crypto";
import { and, asc, count, desc, eq, exists, gt, gte, inArray, isNotNull, lt, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { type EventCard, type HostCard, hiddenFrom, MIN_PICKS, PickOpened, type Picks, type PicksSettings, PicksWhere, SetPicks } from "@orbit/contract";
import { istDay } from "../activity.ts";
import type { Store } from "../auth/store.ts";
import type { User } from "../auth/sessions.ts";
import type { Db } from "../db/index.ts";
import {
  bookings, coBookings, eventActs, eventLoves, eventPeople, events, eventWaitlist, follows, hiddenHosts, hosts, notForMe, persons, pickLog, saves, stationClaims, stations, ticketTypes, users,
} from "../db/schema.ts";
import { seesDemo } from "../auth/review.ts";
import { cards, listed, nearTo, openable, visible } from "../events/public.ts";
import { salesNow } from "../events/rules.ts";
import { fail, invalid, isUuid, parse, pgCode, signedIn, type Env, type Tx } from "../http.ts";
import { mine } from "../saves.ts";
import { type Candidate, categoryKey, hostKey, keysOf, NEW, newTo, type Picked, type Profile, rank, scorer } from "./rules.ts";

// For you this week (Recommendations flow, APP20): the events near someone in the next 7 days, in their own order. There's
// no profile kept: it's worked out from their bookings, saves, loves and follows each time an order is made, so undoing one
// undoes its points. An order holds for an hour. Off until PICKS is on (server.ts).
// Private: no host or staff route reads any of this, and a place, a reason or what someone likes is never logged.
// ponytail: no rate limits here; they join the other writes when the API gets its per-account limits.

type Deps = { db: Db; store: Store; secret: string; now?: () => number; picks?: boolean };
type Slot = Pick<Picked, "id" | "fresh">;
type Place = { lat?: number; lng?: number; city?: string };

const DAY = 86_400_000;
const HOLD = 3_600_000;
const READ = 200; // ponytail: the soonest 200 near them; score in SQL when a week near someone, or a city's two, holds more
const MAX_HIDDEN = 1_000;
const KEPT = 90 * DAY;

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const full = (c: Context) => fail(c, 409, "full", "You've hidden as many as you can. Show some again first.");
const NONE = { ranked: false, picks: [], hidden: { events: [], hosts: [] } };

/** Where a person's order is kept: one each, so a reset or a deletion drops it whatever place it was for. */
export const orderKey = (userId: string) => `picks:${userId}`;
/** Their lists and what they were shown (auth/deletion.ts). */
export async function dropPicks(tx: Tx, userId: string) {
  await tx.delete(notForMe).where(eq(notForMe.userId, userId));
  await tx.delete(hiddenHosts).where(eq(hiddenHosts.userId, userId));
  await tx.delete(pickLog).where(eq(pickLog.userId, userId));
}

// An event they said Not for me to, or another date of its series. Their few rows are read once, not for every event; a
// lone event has no series, and null is in nothing.
const saidNo = (userId: string) =>
  sql`(${events.id} in (select n.event_id from ${notForMe} n where n.user_id = ${userId}) or coalesce(${events.seriesId} in
    (select e.series_id from ${notForMe} n join ${events} e on e.id = n.event_id where n.user_id = ${userId} and e.series_id is not null), false))`;
const ms = (d: Date | null) => d?.getTime() ?? 0;

// The events that may show, soonest first: Home's near list, starting in the next 7 days (14 for the near-you push,
// event-pushes.ts), less what they hold a ticket for, wait for or hid, 21+ under 21, and closed sales.
export async function candidates(db: Db, u: User, near: SQL, at: Place, now: number, days = 7): Promise<EventCard[]> {
  const w = { from: new Date(now), to: new Date(now + days * DAY), starts: true };
  const mineOn = db.select({ id: bookings.eventId }).from(bookings).where(and(eq(bookings.userId, u.id), eq(bookings.status, "confirmed")));
  const waiting = db.select({ id: eventWaitlist.eventId }).from(eventWaitlist).where(eq(eventWaitlist.userId, u.id));
  const hid = db.select({ id: hiddenHosts.hostId }).from(hiddenHosts).where(eq(hiddenHosts.userId, u.id));
  const list = await cards(db, {
    where: and(
      listed(w.from, w), gte(events.startsAt, w.from), lt(events.startsAt, w.to), near,
      notInArray(events.id, mineOn), notInArray(events.id, waiting), notInArray(events.hostId, hid), sql`not ${saidNo(u.id)}`,
    ),
    order: [asc(events.startsAt), asc(events.id)], limit: READ, at: at.lat === undefined ? null : { lat: at.lat, lng: at.lng! }, now,
  });
  return list.filter((e) => !hiddenFrom(e, u, now) && salesNow(e.tiers, now) !== "closed");
}

// What they did since they last started again.
async function profileOf(db: Db, u: User): Promise<Profile> {
  const since = u.picksSince ?? new Date(0);
  const [tickets, slots, saved, loved, followed, no] = await Promise.all([
    // Cancelled and refunded ones too: they still say what someone wanted. A seat a friend's link gave wasn't booked by them.
    db
      .select({
        hostId: events.hostId, category: events.category, at: bookings.createdAt, startsAt: events.startsAt,
        price: sql<number>`case when ${bookings.couponId} is null then ${ticketTypes.pricePaise} else 0 end`, // free by a coupon is free
        claimed: sql<boolean>`(${bookings.parentId} is not null or exists (select 1 from ${bookings} b where b.passed_to = ${bookings.id}))`,
      })
      .from(bookings)
      .innerJoin(events, eq(events.id, bookings.eventId))
      .innerJoin(ticketTypes, eq(ticketTypes.id, bookings.ticketTypeId))
      .where(and(eq(bookings.userId, u.id), gte(bookings.createdAt, since))),
    // A slot with its ticket's token was booked; a hold that lapsed never was.
    db
      .select({ hostId: stations.hostId, category: stations.tile, at: stationClaims.createdAt, startsAt: stationClaims.startsAt })
      .from(stationClaims)
      .innerJoin(stations, eq(stations.id, stationClaims.stationId))
      .where(and(eq(stationClaims.userId, u.id), eq(stationClaims.kind, "booking"), isNotNull(stationClaims.qr), gte(stationClaims.createdAt, since))),
    db.select({ category: events.category, at: saves.savedAt }).from(saves).innerJoin(events, eq(events.id, saves.eventId)).where(and(eq(saves.userId, u.id), gte(saves.savedAt, since))),
    // A refund or an undone check-in takes a love's points away, as it does its count (events/public.ts).
    db
      .select({ id: events.id, hostId: events.hostId, category: events.category, at: eventLoves.createdAt })
      .from(eventLoves)
      .innerJoin(events, eq(events.id, eventLoves.eventId))
      .where(
        and(
          eq(eventLoves.userId, u.id), gte(eventLoves.createdAt, since),
          exists(db.select({ id: bookings.id }).from(bookings).where(and(eq(bookings.userId, u.id), eq(bookings.eventId, events.id), eq(bookings.status, "confirmed"), gt(bookings.admitted, 0)))),
        ),
      ),
    db.select({ id: follows.hostId }).from(follows).where(eq(follows.userId, u.id)),
    db.select({ hostId: events.hostId, category: events.category }).from(notForMe).innerJoin(events, eq(events.id, notForMe.eventId)).where(eq(notForMe.userId, u.id)),
  ]);
  const ids = loved.map((l) => l.id);
  const acts = ids.length ? await db.select({ on: eventActs.eventId, id: eventActs.hostId }).from(eventActs).where(inArray(eventActs.eventId, ids)) : [];
  const people = ids.length ? await db.select({ on: eventPeople.eventId, id: eventPeople.personId }).from(eventPeople).where(inArray(eventPeople.eventId, ids)) : [];
  const of = (rows: { on: string; id: string }[], id: string) => rows.filter((r) => r.on === id).map((r) => r.id);
  return {
    bookings: [
      ...tickets.map(({ price, ...b }) => ({ ...b, at: ms(b.at), startsAt: ms(b.startsAt), pricePaise: b.claimed ? null : price })),
      ...slots.map((s) => ({ ...s, at: ms(s.at), startsAt: ms(s.startsAt), pricePaise: null, claimed: false })),
    ],
    saves: saved.map((s) => ({ ...s, at: ms(s.at) })),
    loves: loved.map((l) => ({ hostId: l.hostId, category: l.category, at: ms(l.at), acts: of(acts, l.id), people: of(people, l.id) })),
    follows: followed.map((f) => f.id),
    interests: u.interests ?? [],
    notForMe: no,
    co: [],
  };
}

// These events as the rules take them, with what the person did, or null with nothing to go on yet. Picked kinds alone
// aren't history.
export async function scoring(db: Db, u: User, list: EventCard[], now: number): Promise<{ scored: Candidate[]; p: Profile } | null> {
  const p = await profileOf(db, u);
  if (!p.bookings.length && !p.saves.length && !p.loves.length && !p.follows.length) return null;
  const ids = list.map((e) => e.id);
  const keys = [...keysOf(p, now)];
  const to = [...new Set(list.flatMap((e) => [hostKey(e.host.id), ...(e.category ? [categoryKey(e.category)] : [])]))];
  const [acts, people, co] = await Promise.all([
    db
      .select({ on: eventActs.eventId, id: hosts.id, name: hosts.name })
      .from(eventActs)
      .innerJoin(hosts, eq(hosts.id, eventActs.hostId))
      .where(and(inArray(eventActs.eventId, ids), visible))
      .orderBy(asc(eventActs.position)),
    db
      .select({ on: eventPeople.eventId, id: persons.id, name: persons.name })
      .from(eventPeople)
      .innerJoin(persons, eq(persons.id, eventPeople.personId))
      .where(inArray(eventPeople.eventId, ids))
      .orderBy(asc(eventPeople.position)),
    keys.length ? db.select({ from: coBookings.from, to: coBookings.to, share: coBookings.share }).from(coBookings).where(and(inArray(coBookings.from, keys), inArray(coBookings.to, to))) : [],
  ]);
  const scored = list.map((e): Candidate => ({
    id: e.id, hostId: e.host.id, hostName: e.host.name, category: e.category, startsAt: Date.parse(e.startsAt), km: e.distanceKm, pricePaise: e.pricePaise,
    soldOut: salesNow(e.tiers, now) === "full", acts: acts.filter((a) => a.on === e.id), people: people.filter((x) => x.on === e.id),
  }));
  return { scored, p: { ...p, co } };
}

// What was shown, once a day each. The person's row is held shared, so nothing is written after Don't personalise or a
// deletion emptied it. False when they have: the order just kept goes too. Never fails the read, and only Postgres's code
// is logged.
async function logShown(db: Db, u: User, order: Picked[], now: number): Promise<boolean> {
  try {
    return await db.transaction(async (tx) => {
      const [still] = await tx.select({ personalise: users.personalise, leaving: users.deletionRequestedAt, gone: users.deletedAt }).from(users).where(eq(users.id, u.id)).for("share");
      if (!still?.personalise || still.leaving || still.gone) return false;
      await tx
        .insert(pickLog)
        .values(order.map((o, i) => ({ userId: u.id, eventId: o.id, day: istDay(now), position: i + 1, why: o.kind, fresh: o.fresh, shownAt: new Date(now) })))
        .onConflictDoNothing();
      return true;
    });
  } catch (e) {
    console.error(`[picks] not logged (${pgCode(e) ?? "error"})`);
    return true;
  }
}

export function picksRoutes({ db, store, secret, now = Date.now, picks: on = false }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);
  const cap = bodyLimit({ maxSize: 1024, onError: (c) => invalid(c) });
  const at = () => new Date(now());
  // Every write holds the person's row (saves.ts's mine), so it can't land after a deletion's scrub, nor two pass a cap.
  const held = <R,>(c: Context<Env>, run: (tx: Tx) => Promise<R>) => mine(db, c, c.var.user.id, run);

  // POST /me/picks {lat, lng, city}: their order near there, or the profile's city with no place given.
  app.post("/me/picks", cap, auth, async (c) => {
    c.header("cache-control", "no-store");
    if (!on || seesDemo(c.var.user)) return c.json({ on: false, ...NONE } satisfies Picks);
    const b = await parse(c, PicksWhere);
    if (!b || b.city?.includes("\u0000")) return invalid(c); // Postgres refuses a NUL in text
    const u = c.var.user;
    const point = b.lat !== undefined;
    const place: Place = { ...b, city: b.city ?? (point ? undefined : (u.city ?? undefined)) };
    const [no, hid] = await Promise.all([
      db.select({ id: events.id }).from(events).where(and(eq(events.status, "published"), eq(events.visibility, "public"), gt(events.endsAt, at()), saidNo(u.id))),
      db.select({ id: hiddenHosts.hostId }).from(hiddenHosts).where(eq(hiddenHosts.userId, u.id)),
    ]);
    const hidden = { events: no.map((e) => e.id), hosts: hid.map((h) => h.id) };
    const plain = () => c.json({ on: true, ranked: false, picks: [], hidden } satisfies Picks);
    const near = nearTo(point ? { lat: b.lat!, lng: b.lng! } : null, place.city);
    if (!u.personalise || !near) return plain();

    const list = await candidates(db, u, near, place, now());
    if (list.length < MIN_PICKS) return plain();
    // An order is for a place (to about a kilometre, kept only as a code) and a start: another of either makes a new one.
    // The start is in it, so one still being made when they reset is never used.
    const where = [point ? [b.lat!.toFixed(2), b.lng!.toFixed(2)] : null, place.city?.toLowerCase(), u.picksSince?.getTime()];
    const sig = createHmac("sha256", secret).update(`picks:${u.id}:${JSON.stringify(where)}`).digest("base64url");
    const kept = JSON.parse((await store.get(orderKey(u.id))) ?? "null") as { sig: string; order: Slot[] } | null;
    let order = kept?.sig === sig ? kept.order : null;
    // Read again even for a kept order: that holds its places, but a reason is never out of date (an unfollow, a refund).
    const by = await scoring(db, u, list, now());
    if (!by) return plain();
    if (!order) {
      const ranked = rank(by.scored, by.p, now(), point);
      // Only which events, in what order: a reason ("2 km from you") would say where they are or what they like.
      order = ranked.map(({ id, fresh }) => ({ id, fresh }));
      await store.set(orderKey(u.id), JSON.stringify({ sig, order }), HOLD);
      if (!(await logShown(db, u, ranked, now()))) await store.del(orderKey(u.id));
    }
    const byId = new Map(list.map((e) => [e.id, e]));
    const score = scorer(by.p, now());
    const isNew = newTo(by.p, now(), point);
    const scored = new Map(by.scored.map((x) => [x.id, x]));
    const picks = order.flatMap((o) => {
      const x = scored.get(o.id);
      if (!x) return [];
      const fresh = o.fresh && isNew(x);
      return [{ event: byId.get(o.id)!, why: fresh ? NEW : score(x).why, fresh }];
    });
    return picks.length < MIN_PICKS ? plain() : c.json({ on: true, ranked: true, picks, hidden } satisfies Picks);
  });

  // The rest is only there while it's on.
  app.use("/me/picks/*", async (c, next) => (on ? next() : nothing(c)));

  // POST /me/picks/opened {eventId}: on the latest day it was shown, the first time only.
  app.post("/me/picks/opened", cap, auth, async (c) => {
    const b = await parse(c, PickOpened);
    if (!b) return invalid(c);
    const row = and(eq(pickLog.userId, c.var.user.id), eq(pickLog.eventId, b.eventId));
    await db
      .update(pickLog)
      .set({ openedAt: at() })
      .where(and(row, sql`${pickLog.openedAt} is null`, sql`${pickLog.day} = (select max(l.day) from ${pickLog} l where l.user_id = ${c.var.user.id} and l.event_id = ${b.eventId})`));
    return c.body(null, 204);
  });

  // PUT /me/picks/events/:id: Not for me. One row does for a series, whichever date it was said on.
  app.put("/me/picks/events/:id", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const u = c.var.user.id;
    return held(c, async (tx) => {
      const [e] = await tx.select({ had: sql<boolean>`${saidNo(u)}` }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(and(eq(events.id, id), openable));
      if (!e) return nothing(c);
      if (e.had) return c.body(null, 204);
      const [n] = await tx.select({ n: count() }).from(notForMe).where(eq(notForMe.userId, u));
      if (n!.n >= MAX_HIDDEN) return full(c);
      await tx.insert(notForMe).values({ userId: u, eventId: id, at: at() });
      return c.body(null, 204);
    });
  });

  // DELETE /me/picks/events/:id: Undo, for its whole series, whatever the event's state.
  app.delete("/me/picks/events/:id", auth, async (c) => {
    const id = c.req.param("id");
    return held(c, async (tx) => {
      if (isUuid(id))
        await tx
          .delete(notForMe)
          .where(and(eq(notForMe.userId, c.var.user.id), sql`(${notForMe.eventId} = ${id} or ${notForMe.eventId} in (select x.id from ${events} x join ${events} e on e.series_id = x.series_id where e.id = ${id}))`));
      return c.body(null, 204);
    });
  });

  // PUT /me/picks/hosts/:id: Hide this host. Following them is unaffected.
  app.put("/me/picks/hosts/:id", auth, async (c) => {
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const u = c.var.user.id;
    return held(c, async (tx) => {
      const [h] = await tx.select({ id: hosts.id }).from(hosts).where(and(eq(hosts.id, id), visible));
      if (!h) return nothing(c);
      const [others] = await tx.select({ n: count() }).from(hiddenHosts).where(and(eq(hiddenHosts.userId, u), ne(hiddenHosts.hostId, id)));
      if (others!.n >= MAX_HIDDEN) return full(c);
      await tx.insert(hiddenHosts).values({ userId: u, hostId: id, at: at() }).onConflictDoNothing();
      return c.body(null, 204);
    });
  });

  app.delete("/me/picks/hosts/:id", auth, async (c) => {
    const id = c.req.param("id");
    return held(c, async (tx) => {
      if (isUuid(id)) await tx.delete(hiddenHosts).where(and(eq(hiddenHosts.userId, c.var.user.id), eq(hiddenHosts.hostId, id)));
      return c.body(null, 204);
    });
  });

  // Hosts gone private or off the air are left out, never deleted, as in GET /me/follows.
  const settings = async (tx: Db | Tx, userId: string, personalise: boolean): Promise<PicksSettings> => ({
    personalise,
    hosts: (
      await tx
        .select({ id: hosts.id, slug: hosts.slug, name: hosts.name, kind: hosts.kind, city: hosts.city, verifiedAt: hosts.verifiedAt, logo: hosts.logo })
        .from(hiddenHosts)
        .innerJoin(hosts, eq(hosts.id, hiddenHosts.hostId))
        .where(and(eq(hiddenHosts.userId, userId), visible))
        .orderBy(desc(hiddenHosts.at), asc(hosts.id))
    ).map(({ verifiedAt, ...h }): HostCard => ({ ...h, verified: !!verifiedAt })),
  });
  app.get("/me/picks/settings", auth, async (c) => c.json(await settings(db, c.var.user.id, c.var.user.personalise)));

  // PUT /me/picks/settings {personalise}: off drops what they were shown; back on starts from nothing. The same again
  // changes nothing.
  app.put("/me/picks/settings", cap, auth, async (c) => {
    const b = await parse(c, SetPicks);
    if (!b) return invalid(c);
    const u = c.var.user.id;
    const done = await held(c, async (tx) => {
      const [changed] = await tx
        .update(users)
        .set({ personalise: b.personalise, ...(b.personalise && { picksSince: at() }), updatedAt: at() })
        .where(and(eq(users.id, u), ne(users.personalise, b.personalise)))
        .returning({ id: users.id });
      if (changed && !b.personalise) await tx.delete(pickLog).where(eq(pickLog.userId, u));
      return settings(tx, u, b.personalise);
    });
    if (done instanceof Response) return done;
    if (!b.personalise) await store.del(orderKey(u)); // turned back on, picksSince moved, so no old order matches
    return c.json(done);
  });

  // POST /me/picks/reset: what they did until now stops counting. Follows, picked kinds and what they hid stay.
  app.post("/me/picks/reset", auth, async (c) => {
    const u = c.var.user.id;
    const done = await held(c, (tx) => tx.update(users).set({ picksSince: at(), updatedAt: at() }).where(eq(users.id, u)));
    if (done instanceof Response) return done;
    await store.del(orderKey(u));
    return c.body(null, 204);
  });

  return app;
}

/**
 * People like them, nightly (server.ts): for each pair of hosts and categories, how many people booked one and then, at
 * another host, the other, in the last year. Only pairs with 20 people or more are kept, so nobody can be told from them.
 * Leaves out people who don't personalise, reviewers, deleted and leaving accounts, bookings from before a reset, seats a
 * friend booked, and events the public can't find: a private one says who was there.
 * ponytail: every person's bookings joined with themselves, in one query; count per host in steps if it gets slow.
 */
const TOGETHER = 20;
export async function countCoBookings(db: Db, now: number) {
  const since = new Date(now - 365 * DAY).toISOString();
  await db.transaction(async (tx) => {
    await tx.delete(coBookings);
    await tx.execute(sql`with booked as (
        select distinct b.user_id, e.host_id, e.category from ${bookings} b join ${events} e on e.id = b.event_id
          join ${hosts} h on h.id = e.host_id join ${users} u on u.id = b.user_id
        where b.created_at >= ${since}::timestamptz and e.status <> 'draft' and e.visibility = 'public' and h.visibility = 'public' and h.status = 'live'
          and b.parent_id is null and not exists (select 1 from ${bookings} x where x.passed_to = b.id) and u.personalise and u.review is null and u.deleted_at is null and u.deletion_requested_at is null
          and (u.picks_since is null or b.created_at >= u.picks_since)),
      keyed as (select user_id, host_id, 'h:' || host_id as key from booked union select user_id, host_id, 'c:' || category from booked where category is not null),
      pairs as (select a.key as from_key, b.key as to_key, count(distinct a.user_id)::int as people
        from keyed a join keyed b on b.user_id = a.user_id and b.host_id <> a.host_id and b.key <> a.key
        group by a.key, b.key having count(distinct a.user_id) >= ${TOGETHER}),
      totals as (select key, count(distinct user_id) as people from keyed group by key)
      insert into ${coBookings} (from_key, to_key, people, share)
      select p.from_key, p.to_key, p.people, p.people::float8 / t.people from pairs p join totals t on t.key = p.from_key`);
  });
}

/** Hourly (server.ts), on or not: what was shown goes after 90 days, and a Not for me 90 days after its event, or after the
 * last date of its series, which it still hides. */
export async function prunePicks(db: Db, now: number) {
  const old = new Date(now - KEPT);
  await db.delete(pickLog).where(lt(pickLog.shownAt, old));
  const over = db
    .select({ id: events.id })
    .from(events)
    .where(and(lt(events.endsAt, old), sql`not exists (select 1 from ${events} s where s.series_id = ${events.seriesId} and s.ends_at >= ${old.toISOString()}::timestamptz)`));
  await db.delete(notForMe).where(inArray(notForMe.eventId, over));
}
