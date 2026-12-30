import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { clock, doorNow, type DueBooking, dueNow, LIVE_STALE, LiveActivities, type LiveCard, slotCard, ticketCard, ticketLeaves } from "@orbit/contract";
import { NotSent } from "./auth/senders.ts";
import { doorShut } from "./checkin.ts";
import type { Db } from "./db/index.ts";
import { bookings, events, hosts, liveActivityTokens, notificationPrefs, sessions, stationClaims, stations, teamRoles, users } from "./db/schema.ts";
import { ownerOnly } from "./hosts/rules.ts";
import { type Env, invalid, parse, pgCode, signedIn } from "./http.ts";
import { killedFor, quietUntil, settingsFor } from "./notifications.ts";
import type { LivePush, SendLive } from "./push.ts";
import { eventSeatOf } from "./roles/rules.ts";
import { indiaMidnight } from "./slots/rules.ts";

// iPhone Live Activities while their app is closed (API44): a ticket, a slot, an event's door and a venue's next booking
// due. The phone tells what it runs (PUT /me/live-activities), and one worker (server.ts, every 5 seconds) works out what
// each should show from the tables and pushes the ones that differ from what was last sent. So nothing that checks in,
// moves, cancels, passes on or releases knows of this: it can't be slowed or failed by it, and none can be forgotten.
// The cards are the apps' own (@orbit/contract liveActivities.ts), closed lists: never a QR, a code, an amount or a name.
// Tokens are never logged.

type Row = typeof liveActivityTokens.$inferSelect;
type Seen = Pick<Row, "kind" | "onId" | "startsAt"> & { userId: string };
// What a row's activity should show now; null ends it. `facts`: the card less its age, to tell if it changed.
type Want = { name: string; card: object; facts: string; stale?: number; priority: 5 | 10; startsAt?: Date } | null;

const MIN = 60_000;
const HOUR = 60 * MIN;
const GAP = 15_000; // between two pushes to one activity, a retry after a failure too
const A_PASS = 50; // pushes a pass sends at most, starts too; the rest wait 5 seconds for the next
const SLICE = 5000; // ids in one read: Postgres takes 65,535 values a query
const KEPT = 12 * HOUR; // iOS ends an activity at 8 hours and takes it off the lock screen by 12
const ATTRIBUTES = "LiveActivityAttributes"; // expo-widgets' ActivityKit type, with {url} and a state of {name, props: JSON text}

// `facts`: as before the start, so the start alone, which iPhone draws by itself, pushes nothing.
const plan = (card: LiveCard, now: number, facts = card): Want => ({ name: "Plan", card, facts: JSON.stringify(facts), priority: 10, ...(card.at > now && { stale: card.at }) });
const aged = (name: string, card: { old: string }, stale: number, priority: 5 | 10): Want => ({ name, card, facts: JSON.stringify({ ...card, old: "" }), stale, priority });

// `f` over the ids a slice at a time, one read after another, so a pass or a PUT holds one connection at most.
async function sliced<T>(ids: Iterable<string>, f: (some: string[]) => Promise<T[]>) {
  const all = [...new Set(ids)];
  const out: T[] = [];
  for (let i = 0; i < all.length; i += SLICE) for (const x of await f(all.slice(i, i + SLICE))) out.push(x); // not a spread: thousands of arguments
  return out;
}
const grouped = <T>(list: readonly T[], key: (x: T) => string) => {
  const by = new Map<string, T[]>();
  for (const x of list) {
    const has = by.get(key(x));
    if (has) has.push(x);
    else by.set(key(x), [x]);
  }
  return by;
};

/**
 * What these rows are on, read at once: `theirs`, whether it's that person's (their ticket or slot, or a seat at that door
 * or venue now, by access.ts eventTeamOf's and teamOf's rules), and `want`, what its activity should show.
 * `counts` false leaves out the doors' counts and the venues' bookings, and `want` is then for tickets and slots only.
 */
async function read(db: Db, rows: readonly Seen[], now: number, counts = true) {
  const ids = (kind: Row["kind"]) => rows.flatMap((r) => (r.kind === kind ? [r.onId!] : []));
  const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
  const tickets = byId(
    await sliced(ids("ticket"), (some) =>
      db
        .select({
          id: bookings.id, userId: bookings.userId, status: bookings.status, on: events.status, title: events.title, venue: events.venue, start: events.startsAt, end: events.endsAt, admitted: bookings.admitted,
          quantity: sql<number>`case when ${bookings.teamName} is null then ${bookings.quantity} else 1 end`, // a team's admits its holder alone
        })
        .from(bookings)
        .innerJoin(events, eq(events.id, bookings.eventId))
        .where(inArray(bookings.id, some)),
    ),
  );
  const slots = byId(
    await sliced(ids("slot"), (some) =>
      db
        .select({ id: stationClaims.id, userId: stationClaims.userId, status: stationClaims.status, venue: hosts.name, station: { name: stations.name, unit: stations.unit, whole: stations.whole }, count: stationClaims.count, start: stationClaims.startsAt, end: stationClaims.endsAt })
        .from(stationClaims)
        .innerJoin(stations, eq(stations.id, stationClaims.stationId))
        .innerJoin(hosts, eq(hosts.id, stations.hostId))
        .where(and(inArray(stationClaims.id, some), eq(stationClaims.kind, "booking"))),
    ),
  );
  const host = { hostId: hosts.id, kind: hosts.kind, status: hosts.status, liftTo: hosts.liftTo, ownerId: hosts.ownerId };
  const doors = byId(
    await sliced(ids("door"), (some) =>
      db.select({ id: events.id, title: events.title, on: events.status, startsAt: events.startsAt, endsAt: events.endsAt, host }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(inArray(events.id, some)),
    ),
  );
  const venues = new Map((await sliced(ids("due"), (some) => db.select(host).from(hosts).where(inArray(hosts.id, some)))).map((h) => [h.hostId, h]));
  const seats = grouped(
    await sliced(rows.flatMap((r) => (r.kind === "door" || r.kind === "due" ? [r.userId] : [])), (some) =>
      db
        .select({ userId: teamRoles.userId, hostId: teamRoles.hostId, eventId: teamRoles.eventId, role: teamRoles.role })
        .from(teamRoles)
        .where(and(inArray(teamRoles.userId, some), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt))),
    ),
    (s) => `${s.userId} ${s.hostId}`,
  );
  const counted = byId(
    await sliced(counts ? doors.keys() : [], (some) =>
      db
        .select({ id: bookings.eventId, booked: sql<number>`sum(${bookings.quantity})::int`, in: sql<number>`sum(${bookings.admitted})::int` })
        .from(bookings)
        .where(and(inArray(bookings.eventId, some), eq(bookings.status, "confirmed")))
        .groupBy(bookings.eventId),
    ),
  );
  const booked = grouped(
    await sliced(counts ? venues.keys() : [], (some) =>
      db
        .select({ hostId: stations.hostId, station: { name: stations.name, unit: stations.unit }, count: stationClaims.count, start: stationClaims.startsAt, end: stationClaims.endsAt, in: stationClaims.admitted, checkedIn: stationClaims.checkedInAt })
        .from(stationClaims)
        .innerJoin(stations, eq(stations.id, stationClaims.stationId))
        .where(
          and(
            inArray(stations.hostId, some), isNull(stations.archivedAt), eq(stationClaims.kind, "booking"), inArray(stationClaims.status, ["paid", "checked_in"]),
            gt(stationClaims.endsAt, new Date(now)), lte(stationClaims.startsAt, new Date(now + HOUR)),
          ),
        )
        .orderBy(stationClaims.startsAt, stationClaims.id),
    ),
    (c) => c.hostId,
  );

  const theirs = (r: Seen) => {
    if (r.kind === "ticket") return tickets.get(r.onId!)?.userId === r.userId;
    if (r.kind === "slot") return slots.get(r.onId!)?.userId === r.userId;
    const e = r.kind === "door" ? doors.get(r.onId!) : undefined;
    const h = e?.host ?? venues.get(r.onId!);
    if (!h || (ownerOnly(h) && h.ownerId !== r.userId)) return false;
    const mine = seats.get(`${r.userId} ${h.hostId}`) ?? [];
    return e ? !!eventSeatOf(mine, e, now) : h.kind === "venue" && mine.some((s) => !s.eventId);
  };
  const want = (r: Seen): Want => {
    if (!theirs(r)) return null;
    if (r.kind === "ticket") {
      const t = tickets.get(r.onId!)!;
      if (t.status !== "confirmed" || t.on !== "published" || !t.start || !t.end) return null;
      const [start, end, was] = [t.start.getTime(), t.end.getTime(), r.startsAt?.getTime()];
      const sameDay = was === undefined || indiaMidnight(was) === indiaMidnight(start);
      const ticket = { ...t, start, end, ...(sameDay && was !== undefined && { was }) };
      if (now >= ticketLeaves(ticket) || (!sameDay && now < start - HOUR)) return null; // over, or moved to another day
      return plan(ticketCard(ticket, now), now, ticketCard(ticket, start - 1));
    }
    if (r.kind === "slot") {
      const s = slots.get(r.onId!)!;
      return (s.status === "paid" || s.status === "checked_in") && s.end.getTime() > now ? plan(slotCard({ ...s, start: s.start.getTime(), end: s.end.getTime() }), now) : null;
    }
    if (r.kind === "door") {
      const e = doors.get(r.onId!)!;
      return e.on === "published" && doorShut(e, now) !== "ended" ? aged("Door", doorNow(e.title, counted.get(e.id) ?? { in: 0, booked: 0 }, now), now + LIVE_STALE, 5) : null;
    }
    const list = (booked.get(r.onId!) ?? []).map((c): DueBooking => ({ ...c, start: c.start.getTime(), end: c.end.getTime(), checkedIn: c.checkedIn?.getTime() }));
    const due = dueNow(list, now, r.startsAt?.getTime());
    return due && { ...aged("Due", due.now, due.stale, due.now.share > 0 ? 5 : 10)!, startsAt: new Date(due.start) };
  };
  return { theirs, want, startOf: (ticketId: string) => tickets.get(ticketId)?.start ?? null };
}

export function liveRoutes({ db, secret, now = Date.now }: { db: Db; secret: string; now?: () => number }) {
  const app = new Hono<Env>();

  // PUT /me/live-activities: what this sign-in's phone runs in this app now, whole. One it already told of keeps what
  // was sent to it; the rest go, and an empty list clears. A token on another sign-in's row moves here. What isn't theirs
  // is left out and never said, so the answer tells nobody whether an id is anything.
  app.put("/me/live-activities", signedIn(db, secret, now), async (c) => {
    const b = await parse(c, LiveActivities);
    if (!b) return invalid(c);
    const [sid, userId, at] = [c.var.sid, c.var.user.id, new Date(now())];
    const asked = b.running.map((r) => ({ kind: r.on as Row["kind"], onId: r.id as string | null, token: r.token, startsAt: r.at ? new Date(r.at) : null, userId }));
    const it = await read(db, asked, now(), false);
    const base = { sessionId: sid, app: b.app, env: b.env, seenAt: at };
    const told: (typeof liveActivityTokens.$inferInsert)[] = [
      ...(b.start ? [{ ...base, kind: "start" as const, token: b.start }] : []),
      ...asked.filter(it.theirs).map((r) => {
        const x = { ...r, startsAt: r.kind === "ticket" ? it.startOf(r.onId!) : r.startsAt };
        // A ticket's or a slot's card is as the phone just drew it, poster and all, so it's only pushed once something
        // changes. A count may have moved since: that's sent on the next pass.
        return { ...base, kind: x.kind, onId: x.onId, token: x.token, startsAt: x.startsAt, sent: x.kind === "ticket" || x.kind === "slot" ? (it.want(x)?.facts ?? null) : null };
      }),
    ].sort((x, y) => (x.token! < y.token! ? -1 : 1)); // one order for all, so two PUTs of the same tokens never wait on each other in a circle
    const marks = told.flatMap((r) => (r.kind === "ticket" ? [{ ...base, kind: "started" as const, onId: r.onId }] : [])); // swiped away, it isn't started again
    const tokens = [...asked.map((r) => r.token), ...(b.start ? [b.start] : [])]; // one that's theirs no more stays for the worker to end
    const col = liveActivityTokens;
    const same = sql`(${col.sessionId} = excluded.session_id and ${col.kind} = excluded.kind and ${col.onId} is not distinct from excluded.on_id)`;
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`live:${sid}`}))`); // two lists from one phone, one after the other
      await tx.delete(col).where(and(eq(col.sessionId, sid), eq(col.app, b.app), ne(col.kind, "started"), notInArray(col.token, tokens)));
      if (told.length)
        await tx.insert(col).values(told).onConflictDoUpdate({
          target: col.token,
          set: {
            sent: sql`case when ${same} then ${col.sent} else excluded.sent end`,
            sentAt: sql`case when ${same} then ${col.sentAt} end`,
            startsAt: sql`case when ${same} and excluded.kind = 'ticket' then ${col.startsAt} else excluded.starts_at end`,
            sessionId: sid, app: b.app, env: b.env, kind: sql`excluded.kind`, onId: sql`excluded.on_id`, seenAt: at,
          },
        });
      if (marks.length) await tx.insert(col).values(marks).onConflictDoNothing();
    });
    return c.body(null, 204);
  });

  return app;
}

type Device = { app: Row["app"]; env: Row["env"]; token: string };
// What became of a push, never thrown: "sent", or the reason it wasn't.
type Go = (kind: string, d: Device, m: LivePush) => Promise<string>;

/**
 * One pass of the worker. Every activity whose card isn't the one last sent gets it, 15 seconds apart at least, so the
 * last count always goes; one that's over, whose seat was lost or whose sign-in ended is ended and forgotten. At most
 * A_PASS pushes, ends and changes first, then starts, then counts. Its queries are one after another, on one connection
 * at most, and as many for one activity as for thousands. A row is claimed by moving its sent_at, so two boxes never both
 * send; what was sent is written once Apple has it, so a crash between the two sends it again.
 * ponytail: every running activity is read each pass; a queue written by the routes when tens of thousands run at once.
 */
export async function runLive({ db, live, now }: { db: Db; live: SendLive | undefined; now: () => number }) {
  const at = new Date(now());
  const t = at.getTime();
  const col = liveActivityTokens;
  const on = sql`exists (select 1 from ${sessions} where ${sessions.id} = ${col.sessionId} and ${sessions.endedAt} is null and ${sessions.expiresAt} > ${at.toISOString()}::timestamptz)`;
  // Gone at once: old ones, and an ended sign-in's, but for what it runs, which is ended first (with no key, nothing is).
  await db.delete(col).where(or(and(ne(col.kind, "start"), lt(col.seenAt, new Date(t - KEPT))), and(sql`not ${on}`, live ? inArray(col.kind, ["start", "started"]) : undefined)));
  if (!live) return;
  const failed: string[] = [];
  const go: Go = async (kind, d, m) => {
    try {
      await live(d, m);
      return "sent";
    } catch (e) {
      const reason = e instanceof NotSent ? e.reason : "error";
      if (reason !== "gone") failed.push(`${kind} ${reason}`); // the word only: never a token or the provider's text
      return reason;
    }
  };

  const rows = await db
    .select({ id: col.id, app: col.app, env: col.env, kind: col.kind, onId: col.onId, token: col.token, startsAt: col.startsAt, sent: col.sent, sentAt: col.sentAt, userId: sessions.userId, on: sql<boolean>`${on}` })
    .from(col)
    .innerJoin(sessions, eq(sessions.id, col.sessionId))
    .where(notInArray(col.kind, ["start", "started"]));
  const { want } = await read(db, rows, t);
  const due = rows
    .map((r) => ({ r, w: r.on ? want(r) : null }))
    .filter(({ r, w }) => w?.facts !== r.sent || !w)
    .filter(({ r }) => !r.sentAt || t - r.sentAt.getTime() >= GAP)
    .sort((a, b) => (a.r.sentAt?.getTime() ?? 0) - (b.r.sentAt?.getTime() ?? 0)); // whoever has waited longest
  const send = async (list: typeof due) => {
    if (!list.length) return;
    const claimed = await db.update(col).set({ sentAt: at }).where(and(inArray(col.id, list.map((x) => x.r.id)), or(isNull(col.sentAt), lte(col.sentAt, new Date(t - GAP))))).returning({ id: col.id });
    const ours = new Set(claimed.map((x) => x.id));
    const timestamp = Math.floor(t / 1000); // iOS drops one older than what it has
    const done = await Promise.all(
      list
        .filter((x) => ours.has(x.r.id))
        .map(async ({ r, w }) => {
          const name = r.kind === "door" ? "Door" : r.kind === "due" ? "Due" : "Plan";
          const said = await go(
            r.kind,
            { app: r.app, env: r.env, token: r.token! },
            w
              ? { priority: w.priority, aps: { timestamp, event: "update", "content-state": { name, props: JSON.stringify(w.card) }, ...(w.stale && { "stale-date": Math.floor(w.stale / 1000) }) } }
              : { priority: 10, aps: { timestamp, event: "end", "content-state": { name, props: "{}" }, "dismissal-date": timestamp } }, // off the lock screen at once; the layouts draw {} as nothing
          );
          const over = ["sent", "refused", "notSetUp"].includes(said); // refused, it would be again: given up on
          return { id: r.id, drop: said === "gone" || (!w && over), sent: w && over ? w.facts : null, starts_at: w?.startsAt ?? r.startsAt };
        }),
    );
    const drop = done.filter((x) => x.drop).map((x) => x.id);
    const kept = done.filter((x) => x.sent !== null);
    if (drop.length) await db.delete(col).where(and(inArray(col.id, drop), eq(col.sentAt, at)));
    // Not one the phone sent anew meanwhile (its sent_at is empty again).
    if (kept.length)
      await db.execute(sql`update ${col} t set sent = v.sent, starts_at = v.starts_at from jsonb_to_recordset(${JSON.stringify(kept)}::text::jsonb) as v(id uuid, sent text, starts_at timestamptz)
        where t.id = v.id and t.sent_at = ${at.toISOString()}::timestamptz`);
  };

  let left = A_PASS;
  const first = due.filter((x) => x.w?.priority !== 5).slice(0, left);
  await send(first);
  left -= first.length;
  if (left)
    left -= await startSoon(db, go, at, left).catch((e) => {
      failed.push(`start ${pgCode(e) ?? "error"}`);
      return 0; // the counts still go
    });
  await send(due.filter((x) => x.w?.priority === 5).slice(0, left));
  if (failed.length) console.error(`[live] ${failed.length} not sent (${[...new Set(failed)].join(", ")})`);
}

// Push-to-start: a ticket's activity an hour before its start, on each phone with a start token. How many were tried.
// - Not in the hour's first minute: an app that's open then starts its own, and says so here.
// - Once a ticket and session: the `started` mark, taken before the send and never given back, as a try that failed may
//   have landed. One for an event, whatever tickets they hold; another event's soon after has its own.
// - Never for someone already in, nor with push or reminders switched off, theirs or Galaxy's, nor in their quiet hours,
//   as the Starting soon push.
async function startSoon(db: Db, go: Go, at: Date, most: number) {
  const now = at.getTime();
  const col = liveActivityTokens;
  const found = await db
    .select({ row: col.id, sessionId: col.sessionId, env: col.env, token: col.token, id: bookings.id, eventId: events.id, title: events.title, venue: events.venue, start: events.startsAt, end: events.endsAt, quantity: bookings.quantity, team: bookings.teamName, city: users.city, prefs: notificationPrefs })
    .from(col)
    .innerJoin(sessions, eq(sessions.id, col.sessionId))
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(notificationPrefs, eq(notificationPrefs.userId, users.id))
    .innerJoin(bookings, and(eq(bookings.userId, users.id), eq(bookings.status, "confirmed")))
    .innerJoin(events, eq(events.id, bookings.eventId))
    .where(
      and(
        eq(col.kind, "start"), isNull(sessions.endedAt), gt(sessions.expiresAt, at),
        eq(events.status, "published"), gt(events.startsAt, at), lte(events.startsAt, new Date(now + 59 * MIN)), isNotNull(events.endsAt),
        sql`not exists (select 1 from bookings i where i.user_id = ${users.id} and i.event_id = ${events.id} and i.status = 'confirmed' and i.admitted > 0)`,
        sql`not exists (select 1 from live_activity_tokens o join bookings b on b.id = o.on_id where o.session_id = ${sessions.id} and o.kind in ('ticket', 'started') and b.event_id = ${events.id})`,
      ),
    )
    .orderBy(asc(events.startsAt), asc(bookings.id));
  const quiet = !!quietUntil(now);
  const seen = new Set<string>();
  const due = found
    .filter((d) => {
      const s = settingsFor(d.prefs ?? undefined, d.city);
      const key = `${d.sessionId} ${d.eventId}`;
      if (!s.push || !s.switches["push.reminders"] || (quiet && s.quiet) || seen.has(key)) return false;
      return !!seen.add(key);
    })
    .slice(0, most);
  if (!due.length || (await killedFor(db, "eventStartingSoon")).has("push")) return 0;
  const marks = await db
    .insert(col)
    .values(due.map((d) => ({ sessionId: d.sessionId, app: "orbit" as const, env: d.env, kind: "started" as const, onId: d.id, seenAt: at })))
    .onConflictDoNothing()
    .returning({ sessionId: col.sessionId, onId: col.onId });
  const ours = new Set(marks.map((m) => `${m.sessionId} ${m.onId}`));
  const done = await Promise.all(
    due
      .filter((d) => ours.has(`${d.sessionId} ${d.id}`))
      .map(async (d) => {
        const start = d.start!.getTime();
        const card = ticketCard({ id: d.id, title: d.title, venue: d.venue, start, end: d.end!.getTime(), quantity: d.team ? 1 : d.quantity, admitted: 0 }, now);
        const said = await go(
          "start",
          { app: "orbit", env: d.env, token: d.token! },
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
        return said === "gone" ? [d.token!] : [];
      }),
  );
  const gone = done.flat();
  if (gone.length) await db.delete(col).where(and(eq(col.kind, "start"), inArray(col.token, gone)));
  return due.length;
}
