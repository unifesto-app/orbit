import { and, count, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono, type Context } from "hono";
import { DecideReport, NewReport, REPORTS_PER_DAY, type ReportReason, ReportStatus, type StaffReport, type StaffReportDetail } from "@orbit/contract";
import type { Deps } from "./auth/routes.ts";
import type { User } from "./auth/sessions.ts";
import type { Db } from "./db/index.ts";
import { auditLog, events, hosts, reports, roomMembers, users } from "./db/schema.ts";
import { openable } from "./events/public.ts";
import { fail, invalid, isUuid, parse, signedIn } from "./http.ts";
import { hostsOn, masked, onHost, requirePage, type StaffEnv, tellQueue } from "./roles/access.ts";
import { roomOf, standing } from "./rooms.ts";

// Reports (orbit-pm X15, contract/src/reports.ts): a person flags an event or a host from its page in the app; holders of
// Queues resolve or dismiss them in Galaxy. Acting on the event or host (unpublish, cancel, suspend) happens on its own
// Galaxy page, so a decision here only closes the report. Staff never see or decide a report on a host they're on (or
// an event of one), as on every other Galaxy host action (onHost).
// A person is reported from an inRoom room (R2) by their card's member id, by anyone else with a card in that room. The
// account behind the card is found here and kept for staff; the reporter gets only {id}. Staff never see or decide a
// report about themselves.

const DAY = 24 * 3600_000;
const LIST_MAX = 200;
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const ownHost = (c: Context) =>
  fail(c, 403, "ownHost", "Staff never act on a host they're on, invited to or left in the last 30 days. Ask another staff member with this access.");
type Row = typeof reports.$inferSelect;

// Open reports on the same subject as this row, itself included while it's open: the same person, in any room; or the
// same event (people reported in its room aside) or host.
const openOnSubject = sql<number>`(select count(*)::int from reports r2 where r2.status = 'open' and (r2.subject_user_id = ${reports.subjectUserId}
  or (r2.subject_user_id is null and ${reports.subjectUserId} is null and (r2.event_id = ${reports.eventId} or r2.host_id = ${reports.hostId}))))`;
const person = alias(users, "person");
const columns = {
  r: reports,
  u: users,
  openOnSubject,
  personName: person.name,
  memberId: roomMembers.id,
  line: roomMembers.line,
  eventSlug: events.slug,
  eventTitle: events.title,
  eventHost: events.hostId,
  hostSlug: hosts.slug,
  hostName: hosts.name,
};
type Joined = { r: Row; u: typeof users.$inferSelect; openOnSubject: number; personName: string | null; memberId: string | null; line: string | null; eventSlug: string | null; eventTitle: string | null; eventHost: string | null; hostSlug: string | null; hostName: string | null };

// The host a report is about: its own, or its event's.
const hostOf = (x: Joined) => (x.r.hostId ?? x.eventHost)!;

// Whether staff see a report in the list (and the Dashboard's count): not about them, not on a host they're on (`on`, hostsOn).
const shown = (host: string, subjectUserId: string | null, userId: string, on: Set<string>) => !on.has(host) && subjectUserId !== userId;

/** Open reports as the Galaxy list shows them to `user` (shown). */
export async function openReports(db: Db, user: User, now: number) {
  const host = sql<string>`coalesce(${reports.hostId}, ${events.hostId})`; // hostOf
  const rows = await db
    .select({ host, subject: reports.subjectUserId, n: count() })
    .from(reports)
    .leftJoin(events, eq(events.id, reports.eventId))
    .where(eq(reports.status, "open"))
    .groupBy(host, reports.subjectUserId);
  const on = await hostsOn(db, user, now);
  return rows.reduce((n, r) => n + (shown(r.host, r.subject, user.id, on) ? r.n : 0), 0);
}

const toStaff = (x: Joined): StaffReport => {
  const m = masked(x.u);
  return {
    id: x.r.id,
    status: x.r.status,
    reason: x.r.reason,
    note: x.r.note,
    createdAt: x.r.createdAt.toISOString(),
    subject: x.r.subjectUserId
      ? { kind: "person", id: x.r.eventId!, slug: x.eventSlug!, name: x.eventTitle!, person: { userId: x.r.subjectUserId, name: x.personName, memberId: x.memberId, line: x.line } }
      : x.r.eventId
        ? { kind: "event", id: x.r.eventId, slug: x.eventSlug!, name: x.eventTitle! }
        : { kind: "host", id: x.r.hostId!, slug: x.hostSlug!, name: x.hostName! },
    reporter: { id: m.id, name: m.name, phone: m.phone, email: m.email },
    openOnSubject: x.openOnSubject,
  };
};

const joinedOn = (db: Db) =>
  db
    .select(columns)
    .from(reports)
    .innerJoin(users, eq(users.id, reports.userId))
    .leftJoin(person, eq(person.id, reports.subjectUserId))
    .leftJoin(roomMembers, and(eq(roomMembers.eventId, reports.eventId), eq(roomMembers.userId, reports.subjectUserId)))
    .leftJoin(events, eq(events.id, reports.eventId))
    .leftJoin(hosts, eq(hosts.id, reports.hostId));

// Holders of Queues hear of a new report (HQ PR 17), as the list shows it (shown): never the reporter, the person
// reported, or anyone on the host it's about. The subject's title or name and the reason only, never the note.
async function tellStaff({ db, notify, now }: FileDeps, id: string) {
  try {
    const [x] = await joinedOn(db).where(eq(reports.id, id));
    if (!x) return;
    const about = x.r.subjectUserId ? "person" : x.r.eventId ? "event" : "host";
    const skip = async (uid: string) => {
      if (uid === x.r.userId || uid === x.r.subjectUserId) return true;
      const [u] = await db.select().from(users).where(eq(users.id, uid));
      return !u || (await onHost(db, hostOf(x), u, now()));
    };
    await tellQueue(db, notify, ["reports"], "staffNewReport", { about, title: about === "host" ? x.hostName : x.eventTitle, reason: x.r.reason }, `report:${id}`, new Date(now()), skip);
  } catch (e) {
    console.error(`[notify] staffNewReport not sent to staff (${(e as { code?: string })?.code ?? "error"})`);
  }
}

type FileDeps = { db: Db; notify: Deps["notify"]; now: () => number };
/** The note a room block files with (rooms.ts); a later report by the same person replaces it (fileReport). */
export const BLOCKED_NOTE = "Blocked in the room";
type Filing = { userId: string; eventId: string | null; hostId: string | null; subjectUserId: string | null; reason: ReportReason; note: string | null };

/** Files a report checked by the caller and tells staff of it. No daily cap here: POST /reports keeps its own, and a
 *  room block (rooms.ts) files one too. While the reporter has one open on the same subject (a person: in the same
 *  room), no second is made and the open one comes back (made false); null if that one was decided meanwhile, twice.
 *  An open one a block filed takes this report's reason and note, so a report after a block keeps what was said.
 *  `tell` false files without telling staff. */
export async function fileReport(deps: FileDeps, f: Filing, tell = true): Promise<{ id: string; made: boolean } | null> {
  const { db, now } = deps;
  const subject = f.subjectUserId
    ? and(eq(reports.eventId, f.eventId!), eq(reports.subjectUserId, f.subjectUserId))
    : f.eventId
      ? and(eq(reports.eventId, f.eventId), isNull(reports.subjectUserId))
      : eq(reports.hostId, f.hostId!);
  // The partial unique indexes keep one open report per person per subject, even for two sent at once. The open one
  // that blocked the insert may be decided before it's read: then the insert is tried once more.
  for (let tries = 0; tries < 2; tries++) {
    const [made] = await db
      .insert(reports)
      .values({ ...f, createdAt: new Date(now()) })
      .onConflictDoNothing()
      .returning({ id: reports.id });
    if (made) {
      if (tell) await tellStaff(deps, made.id);
      return { id: made.id, made: true };
    }
    const [have] = await db.select({ id: reports.id }).from(reports).where(and(eq(reports.userId, f.userId), eq(reports.status, "open"), subject));
    if (have) {
      await db
        .update(reports)
        .set({ reason: f.reason, note: f.note })
        .where(and(eq(reports.id, have.id), eq(reports.status, "open"), eq(reports.reason, "other"), eq(reports.note, BLOCKED_NOTE)));
      return { id: have.id, made: false };
    }
  }
  return null;
}

export function reportsRoutes({ db, store, notify, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const queues = requirePage(db, now, "reports");
  const at = () => new Date(now());

  // POST /reports {eventId | hostId | eventId + memberId, reason, note?}: {id}. Events: only ones whose page opens;
  // hosts: any that exists; people: any other card in a room the reporter has a card in and isn't removed or barred
  // from, while they're let in or once it's closed. Left, removed, blocked or suspended, the person is still
  // reportable, so nobody dodges a report by hiding. Anything else about a person is the same 404.
  // A second report on the same subject (a person: in the same room) while the first is open answers with the first.
  app.post("/reports", auth, async (c) => {
    const b = await parse(c, NewReport);
    if (!b) return invalid(c);
    const userId = c.var.user.id;
    // Every valid try counts, a 404 too, so the limit also stops guessing at subjects.
    if ((await store.incr(`report:${userId}`, DAY)) > REPORTS_PER_DAY) return fail(c, 429, "tooMany", "You've sent a lot of reports today. Try again tomorrow.");
    let subjectUserId: string | null = null;
    if (b.memberId) {
      const room = await roomOf(db, b.eventId!);
      const { state, mine } = room ? await standing(db, now, room, c.var.user) : { state: null, mine: null };
      // "door" with a card is someone let in who left.
      const [them] =
        room && mine && (state === "in" || state === "door" || state === "closed")
          ? await db
              .select({ userId: roomMembers.userId })
              .from(roomMembers)
              .where(and(eq(roomMembers.id, b.memberId), eq(roomMembers.eventId, room.id), ne(roomMembers.userId, mine.userId)))
          : [];
      if (!them) return nothing(c);
      subjectUserId = them.userId;
    } else {
      const [found] = b.eventId
        ? await db.select({ id: events.id }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(and(eq(events.id, b.eventId), openable))
        : await db.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, b.hostId!));
      if (!found) return nothing(c);
    }
    const r = await fileReport({ db, notify, now }, { userId, eventId: b.eventId ?? null, hostId: b.hostId ?? null, subjectUserId, reason: b.reason, note: b.note || null });
    if (r) return r.made ? c.json({ id: r.id }, 201) : c.json({ id: r.id });
    return fail(c, 409, "busy", "That didn't go through. Try again.");
  });

  // ---------- Galaxy: Queues ----------
  const joined = () => joinedOn(db);

  // One report, or null when it's missing, about the viewer, or on a host the viewer is on.
  const detail = async (c: Context<StaffEnv>, id: string): Promise<StaffReportDetail | null> => {
    const [x] = await joined().where(eq(reports.id, id));
    if (!x || x.r.subjectUserId === c.var.user.id || (await onHost(db, hostOf(x), c.var.user, now()))) return null;
    const [by] = x.r.decidedBy ? await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, x.r.decidedBy)) : [];
    return { ...toStaff(x), staffNote: x.r.staffNote, decidedBy: by ?? null, decidedAt: x.r.decidedAt?.toISOString() ?? null };
  };

  // GET /galaxy/reports?status=: newest first, 200 at most. Default: open.
  // Reports on a host the viewer is on, or about the viewer, are left out, so a page may hold fewer than 200.
  // ponytail: one page of 200; page it (listPage) when the queue grows past that.
  app.get("/galaxy/reports", auth, queues, async (c) => {
    const status = ReportStatus.safeParse(c.req.query("status") ?? "open");
    if (!status.success) return invalid(c);
    const rows = await joined().where(eq(reports.status, status.data)).orderBy(desc(reports.createdAt), desc(reports.id)).limit(LIST_MAX);
    const on = await hostsOn(db, c.var.user, now());
    return c.json({ reports: rows.filter((x) => shown(hostOf(x), x.r.subjectUserId, c.var.user.id, on)).map(toStaff) });
  });

  app.get("/galaxy/reports/:id", auth, queues, async (c) => {
    const id = c.req.param("id");
    const r = isUuid(id) ? await detail(c, id) : null;
    return r ? c.json(r) : nothing(c);
  });

  // Resolve or dismiss: open reports only, one decision each, logged.
  for (const action of ["resolve", "dismiss"] as const)
    app.post(`/galaxy/reports/:id/${action}`, auth, queues, async (c) => {
      const b = await parse(c, DecideReport);
      if (!b) return invalid(c);
      const id = c.req.param("id");
      if (!isUuid(id)) return nothing(c);
      const actor = c.var.actor.id;
      const [x] = await joined().where(eq(reports.id, id));
      if (!x) return nothing(c);
      if (x.r.subjectUserId === c.var.user.id) return nothing(c); // as on read: no hint that a report about them exists
      if (await onHost(db, hostOf(x), c.var.user, now())) return ownHost(c);
      const done = await db.transaction(async (tx) => {
        const [r] = await tx.select().from(reports).where(eq(reports.id, id)).for("update");
        if (!r) return "missing" as const;
        if (r.status !== "open") return "decided" as const;
        await tx
          .update(reports)
          .set({ status: action === "resolve" ? "resolved" : "dismissed", staffNote: b.note || null, decidedBy: actor, decidedAt: at() })
          .where(eq(reports.id, id));
        // A person report names them in the data only, so it stays off their People page.
        await tx.insert(auditLog).values({
          actorId: actor,
          action: `reports.${action}`,
          targetHost: r.hostId,
          reason: b.note || null,
          data: { reportId: id, eventId: r.eventId, ...(r.subjectUserId ? { subjectUserId: r.subjectUserId } : {}) },
          at: at(),
        });
        return "ok" as const;
      });
      if (done === "missing") return nothing(c);
      if (done === "decided") return fail(c, 409, "decided", "That report has already been dealt with.");
      return c.json(await detail(c, id));
    });

  return app;
}
