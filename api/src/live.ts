import { and, eq, gt, inArray, isNull, lt, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import {
  clock, doorNow, dueNow, LIVE_STALE, LiveActivities, type LiveCard, slotCard, ticketCard, ticketLeaves,
} from "@orbit/contract";
import { NotSent } from "./auth/senders.ts";
import { doorShut } from "./checkin.ts";
import type { Db } from "./db/index.ts";
import { bookings, events, hosts, liveActivityTokens, notificationPrefs, sessions, stationClaims, stations, users } from "./db/schema.ts";
import { type Env, fail, invalid, parse, pgCode, signedIn } from "./http.ts";
import { killedFor, settingsFor } from "./notifications.ts";
import type { SendLive } from "./push.ts";
import { eventAs, teamOf } from "./roles/access.ts";
import { CREW_TOO } from "./roles/rules.ts";
import { indiaMidnight } from "./slots/rules.ts";

// iPhone Live Activities while their app is closed (API44): a ticket, a slot, an event's door and a venue's next booking
// due. The phone tells what it runs (PUT /me/live-activities), and one worker (server.ts, every 5 seconds) works out what
// each should show from the tables and pushes the ones that differ from what was last sent. So nothing that checks in,
// moves, cancels, passes on or releases knows of this: it can't be slowed or failed by it, and none can be forgotten.
// The cards are the apps' own (@orbit/contract liveActivities.ts), closed lists: never a QR, a code, an amount or a name.
// Tokens are never logged.

type Row = typeof liveActivityTokens.$inferSelect;
type Seen = Pick<Row, "kind" | "onId" | "startsAt">;
// What a row's activity should show now; null ends it. `facts`: the card less its age, to tell if it changed.
type Want = { name: string; card: object; facts: string; stale?: number; priority: 5 | 10; startsAt?: Date } | null;

const MIN = 60_000;
const HOUR = 60 * MIN;
const GAP = 15_000; // between two pushes to one activity, a retry after a failure too
const KEPT = 12 * HOUR; // iOS ends an activity at 8 hours and takes it off the lock screen by 12
const ATTRIBUTES = "LiveActivityAttributes"; // expo-widgets' ActivityKit type, with {url} and a state of {name, props: JSON text}

// `facts`: as before the start, so the start alone, which iPhone draws by itself, pushes nothing.
const plan = (card: LiveCard, now: number, facts = card): Want => ({ name: "Plan", card, facts: JSON.stringify(facts), priority: 10, ...(card.at > now && { stale: card.at }) });
const aged = (name: string, card: { old: string }, stale: number, priority: 5 | 10): Want => ({ name, card, facts: JSON.stringify({ ...card, old: "" }), stale, priority });

// Every ticket, slot, door and venue these rows are on, read at once, then what each row should show.
async function wants(db: Db, rows: readonly Seen[], now: number): Promise<(r: Seen) => Want> {
  const ids = (kind: Row["kind"]) => [...new Set(rows.filter((r) => r.kind === kind).map((r) => r.onId!))];
  const [tickets, slots, doors, venues] = [ids("ticket"), ids("slot"), ids("door"), ids("due")];
  const ofTicket = tickets.length
    ? await db
        .select({
          id: bookings.id, title: events.title, venue: events.venue, start: events.startsAt, end: events.endsAt, admitted: bookings.admitted,
          quantity: sql<number>`case when ${bookings.teamName} is null then ${bookings.quantity} else 1 end`, // a team's admits its holder alone
        })
        .from(bookings)
        .innerJoin(events, eq(events.id, bookings.eventId))
        .where(and(inArray(bookings.id, tickets), eq(bookings.status, "confirmed"), eq(events.status, "published")))
    : [];
  const ofSlot = slots.length
    ? await db
        .select({ id: stationClaims.id, venue: hosts.name, station: { name: stations.name, unit: stations.unit, whole: stations.whole }, count: stationClaims.count, start: stationClaims.startsAt, end: stationClaims.endsAt })
        .from(stationClaims)
        .innerJoin(stations, eq(stations.id, stationClaims.stationId))
        .innerJoin(hosts, eq(hosts.id, stations.hostId))
        .where(and(inArray(stationClaims.id, slots), inArray(stationClaims.status, ["paid", "checked_in"]), gt(stationClaims.endsAt, new Date(now))))
    : [];
  const ofDoor = doors.length
    ? await db
        .select({
          id: events.id, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt,
          booked: sql<number>`coalesce(sum(${bookings.quantity}), 0)::int`, in: sql<number>`coalesce(sum(${bookings.admitted}), 0)::int`,
        })
        .from(events)
        .leftJoin(bookings, and(eq(bookings.eventId, events.id), eq(bookings.status, "confirmed")))
        .where(and(inArray(events.id, doors), eq(events.status, "published")))
        .groupBy(events.id)
    : [];
  const ofVenue = venues.length
    ? await db
        .select({ hostId: stations.hostId, station: { name: stations.name, unit: stations.unit }, count: stationClaims.count, start: stationClaims.startsAt, end: stationClaims.endsAt, in: stationClaims.admitted, checkedIn: stationClaims.checkedInAt })
        .from(stationClaims)
        .innerJoin(stations, eq(stations.id, stationClaims.stationId))
        .where(
          and(
            inArray(stations.hostId, venues), isNull(stations.archivedAt), eq(stationClaims.kind, "booking"), inArray(stationClaims.status, ["paid", "checked_in"]),
            gt(stationClaims.endsAt, new Date(now)), lte(stationClaims.startsAt, new Date(now + HOUR)),
          ),
        )
        .orderBy(stationClaims.startsAt, stationClaims.id)
    : [];
  return (r) => {
    if (r.kind === "ticket") {
      const t = ofTicket.find((x) => x.id === r.onId);
      if (!t?.start || !t.end) return null;
      const [start, end, was] = [t.start.getTime(), t.end.getTime(), r.startsAt?.getTime()];
      const sameDay = was === undefined || indiaMidnight(was) === indiaMidnight(start);
      const ticket = { ...t, start, end, ...(sameDay && was !== undefined && { was }) };
      if (now >= ticketLeaves(ticket) || (!sameDay && now < start - HOUR)) return null; // over, or moved to another day
      return plan(ticketCard(ticket, now), now, ticketCard(ticket, start - 1));
    }
    if (r.kind === "slot") {
      const s = ofSlot.find((x) => x.id === r.onId);
      return s ? plan(slotCard({ ...s, start: s.start.getTime(), end: s.end.getTime() }), now) : null;
    }
    if (r.kind === "door") {
      const e = ofDoor.find((x) => x.id === r.onId);
      return e && doorShut(e, now) !== "ended" ? aged("Door", doorNow(e.title, e, now), now + LIVE_STALE, 5) : null;
    }
    const list = ofVenue.filter((c) => c.hostId === r.onId).map((c) => ({ ...c, start: c.start.getTime(), end: c.end.getTime(), checkedIn: c.checkedIn?.getTime() }));
    const due = dueNow(list, now, r.startsAt?.getTime());
    return due && { ...aged("Due", due.now, due.stale, due.now.share > 0 ? 5 : 10)!, startsAt: new Date(due.start) };
  };
}

// Whether what it's on is theirs now: their ticket or slot, or a seat at that door or venue.
async function theirs(db: Db, userId: string, kind: Row["kind"], id: string, now: number) {
  if (kind === "ticket") return !!(await db.$count(bookings, and(eq(bookings.id, id), eq(bookings.userId, userId))));
  if (kind === "slot") return !!(await db.$count(stationClaims, and(eq(stationClaims.id, id), eq(stationClaims.userId, userId), eq(stationClaims.kind, "booking"))));
  if (kind === "door") return !!(await eventAs(db, id, userId, now, CREW_TOO));
  return (await teamOf(db, id, userId))?.host.kind === "venue";
}

export function liveRoutes({ db, secret, now = Date.now }: { db: Db; secret: string; now?: () => number }) {
  const app = new Hono<Env>();

  // PUT /me/live-activities: what this sign-in's phone runs in this app now, whole. One it already told of keeps what
  // was sent to it; the rest go, and an empty list clears. A token on another sign-in's row moves here.
  app.put("/me/live-activities", signedIn(db, secret, now), async (c) => {
    const b = await parse(c, LiveActivities);
    if (!b) return invalid(c);
    const [sid, userId, at] = [c.var.sid, c.var.user.id, new Date(now())];
    for (const r of b.running) if (!(await theirs(db, userId, r.on, r.id, now()))) return fail(c, 404, "notFound", "There's nothing here.");
    const starts = new Map((await db.select({ id: bookings.id, at: events.startsAt }).from(bookings).innerJoin(events, eq(events.id, bookings.eventId)).where(inArray(bookings.id, b.running.filter((r) => r.on === "ticket").map((r) => r.id)))).map((r) => [r.id, r.at]));
    const base = { sessionId: sid, app: b.app, env: b.env, seenAt: at };
    const told = [
      ...(b.start ? [{ ...base, kind: "start" as const, onId: null, token: b.start, startsAt: null }] : []),
      ...b.running.map((r) => ({ ...base, kind: r.on, onId: r.id, token: r.token, startsAt: r.at ? new Date(r.at) : (starts.get(r.id) ?? null) })),
    ];
    // A ticket's or a slot's card is as the phone just drew it, poster and all, so it's only pushed once something
    // changes. A count may have moved since: that's sent on the next pass.
    const want = await wants(db, told, now());
    await db.transaction(async (tx) => {
      // ponytail: one lock for every phone's PUT, a few short writes each; by session and token if they ever queue.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('live_activities'))`);
      const had = await tx.select().from(liveActivityTokens).where(and(eq(liveActivityTokens.sessionId, sid), eq(liveActivityTokens.app, b.app), ne(liveActivityTokens.kind, "started")));
      const same = (r: (typeof told)[number]) => had.find((h) => h.token === r.token && h.kind === r.kind && h.onId === r.onId);
      const kept = told.flatMap((r) => same(r)?.id ?? []);
      const mine = and(eq(liveActivityTokens.sessionId, sid), eq(liveActivityTokens.app, b.app), ne(liveActivityTokens.kind, "started"));
      await tx.delete(liveActivityTokens).where(and(or(mine, inArray(liveActivityTokens.token, told.map((r) => r.token))), notInArray(liveActivityTokens.id, kept)));
      for (const r of told) {
        const was = same(r);
        if (was) await tx.update(liveActivityTokens).set({ env: r.env, seenAt: at, ...(r.kind === "due" && { startsAt: r.startsAt }) }).where(eq(liveActivityTokens.id, was.id));
        else await tx.insert(liveActivityTokens).values({ ...r, sent: r.kind === "ticket" || r.kind === "slot" ? (want(r)?.facts ?? null) : null });
        if (r.kind === "ticket") await tx.insert(liveActivityTokens).values({ ...base, kind: "started", onId: r.onId }).onConflictDoNothing(); // swiped away, it isn't started again
      }
    });
    return c.body(null, 204);
  });

  return app;
}

/**
 * One pass of the worker. Rows of sign-ins that ended go first, sender or not. Then every activity whose card isn't the
 * one last sent gets it, 15 seconds apart at least, so the last count always goes; and one that's over is ended and
 * forgotten. A row is claimed by moving its sent_at, so two boxes never both send.
 * ponytail: every running activity is read each pass; a queue written by the routes when thousands run at once.
 */
export async function runLive({ db, live, now }: { db: Db; live: SendLive | undefined; now: () => number }) {
  const at = new Date(now());
  const ended = db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, liveActivityTokens.sessionId), isNull(sessions.endedAt), gt(sessions.expiresAt, at)));
  await db.delete(liveActivityTokens).where(or(sql`not exists ${ended}`, and(ne(liveActivityTokens.kind, "start"), lt(liveActivityTokens.seenAt, new Date(at.getTime() - KEPT)))));
  if (!live) return;
  const failed: string[] = [];
  const why = (kind: string, e: unknown) => {
    const reason = e instanceof NotSent ? e.reason : (pgCode(e) ?? "error");
    if (reason !== "gone") failed.push(`${kind} ${reason}`); // the word only: never a token or the provider's text
    return reason;
  };

  const rows = await db
    .select({ r: liveActivityTokens, userId: sessions.userId })
    .from(liveActivityTokens)
    .innerJoin(sessions, eq(sessions.id, liveActivityTokens.sessionId))
    .where(notInArray(liveActivityTokens.kind, ["start", "started"]));
  const want = await wants(db, rows.map((x) => x.r), at.getTime());
  const one = async ({ r, userId }: (typeof rows)[number]) => {
    let w = want(r);
    if ((w && w.facts === r.sent) || (r.sentAt && at.getTime() - r.sentAt.getTime() < GAP)) return;
    if (w && !(await theirs(db, userId, r.kind, r.onId!, at.getTime()))) w = null; // the seat ended
    // ponytail: a crash between this and the send loses that card till the next change; an end stays to be tried again.
    const [ours] = await db
      .update(liveActivityTokens)
      .set({ sentAt: at, ...(w && { sent: w.facts, startsAt: w.startsAt ?? r.startsAt }) })
      .where(and(eq(liveActivityTokens.id, r.id), r.sentAt ? eq(liveActivityTokens.sentAt, r.sentAt) : isNull(liveActivityTokens.sentAt)))
      .returning({ id: liveActivityTokens.id });
    if (!ours) return;
    const mine = and(eq(liveActivityTokens.id, r.id), eq(liveActivityTokens.sentAt, at));
    const timestamp = Math.floor(at.getTime() / 1000); // iOS drops one older than what it has
    const name = w?.name ?? { ticket: "Plan", slot: "Plan", door: "Door", due: "Due", start: "", started: "" }[r.kind];
    try {
      await live(
        { app: r.app, env: r.env, token: r.token! },
        w
          ? { priority: w.priority, aps: { timestamp, event: "update", "content-state": { name, props: JSON.stringify(w.card) }, ...(w.stale && { "stale-date": Math.floor(w.stale / 1000) }) } }
          : { priority: 10, aps: { timestamp, event: "end", "content-state": { name, props: "{}" }, "dismissal-date": timestamp } }, // off the lock screen at once; the layouts draw {} as nothing
      );
      if (!w) await db.delete(liveActivityTokens).where(mine);
    } catch (e) {
      const reason = why(r.kind, e);
      if (reason === "gone" || (!w && (reason === "refused" || reason === "notSetUp"))) await db.delete(liveActivityTokens).where(mine);
      else if (w && reason !== "refused" && reason !== "notSetUp") await db.update(liveActivityTokens).set({ sent: r.sent, startsAt: r.startsAt }).where(mine); // again after GAP
    }
  };
  await Promise.all(rows.map((x) => one(x).catch((e) => void why(x.r.kind, e))));
  await startSoon(db, live, at, why).catch((e) => void why("start", e));
  if (failed.length) console.error(`[live] ${failed.length} not sent (${[...new Set(failed)].join(", ")})`);
}

// Push-to-start: a ticket's activity an hour before its start, on each phone with a start token and nothing running.
// - Not in the hour's first minute: an app that's open then starts its own, and says so here.
// - Once a ticket and session (the `started` mark, taken before the send and never given back: a try that timed out may
//   have landed). Another ticket's mark holds it off while that one's activity may still be up: an app shows one.
// - Never for someone already in, nor with push or reminders switched off, theirs or Galaxy's.
async function startSoon(db: Db, live: SendLive, at: Date, why: (kind: string, e: unknown) => string) {
  const now = at.getTime();
  const m = sql`${at.toISOString()}::timestamptz`;
  const due = await db
    .select({ r: liveActivityTokens, id: bookings.id, title: events.title, venue: events.venue, start: events.startsAt, end: events.endsAt, quantity: bookings.quantity, team: bookings.teamName, city: users.city, prefs: notificationPrefs })
    .from(liveActivityTokens)
    .innerJoin(sessions, eq(sessions.id, liveActivityTokens.sessionId))
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(notificationPrefs, eq(notificationPrefs.userId, users.id))
    .innerJoin(bookings, and(eq(bookings.userId, users.id), eq(bookings.status, "confirmed")))
    .innerJoin(events, eq(events.id, bookings.eventId))
    .where(
      and(
        eq(liveActivityTokens.kind, "start"), eq(events.status, "published"), gt(events.startsAt, at), lte(events.startsAt, new Date(now + 59 * MIN)),
        sql`not exists (select 1 from bookings i where i.user_id = ${users.id} and i.event_id = ${events.id} and i.status = 'confirmed' and i.admitted > 0)`,
        sql`not exists (select 1 from live_activity_tokens o where o.session_id = ${sessions.id} and o.kind in ('ticket', 'slot'))`,
        sql`not exists (select 1 from live_activity_tokens o join bookings b on b.id = o.on_id join events e on e.id = b.event_id
          where o.session_id = ${sessions.id} and o.kind = 'started' and (b.id = ${bookings.id} or (e.starts_at > ${m} - interval '30 minutes' and e.starts_at <= ${m} + interval '1 hour')))`,
      ),
    )
    .orderBy(events.startsAt, bookings.id);
  if (!due.length || (await killedFor(db, "eventStartingSoon")).has("push")) return;
  const first = new Map(due.toReversed().map((d) => [d.r.sessionId, d])); // each phone's soonest
  await Promise.all(
    [...first.values()].map(async (d) => {
      const s = settingsFor(d.prefs ?? undefined, d.city);
      if (!s.push || !s.switches["push.reminders"]) return;
      const [mark] = await db.insert(liveActivityTokens).values({ sessionId: d.r.sessionId, app: "orbit", env: d.r.env, kind: "started", onId: d.id, seenAt: at }).onConflictDoNothing().returning({ id: liveActivityTokens.id });
      if (!mark) return;
      const start = d.start!.getTime();
      const card = ticketCard({ id: d.id, title: d.title, venue: d.venue, start, end: d.end!.getTime(), quantity: d.team ? 1 : d.quantity, admitted: 0 }, now);
      try {
        await live(
          { app: "orbit", env: d.r.env, token: d.r.token! },
          {
            priority: 10,
            expires: start, // a phone that was off till then has no use for it
            aps: {
              timestamp: Math.floor(now / 1000),
              event: "start",
              "attributes-type": ATTRIBUTES,
              attributes: { url: card.link },
              "content-state": { name: "Plan", props: JSON.stringify(card) },
              "stale-date": Math.floor(start / 1000),
              "input-push-token": 1, // the activity gets a token of its own (iOS 18), which the app sends here
              // Apple wants words with every start. No sound: the Starting soon push has its own.
              alert: { title: d.title, body: `Starts ${clock(d.start!.toISOString())}, ${d.venue ?? "Online"}` },
            },
          },
        );
      } catch (e) {
        if (why("start", e) === "gone") await db.delete(liveActivityTokens).where(and(eq(liveActivityTokens.id, d.r.id), eq(liveActivityTokens.token, d.r.token!)));
      }
    }),
  );
}
