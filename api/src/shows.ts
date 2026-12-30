import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { HostShow, HostShows } from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { eventActLeaves, eventActs, events, hosts, teamRoles, users } from "./db/schema.ts";
import { type Env, fail, isUuid, type Notify, pgCode, signedIn } from "./http.ts";
import { openable } from "./events/public.ts";
import { holdDate, restOf } from "./events/series.ts";
import { adminsOf, changeable, teamOf } from "./roles/access.ts";

// EVENT25 (docs/context/event25-performers-plan.md): the shows a host is an act on (event_acts), read and left by its
// Admins, and what its Admins and the event's team hear of them. An act isn't asked before its name is on a page
// (people.ts setActs), so it can take itself off until the event starts.

type Deps = { db: Db; notify: Notify; secret: string; now?: () => number };
type Event = typeof events.$inferSelect;
const PAST_SHOWN = 50; // as a host's own past events
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const closed = (c: Context) => fail(c, 409, "hostClosed", "This host can't change anything right now.");

export function showsRoutes({ db, notify, secret, now = Date.now }: Deps) {
  const app = new Hono<Env>();
  const auth = signedIn(db, secret, now);

  // GET /hosts/:id/shows: HostShows, for the host's Admins alone: its leads and Crew are on its own events. Only what the
  // event's page says of it, never a draft (its host's unannounced plans), sales, guests or the online link.
  app.get("/hosts/:id/shows", auth, async (c) => {
    const t = await teamOf(db, c.req.param("id"), c.var.user.id);
    if (t?.mine.role !== "admin") return nothing(c);
    const at = new Date(now());
    const read = () =>
      db
        .select({
          id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone,
          venue: events.venue, area: events.area, city: events.city, online: events.online, status: events.status, seriesId: events.seriesId,
          hostName: hosts.name, hostSlug: hosts.slug, opens: sql<boolean>`${openable}`,
        })
        .from(eventActs)
        .innerJoin(events, eq(events.id, eventActs.eventId))
        .innerJoin(hosts, eq(hosts.id, events.hostId))
        .$dynamic();
    const mine = eq(eventActs.hostId, t.host.id);
    const upcoming = await read().where(and(mine, ne(events.status, "draft"), gt(events.endsAt, at))).orderBy(asc(events.startsAt), asc(events.id));
    const past = await read().where(and(mine, eq(events.status, "published"), lte(events.endsAt, at))).orderBy(desc(events.endsAt), asc(events.id)).limit(PAST_SHOWN);
    const can = (e: (typeof upcoming)[number]) => changeable(t.host) && e.status === "published" && e.startsAt! > at;
    const row = (e: (typeof upcoming)[number], later: number): HostShow => ({
      eventId: e.id, slug: e.opens ? e.slug : null, title: e.title, startsAt: e.startsAt!.toISOString(), endsAt: e.endsAt!.toISOString(), timezone: e.timezone,
      venue: e.venue, area: e.area, city: e.city, online: e.online, host: { name: e.hostName, slug: e.hostSlug },
      status: e.status as HostShow["status"], canLeave: can(e), later,
    });
    const out: HostShows = {
      // In the series' own order (restOf's), so the later ones are those after it.
      upcoming: upcoming.map((e, i) => row(e, can(e) && e.seriesId ? upcoming.slice(i + 1).filter((x) => x.seriesId === e.seriesId && can(x)).length : 0)),
      past: past.map((e) => row(e, 0)),
    };
    return c.json(out);
  });

  // DELETE /hosts/:id/shows/:eventId, ?rest=1 for this date and every later one of its series: an Admin takes the host off,
  // until the event starts. Locks as the event's host's own changes do (holdDate, restOf), and the seat and the clock are
  // read after them. Off already (it left before, or was taken off while this waited) is 204 and tells nobody; a draft, or
  // an event it isn't on, is 404 and says no more.
  app.delete("/hosts/:id/shows/:eventId", auth, async (c) => {
    const userId = c.var.user.id;
    const eventId = c.req.param("eventId");
    const rest = c.req.query("rest") === "1";
    const t = await teamOf(db, c.req.param("id"), userId);
    if (t?.mine.role !== "admin" || !isUuid(eventId)) return nothing(c);
    if (!changeable(t.host)) return closed(c);
    const hostId = t.host.id;
    const [was] = await db
      .select({ id: events.id, hostId: events.hostId, status: events.status, on: eventActs.hostId, left: eventActLeaves.hostId })
      .from(events)
      .leftJoin(eventActs, and(eq(eventActs.eventId, events.id), eq(eventActs.hostId, hostId)))
      .leftJoin(eventActLeaves, and(eq(eventActLeaves.eventId, events.id), eq(eventActLeaves.hostId, hostId)))
      .where(eq(events.id, eventId));
    if (!was || was.status === "draft" || !(was.on || was.left)) return nothing(c);
    const done = await db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("key share"); // left_by takes it anyway: before the event, as `locked` (events/routes.ts)
      const cur = await holdDate(tx, was);
      const later = cur && rest ? (await restOf(tx, cur, now())).filter((d) => d.id !== cur.id) : [];
      const at = new Date(now());
      const seat = await teamOf(tx, hostId, userId);
      if (seat?.mine.role !== "admin" || !cur || cur.status === "draft") return nothing(c);
      if (!changeable(seat.host)) return closed(c);
      const dates = [cur, ...later];
      const on = new Set((await tx.select({ id: eventActs.eventId }).from(eventActs).where(and(eq(eventActs.hostId, hostId), inArray(eventActs.eventId, dates.map((d) => d.id))))).map((a) => a.id));
      if (on.has(cur.id)) {
        if (cur.status === "cancelled") return fail(c, 409, "cancelled", "This event is cancelled, so there's nothing to leave.");
        if (cur.startsAt! <= at) return fail(c, 409, "started", "This event has started, so its acts are locked.");
      }
      // A later date staff sent back to draft goes too, or it would come back with the act on it. The act can't see that one, so its Admins aren't told of it (tellLeft).
      const go = dates.filter((d) => on.has(d.id) && d.status !== "cancelled" && d.startsAt && d.startsAt > at);
      if (go.length) {
        await tx.delete(eventActs).where(and(eq(eventActs.hostId, hostId), inArray(eventActs.eventId, go.map((d) => d.id))));
        await tx.insert(eventActLeaves).values(go.map((d) => ({ eventId: d.id, hostId, leftBy: userId, leftAt: at }))).onConflictDoNothing();
      }
      return { go, at };
    });
    if (done instanceof Response) return done;
    tellLeft(db, notify, { id: hostId, name: t.host.name }, { id: userId, name: c.var.user.name }, done.go, done.at);
    return c.body(null, 204);
  });

  return app;
}

// ---------- What each side hears ----------
// Each after its change committed and off the response path, as tellChanged and tellFollowers: a notice that fails is
// logged and the change stands. A series is one message, about its first date with a count of the rest. Every key has the
// date and the act, and what makes the change its own, so each is told once.
// ponytail: in memory, so a restart in the middle loses the rest; a notice job (notifications.ts) if that ever matters.

const after = (run: () => Promise<void>) => void run().catch((e) => console.error(`[shows] not told (${pgCode(e) ?? "error"})`));
type Change = "added" | "removed" | "moved" | "cancelled" | "left";
type From = { orbit?: boolean }; // Orbit's staff did it: it comes from Orbit

// One change to the act's Admins, but for `not`.
async function tellAct(db: Db, notify: Notify, change: Change, act: { id: string; name: string }, dates: Event[], key: string, o: { hostName?: string; name?: string | null; not?: string }) {
  const first = dates[0]!;
  const { hostName, name } = o;
  const data = {
    hostId: act.id, actName: act.name, change, eventId: first.id, title: first.title, start: first.startsAt?.toISOString() ?? null, venue: first.venue, later: dates.length - 1,
    ...(hostName && { hostName }), ...(name && { name }),
  };
  for (const userId of await adminsOf(db, act.id)) if (userId !== o.not) await notify({ to: { userId }, kind: "showUpdate", data, key: `${change}:${first.id}:${act.id}:${key}` });
}
const nameOf = async (db: Db, hostId: string) => (await db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, hostId)))[0]?.name;

// Dates of one event or series that were published, moved or cancelled together, in order, to every act on them.
// `since`: when the event was first published, on a publish. An act on it by then has been told, whatever staff did to the
// event between; one put on after has its own time in the key, so it's told once too.
export function tellShows(db: Db, notify: Notify, change: "added" | "moved" | "cancelled", dates: Event[], { orbit, since = null }: From & { since?: Date | null } = {}) {
  if (!dates.length) return;
  after(async () => {
    const rows = await db
      .select({ eventId: eventActs.eventId, addedAt: eventActs.addedAt, id: hosts.id, name: hosts.name })
      .from(eventActs)
      .innerJoin(hosts, eq(hosts.id, eventActs.hostId))
      .where(and(inArray(eventActs.eventId, dates.map((d) => d.id)), since ? gt(eventActs.addedAt, since) : undefined));
    if (!rows.length) return;
    const hostName = orbit ? undefined : await nameOf(db, dates[0]!.hostId);
    for (const act of new Map(rows.map((r) => [r.id, r])).values()) {
      const on = new Map(rows.filter((r) => r.id === act.id).map((r) => [r.eventId, r]));
      const mine = dates.filter((d) => on.has(d.id));
      const first = mine[0]!;
      const key = change === "added" ? on.get(first.id)!.addedAt.getTime() : change === "moved" ? first.updatedAt.getTime() : "";
      await tellAct(db, notify, change, act, mine, String(key), { hostName });
    }
  });
}

// The acts setActs put on or took off one event. A draft tells nobody, as its acts can't see it: publishing does. One put
// on a cancelled event isn't told it's on.
export function tellActs(db: Db, notify: Notify, e: Event, set: Record<"added" | "gone", { hostId: string; addedAt: Date }[]>, { orbit }: From = {}) {
  const all = [...(e.status === "published" ? set.added.map((a) => ({ ...a, change: "added" as const })) : []), ...(e.status !== "draft" ? set.gone.map((a) => ({ ...a, change: "removed" as const })) : [])];
  if (!all.length) return;
  after(async () => {
    const hostName = orbit ? undefined : await nameOf(db, e.hostId);
    for (const a of all) await tellAct(db, notify, a.change, { id: a.hostId, name: (await nameOf(db, a.hostId)) ?? "" }, [e], String(a.addedAt.getTime()), { hostName });
  });
}

// An act left these dates: its other Admins, then the event's Admins and each started Event lead, about the dates they lead.
function tellLeft(db: Db, notify: Notify, act: { id: string; name: string }, by: { id: string; name: string | null }, dates: Event[], at: Date) {
  if (!dates.length) return;
  after(async () => {
    const shown = dates.filter((d) => d.status === "published");
    if (shown.length) await tellAct(db, notify, "left", act, shown, String(at.getTime()), { hostName: act.name, name: by.name, not: by.id });
    const hostId = dates[0]!.hostId;
    const hostName = await nameOf(db, hostId);
    const leads = await db
      .select({ userId: teamRoles.userId, eventId: teamRoles.eventId })
      .from(teamRoles)
      .where(and(inArray(teamRoles.eventId, dates.map((d) => d.id)), eq(teamRoles.role, "lead"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNotNull(teamRoles.userId)));
    const to = new Map(leads.map((l) => [l.userId!, dates.filter((d) => leads.some((x) => x.userId === l.userId && x.eventId === d.id))]));
    for (const id of await adminsOf(db, hostId)) to.set(id, dates);
    for (const [userId, mine] of to) {
      const first = mine[0]!;
      const data = { hostId, hostName, actName: act.name, eventId: first.id, title: first.title, start: first.startsAt?.toISOString() ?? null, later: mine.length - 1 };
      await notify({ to: { userId }, kind: "actLeft", data, key: `${first.id}:${act.id}:${at.getTime()}` });
    }
  });
}
