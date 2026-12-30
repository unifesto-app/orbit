import { and, count, desc, eq, inArray, isNull, ne, notInArray, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono, type Context } from "hono";
import { DecideReport, NewReport, PHOTO_ONLY_REASONS, PHOTO_REPORT_REASONS, REPORT_REASON_LABELS, REPORTS_PER_DAY, type ReportReason, ReportStatus, type StaffReport, type StaffReportDetail, type StaffReportList } from "@orbit/contract";
import type { Deps } from "./auth/routes.ts";
import type { User } from "./auth/sessions.ts";
import type { Db } from "./db/index.ts";
import { auditLog, eventPhotos, events, hosts, reports, roomMembers, users } from "./db/schema.ts";
import { hidePhoto, isOver, keepPhoto, photosOf, removePhoto, tellTakenOff, tidyPhoto, toStaffPhoto } from "./events/after.ts";
import { openable } from "./events/public.ts";
import { askedPage, fail, invalid, isUuid, parse, pgCode, signedIn } from "./http.ts";
import { hostsOn, masked, onHost, ownHost, requirePage, type StaffEnv, tellQueue } from "./roles/access.ts";
import { roomOf, standing } from "./rooms.ts";

// Reports (orbit-pm X15, contract/src/reports.ts): a person flags an event or a host from its page in the app; holders of
// Queues resolve or dismiss them in Galaxy. Acting on the event or host (unpublish, cancel, suspend) happens on its own
// Galaxy page, so a decision here only closes the report. Staff never see or decide a report on a host they're on (or
// an event of one), as on every other Galaxy host action (onHost).
// A person is reported from an inRoom room (R2) by their card's member id, by anyone else with a card in that room. The
// account behind the card is found here and kept for staff; the reporter gets only {id}. Staff never see or decide a
// report about themselves.
// A photo on an ended event's page (EVENT26, events/after.ts) is reported while the page shows it. "I'm in this photo" and
// "Someone under 18" take it off the page until staff decide, unless staff have already dismissed that reason on it. Here
// deciding does act: resolve removes the photo, dismiss keeps it, and either closes every open report on it.

const DAY = 24 * 3600_000;
const LIST_MAX = 200;
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const busy = (c: Context) => fail(c, 409, "busy", "That didn't go through. Try again.");
type Row = typeof reports.$inferSelect;
// Keep found an open report with a reason staff hadn't read, thrown so the transaction takes the decision back.
class Unseen extends Error {}

// Open reports on the same subject as this row, itself included while it's open: the same person, in any room; the
// same photo; or the same event (people reported in its room and its photos aside) or host.
const openOnSubject = sql<number>`(select count(*)::int from reports r2 where r2.status = 'open' and r2.photo_id is not distinct from ${reports.photoId} and (r2.subject_user_id = ${reports.subjectUserId}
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
  photo: eventPhotos,
};
type Joined = { r: Row; u: typeof users.$inferSelect; openOnSubject: number; personName: string | null; memberId: string | null; line: string | null; eventSlug: string | null; eventTitle: string | null; eventHost: string | null; hostSlug: string | null; hostName: string | null; photo: typeof eventPhotos.$inferSelect | null };

// The host a report is about: its own, or its event's.
const hostOf = (x: Joined) => (x.r.hostId ?? x.eventHost)!;

// The reports staff see in the list, in a status: never one about them, or on a host they're on (hostsOn). It reads the
// report's event, so what it filters joins events.
const shown = async (db: Db, user: User, status: ReportStatus, now: number) =>
  and(
    eq(reports.status, status),
    notInArray(sql`coalesce(${reports.hostId}, ${events.hostId})`, [...(await hostsOn(db, user, now))]), // hostOf
    sql`${reports.subjectUserId} is distinct from ${user.id}`,
  );
const counted = async (db: Db, where: SQL | undefined) =>
  (await db.select({ n: count() }).from(reports).leftJoin(events, eq(events.id, reports.eventId)).where(where))[0]!.n;

/** Open reports as the Galaxy list counts them for `user` (shown). */
export const openReports = async (db: Db, user: User, now: number) => counted(db, await shown(db, user, "open", now));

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
    ...(x.photo && { photo: toStaffPhoto(x.photo) }),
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
    .leftJoin(hosts, eq(hosts.id, reports.hostId))
    .leftJoin(eventPhotos, eq(eventPhotos.id, reports.photoId));

// Holders of Queues hear of a new report (HQ PR 17), as the list shows it (shown): never the reporter, the person
// reported, or anyone on the host it's about. The subject's title or name and the reason only, never the note.
async function tellStaff({ db, notify, now }: FileDeps, id: string) {
  try {
    const [x] = await joinedOn(db).where(eq(reports.id, id));
    if (!x) return;
    const about = x.r.subjectUserId ? "person" : x.photo ? "photo" : x.r.eventId ? "event" : "host";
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
type Filing = { userId: string; eventId: string | null; hostId: string | null; subjectUserId: string | null; photoId?: string; reason: ReportReason; note: string | null };
const hides = (r: ReportReason) => (PHOTO_ONLY_REASONS as readonly string[]).includes(r);

/** Files a report checked by the caller and tells staff of it. No daily cap here: POST /reports keeps its own, and a
 *  room block (rooms.ts) files one too. While the reporter has one open on the same subject (a person: in the same
 *  room), no second is made and the open one comes back (made false); null if that one was decided meanwhile, twice.
 *  An open one a block filed takes this report's reason and note, so a report after a block keeps what was said; so does
 *  one on a photo when this reason can hide it, so staff see why it's hidden (its note stays when this one has none).
 *  `tell` false files without telling staff. */
export async function fileReport(deps: FileDeps, f: Filing, tell = true): Promise<{ id: string; made: boolean } | null> {
  const { db, now } = deps;
  const subject = f.subjectUserId
    ? and(eq(reports.eventId, f.eventId!), eq(reports.subjectUserId, f.subjectUserId))
    : f.photoId
      ? eq(reports.photoId, f.photoId)
    : f.eventId
      ? and(eq(reports.eventId, f.eventId), isNull(reports.subjectUserId), isNull(reports.photoId))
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
    const [have] = await db.select({ id: reports.id, reason: reports.reason }).from(reports).where(and(eq(reports.userId, f.userId), eq(reports.status, "open"), subject));
    if (have) {
      const took = await db
        .update(reports)
        .set({ reason: f.reason, ...(!(f.photoId && f.note === null) && { note: f.note }) })
        .where(and(eq(reports.id, have.id), eq(reports.status, "open"), f.photoId ? (hides(f.reason) ? ne(reports.reason, f.reason) : sql`false`) : and(eq(reports.reason, "other"), eq(reports.note, BLOCKED_NOTE))))
        .returning({ id: reports.id });
      // Decided meanwhile, before it took this reason: a report of its own then, so nothing is hidden with none open.
      if (f.photoId && hides(f.reason) && have.reason !== f.reason && !took.length) continue;
      return { id: have.id, made: false };
    }
  }
  return null;
}

export function reportsRoutes({ db, store, notify, secret, media, photos, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const queues = requirePage(db, now, "reports");
  const at = () => new Date(now());

  // POST /reports {eventId | hostId | eventId + memberId | eventId + photoId, reason, note?}: {id}. Events: only ones whose page opens;
  // hosts: any that exists; people: any other card in a room the reporter has a card in and isn't removed or barred
  // from, while they're let in or once it's closed. Left, removed, blocked or suspended, the person is still
  // reportable, so nobody dodges a report by hiding. Anything else about a person is the same 404.
  // Photos: only ones the event's page shows now, or one that's hidden for whoever has an open report on it: the same
  // answer again, and not counted, as their first answer may have been lost. One that's an ordinary reason takes a reason that hides, for
  // staff to read; one that hides never becomes the other, or one account could keep hiding a photo staff kept.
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
      const [found]: { id: string; over?: Parameters<typeof isOver>[0] }[] = b.eventId
        ? await db.select({ id: events.id, over: { status: events.status, endsAt: events.endsAt } }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(and(eq(events.id, b.eventId), openable))
        : await db.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, b.hostId!));
      if (!found) return nothing(c);
      if (b.photoId) {
        const p = photos && found.over && isOver(found.over, now()) ? (await photosOf(db, found.id)).find((p) => p.id === b.photoId) : undefined;
        const [mine] = p?.hiddenAt ? await db.select({ id: reports.id, reason: reports.reason }).from(reports).where(and(eq(reports.userId, userId), eq(reports.photoId, p.id), eq(reports.status, "open"))) : [];
        if (mine) {
          await store.incr(`report:${userId}`, DAY, -1);
          if (hides(b.reason) && !hides(mine.reason)) {
            const took = await db
              .update(reports)
              .set({ reason: b.reason, ...(b.note && { note: b.note }) })
              .where(and(eq(reports.id, mine.id), eq(reports.status, "open"), notInArray(reports.reason, [...PHOTO_ONLY_REASONS])))
              .returning({ id: reports.id });
            if (!took.length) return busy(c); // decided meanwhile: sent again, it's a new one
          }
          return c.json({ id: mine.id });
        }
        if (!p || p.hiddenAt) return nothing(c);
      }
    }
    const r = await fileReport({ db, notify, now }, { userId, eventId: b.eventId ?? null, hostId: b.hostId ?? null, subjectUserId, photoId: b.photoId, reason: b.reason, note: b.note || null });
    // The report is stored by now. A photo that couldn't be hidden is an error the person's app can send again, which finds
    // the open report and hides again; that try isn't counted.
    if (r && b.photoId && hides(b.reason)) {
      try {
        await hidePhoto(db, media, b.photoId, b.reason, at());
      } catch (e) {
        console.error(`[photos] ${b.photoId} reported but not hidden (${pgCode(e) ?? "error"})`); // never the query, which has the file's link
        await store.incr(`report:${userId}`, DAY, -1);
        return fail(c, 503, "notHidden", "We have your report, but the photo is still up. Send it again.");
      }
    }
    if (r) return r.made ? c.json({ id: r.id }, 201) : c.json({ id: r.id });
    return busy(c);
  });

  // ---------- Galaxy: Queues ----------
  const joined = () => joinedOn(db);

  // One report, or null when it's missing, about the viewer, or on a host the viewer is on.
  const detail = async (c: Context<StaffEnv>, id: string): Promise<StaffReportDetail | null> => {
    const [x] = await joined().where(eq(reports.id, id));
    if (!x || x.r.subjectUserId === c.var.user.id || (await onHost(db, hostOf(x), c.var.user, now()))) return null;
    const [by] = x.r.decidedBy ? await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.id, x.r.decidedBy)) : [];
    const open = x.photo ? await db.selectDistinct({ reason: reports.reason }).from(reports).where(and(eq(reports.photoId, x.photo.id), eq(reports.status, "open"))) : [];
    return {
      ...toStaff(x), ...(x.photo && { photo: { ...toStaffPhoto(x.photo), reasons: PHOTO_REPORT_REASONS.filter((k) => open.some((o) => o.reason === k)) } }),
      staffNote: x.r.staffNote, decidedBy: by ?? null, decidedAt: x.r.decidedAt?.toISOString() ?? null,
    };
  };

  // GET /galaxy/reports?status=&page=: newest first, 50 a page, with the total. Default: open.
  // Reports on a host the viewer is on, or about the viewer, are left out, of the total too.
  // With no page (the HQ app), one page of the newest 200.
  app.get("/galaxy/reports", auth, queues, async (c) => {
    const status = ReportStatus.safeParse(c.req.query("status") ?? "open");
    if (!status.success) return invalid(c);
    const { page, limit, offset } = askedPage(c) ?? { page: 1, limit: LIST_MAX, offset: 0 };
    const where = await shown(db, c.var.user, status.data, now());
    const rows = await joined().where(where).orderBy(desc(reports.createdAt), desc(reports.id)).limit(limit).offset(offset);
    return c.json({ reports: rows.map(toStaff), total: await counted(db, where), page, pageSize: limit } satisfies StaffReportList);
  });

  app.get("/galaxy/reports/:id", auth, queues, async (c) => {
    const id = c.req.param("id");
    const r = isUuid(id) ? await detail(c, id) : null;
    return r ? c.json(r) : nothing(c);
  });

  // Resolve or dismiss: open reports only, one decision each, logged. On a photo's report (EVENT26) resolve removes the
  // photo and dismiss keeps it (back on the page, and the reasons dismissed can't hide it again), and every open report on it
  // is closed the same way. The body must say which (`photo`), so an HQ from before photos, whose buttons only close a
  // report, changes nothing. Keep closes only the reasons staff say they read (`seen`) and is taken back if any other is open:
  // a new report waits for the photo's row, so none lands after that count. Its row is held first, so two decisions on it take turns. Its file goes after the commit, and the host's
  // Admins hear in their inbox: with the report's reason, never the reporter or the staff note.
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
      const photoId = x.r.photoId;
      if (!photoId && b.photo) return fail(c, 409, "notPhoto", "This report isn't about a photo.");
      if (photoId && (b.photo !== (action === "resolve" ? "remove" : "keep") || (b.photo === "keep" && !b.seen))) return fail(c, 409, "choosePhoto", "This report is about a photo. Choose Remove photo or Keep it. If you can't see those, update Orbit HQ.");
      const open = photoId ? and(eq(reports.photoId, photoId), eq(reports.status, "open")) : undefined;
      let gone: Awaited<ReturnType<typeof removePhoto>> = null;
      const done = await db.transaction(async (tx) => {
        if (photoId) await tx.select({ id: eventPhotos.id }).from(eventPhotos).where(eq(eventPhotos.id, photoId)).for("update");
        const [r] = await tx.select().from(reports).where(eq(reports.id, id)).for("update");
        if (!r) return "missing" as const;
        if (r.status !== "open") return "decided" as const;
        if (photoId && action === "resolve") gone = await removePhoto(tx, r.eventId!, photoId, actor, at());
        if (photoId && action === "dismiss") await keepPhoto(tx, photoId);
        await tx
          .update(reports)
          .set({ status: action === "resolve" ? "resolved" : "dismissed", staffNote: b.note || null, decidedBy: actor, decidedAt: at() })
          .where(photoId ? and(open, action === "dismiss" ? inArray(reports.reason, b.seen!) : undefined) : eq(reports.id, id));
        if (photoId && (await tx.$count(reports, open))) throw new Unseen();
        // A person report names them in the data only, so it stays off their People page.
        await tx.insert(auditLog).values({
          actorId: actor,
          action: `reports.${action}`,
          targetHost: r.hostId,
          reason: b.note || null,
          data: { reportId: id, eventId: r.eventId, ...(r.subjectUserId ? { subjectUserId: r.subjectUserId } : {}), ...(photoId && { photoId }) },
          at: at(),
        });
        return "ok" as const;
      }).catch((e) => {
        if (e instanceof Unseen) return "unseen" as const;
        throw e;
      });
      if (done === "missing") return nothing(c);
      if (done === "decided") return fail(c, 409, "decided", "That report has already been dealt with.");
      if (done === "unseen") return fail(c, 409, "newReason", "Someone reported this photo again. Read it before you decide.");
      const off = gone as Awaited<ReturnType<typeof removePhoto>>; // set in the transaction, which TypeScript doesn't follow
      if (photoId) await tidyPhoto(db, media, photoId);
      if (off?.fresh) {
        const reason = x.r.reason === "inPhoto" ? "Someone in it asked" : REPORT_REASON_LABELS[x.r.reason];
        await tellTakenOff(db, notify, hostOf(x), { eventId: x.r.eventId!, title: x.eventTitle!, what: "photo", reason });
      }
      return c.json(await detail(c, id));
    });

  return app;
}
