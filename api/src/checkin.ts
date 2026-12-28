import { and, asc, count, desc, eq, gt, gte, ilike, inArray, lte, ne, or, type SQL, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import {
  type CheckedIn, type CheckInEvent, type CheckInEventPage, type CheckInEvents, CheckInTotal, CODE_ALPHABET, CODE_LENGTH, type DoorGuest, type DoorGuests, Scan,
  readContact, type ScanRefusal, type ScanResult, StaffUndo,
} from "@orbit/contract";
import type { Db } from "./db/index.ts";
import { auditLog, bookings, events, hosts, users } from "./db/schema.ts";
import { fail, invalid, isUuid, listPage, type Notify, parse, signedIn, type Tx } from "./http.ts";
import { realHost } from "./auth/review.ts";
import { changeable, eventAs, holdersOf, isOwn, onHost, ownBooking, ownHost, requirePage, type StaffEnv } from "./roles/access.ts";
import { CREW_TOO, doorClosed } from "./roles/rules.ts";

// Check-in at the door (X5; Orbit flows: Event day). Its host's Admins and Desk (a crew seat on the host itself), and the
// event's own lead and Crew (B11), scan a ticket, admit a group's count and undo a mis-tap: a seat on one event works
// that event's door only, until it closes. Every write locks the booking row for update, so two phones on one ticket
// never count anyone twice. Galaxy (holders of Hosts) sees the doors and can undo, logged with a reason. Tokens (qr,
// code) are never logged.

type Deps = { db: Db; notify: Notify; secret: string; now?: () => number };
type Row = typeof bookings.$inferSelect;

const HOUR = 3600_000, DAY = 24 * HOUR;
const GUESTS_CAP = 500; // ponytail: one read, no paging; a page when an event has thousands of bookings
const FOUND_CAP = 50;
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

const REFUSED: Record<ScanRefusal, string> = {
  unknown: "No ticket matches this. Check the code and try again.",
  wrongEvent: "This ticket is for another event.",
  cancelled: "Cancelled: not valid.",
  early: "Too early: check-in opens 24 hours before the start.",
  ended: "Check-in for this event has closed.",
};

// The door: from 24 hours before the start to 3 hours after the end (as host/src/launch/day.ts checkInOpen).
// Its close is when every seat on the event ends too (roles/rules.ts, doorClosed).
export const doorShut = (e: { startsAt: Date | null; endsAt: Date | null }, now: number): "early" | "ended" | null => {
  if (!e.startsAt || !e.endsAt || now < e.startsAt.getTime() - DAY) return "early";
  return doorClosed(e, now) ? "ended" : null;
};
// Why a booking can't be let in now, in the scanner's order: cancelled, then the door.
const refusal = (b: Row, e: { startsAt: Date | null; endsAt: Date | null }, now: number): ScanRefusal | null =>
  b.status !== "confirmed" ? "cancelled" : doorShut(e, now);

// What was typed or scanned, as a lookup: the 32-character QR as is, or the 8-character code without spaces or dashes.
export const ticketBy = (text: string): SQL | null => {
  const t = text.trim();
  if (/^[A-Za-z0-9_-]{32}$/.test(t)) return eq(bookings.qr, t);
  const code = t.replace(/[\s-]/g, "").toUpperCase();
  return CODE.test(code) ? eq(bookings.code, code) : null;
};
const CODE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

// The count the door last saw is stale: someone else changed it. Same total as asked is no change at all (a retry).
const stale = (b: Row, from: number, total: number) => b.admitted !== total && b.admitted !== from;
const CHANGED = "Someone else changed this ticket's count. Check how many are here and try again.";

// How many a ticket lets in: its holder alone on a hackathon team's (APP23), as each teammate has their own.
const seatsOf = (b: Row) => (b.teamName ? 1 : b.quantity);
const guestOf = (b: Row, name: string | null): DoorGuest => ({
  id: b.id, name, quantity: seatsOf(b), admitted: b.admitted, checkedInAt: b.checkedInAt?.toISOString() ?? null,
  ...(b.teamName && { team: { name: b.teamName, lead: !b.parentId, open: b.quantity - 1 } }),
});
// The same with who a fest's booker is bringing (APP18): the host's door only. Galaxy's reads never carry them.
const atDoor = (b: Row, name: string | null): DoorGuest => ({ ...guestOf(b, name), ...(b.names.length && { names: b.names }) });
const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

// A booking of this host's events, locked for update, with its event's times.
const locked = async (tx: Tx, where: SQL) =>
  (
    await tx
      .select({ b: bookings, hostId: events.hostId, startsAt: events.startsAt, endsAt: events.endsAt })
      .from(bookings)
      .innerJoin(events, eq(events.id, bookings.eventId))
      .where(where)
      .for("update", { of: bookings })
  )[0];

// Up to `total` (never down, never past the ticket). The first time anyone is in sets when and who.
const raise = async (tx: Tx, b: Row, total: number, by: string, at: Date) => {
  const next = Math.min(Math.max(b.admitted, total), seatsOf(b));
  if (next === b.admitted) return b;
  const [row] = await tx
    .update(bookings)
    .set({ admitted: next, checkedInAt: b.checkedInAt ?? at, checkedInBy: b.checkedInBy ?? by })
    .where(eq(bookings.id, b.id))
    .returning();
  return row!;
};
// Down to `total` (never up). Nobody in clears when and who.
const lower = async (tx: Tx, b: Row, total: number) => {
  const next = Math.min(b.admitted, total);
  if (next === b.admitted) return b;
  const [row] = await tx
    .update(bookings)
    .set({ admitted: next, ...(next === 0 ? { checkedInAt: null, checkedInBy: null } : {}) })
    .where(eq(bookings.id, b.id))
    .returning();
  return row!;
};

const nameOf = async (db: Db | Tx, id: string | null) =>
  id ? ((await db.select({ name: users.name }).from(users).where(eq(users.id, id)))[0]?.name ?? null) : null;

// Booked seats and how many are in, confirmed bookings only, per event.
const counts = async (db: Db, ids: string[]) => {
  const rows = ids.length
    ? await db
        .select({ id: bookings.eventId, booked: sql<number>`sum(${bookings.quantity})::int`, in: sql<number>`sum(${bookings.admitted})::int` })
        .from(bookings)
        .where(and(inArray(bookings.eventId, ids), eq(bookings.status, "confirmed")))
        .groupBy(bookings.eventId)
    : [];
  return new Map(rows.map((r) => [r.id, { booked: r.booked, in: r.in }]));
};

export function checkInRoutes({ db, notify, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());

  // Who the person is on the event, if they work its door (eventAs), with the event and its host; the host in the path
  // is the event's own, or it's the usual 404. Writes need a live or paused host.
  // ponytail: the seat is read before the transaction, not again under it; a removal landing mid-scan lets that one scan through.
  const door = async (c: Context<StaffEnv>, eventId: string, write: boolean) => {
    const t = await eventAs(db, eventId, c.var.user.id, now(), CREW_TOO);
    if (!t || t.host.id !== c.req.param("hostId")) return nothing(c);
    if (write && !changeable(t.host)) return fail(c, 409, "hostClosed", "This host can't change anything right now.");
    return t;
  };

  // POST /hosts/:hostId/check-in/scan {eventId, text}: always 200 with a result; a refusal names nobody.
  app.post("/hosts/:hostId/check-in/scan", auth, async (c) => {
    const b = await parse(c, Scan);
    if (!b) return invalid(c);
    const t = await door(c, b.eventId, true);
    if (t instanceof Response) return t;
    const { host, event: e } = t;
    const by = ticketBy(b.text);
    const no = (r: ScanRefusal): ScanResult => ({ result: r, message: REFUSED[r] });
    const userId = c.var.user.id;
    const out = !by
      ? no("unknown")
      : await db.transaction(async (tx): Promise<ScanResult> => {
          const r = await locked(tx, by);
          if (!r || r.hostId !== host.id) return no("unknown");
          if (r.b.eventId !== e.id) return no("wrongEvent");
          const why = refusal(r.b, r, now());
          if (why) return no(why);
          const name = await nameOf(tx, r.b.userId);
          if (r.b.admitted >= seatsOf(r.b)) return { result: "already", guest: atDoor(r.b, name), by: firstName(await nameOf(tx, r.b.checkedInBy)) };
          if (seatsOf(r.b) > 1) return { result: "ask", guest: atDoor(r.b, name) };
          return { result: "in", guest: guestOf(await raise(tx, r.b, 1, userId, at()), name) };
        });
    return c.json(out);
  });

  // Admit and undo: a booking of an event whose door the person works, locked, refused as the scan would (cancelled,
  // door shut).
  const change = (path: "admit" | "undo") =>
    app.post(`/hosts/:hostId/check-in/:bookingId/${path}`, auth, async (c) => {
      const b = await parse(c, CheckInTotal);
      if (!b) return invalid(c);
      const id = c.req.param("bookingId");
      if (!isUuid(id)) return nothing(c);
      const [bk] = await db.select({ eventId: bookings.eventId }).from(bookings).where(eq(bookings.id, id));
      if (!bk) return nothing(c);
      const t = await door(c, bk.eventId, true);
      if (t instanceof Response) return t;
      const done = await db.transaction(async (tx) => {
        const r = await locked(tx, and(eq(bookings.id, id), eq(bookings.eventId, t.event.id), eq(events.hostId, t.host.id))!);
        if (!r) return null;
        const why = refusal(r.b, r, now());
        if (why) return why;
        if (stale(r.b, b.from, b.total)) return { changed: r.b };
        return path === "admit" ? raise(tx, r.b, b.total, c.var.user.id, at()) : lower(tx, r.b, b.total);
      });
      if (!done) return nothing(c);
      if (typeof done === "string") return fail(c, 409, done, REFUSED[done]);
      if ("changed" in done) return fail(c, 409, "changed", CHANGED, { guest: atDoor(done.changed, await nameOf(db, done.changed.userId)) });
      return c.json(atDoor(done, await nameOf(db, done.userId)));
    });
  change("admit");
  change("undo");

  // GET /hosts/:hostId/events/:eventId/guests?q=: by part of a name (the booker's, someone they're bringing, or their team's), or by a whole phone number, email or code (2
// characters at least), or everyone. Contacts match only in full, so the list can't be searched for them a digit at a time.
  app.get("/hosts/:hostId/events/:eventId/guests", auth, async (c) => {
    const t = await door(c, c.req.param("eventId"), false);
    if (t instanceof Response) return t;
    const e = t.event;
    const q = (c.req.query("q") ?? "").trim();
    if (q.length === 1 || q.length > 100 || CONTROL.test(q)) return invalid(c);
    let match: SQL | undefined;
    if (q) {
      const to = readContact(q);
      const contact =
        to === null || to === "abroad" ? undefined
        : to.kind === "email" ? eq(users.email, to.email)
        : /^[\d\s+-]+$/.test(q) ? eq(users.phone, to.e164) : undefined;
      const code = q.replace(/[\s-]/g, "").toUpperCase();
      const part = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      match = or(ilike(users.name, part), sql`exists (select 1 from jsonb_array_elements_text(${bookings.names}) n where n ilike ${part})`, ilike(bookings.teamName, part), contact, CODE.test(code) ? eq(bookings.code, code) : undefined);
    }
    const rows = await db
      .select({ b: bookings, name: users.name })
      .from(bookings)
      .innerJoin(users, eq(users.id, bookings.userId))
      .where(and(eq(bookings.eventId, e.id), eq(bookings.status, "confirmed"), match))
      .orderBy(asc(users.name), asc(bookings.createdAt))
      .limit(q ? FOUND_CAP : GUESTS_CAP);
    const n = (await counts(db, [e.id])).get(e.id) ?? { booked: 0, in: 0 };
    const out: DoorGuests = { guests: rows.map((r) => atDoor(r.b, r.name)), ...n, title: e.title, minAge: e.minAge };
    return c.json(out);
  });

  // ---------- Galaxy: Hosts ----------
  const hostsOnly = requirePage(db, now, "check-in");
  const eventOut = (e: { id: string; title: string; hostId: string; hostName: string; startsAt: Date | null; endsAt: Date | null }, n?: { booked: number; in: number }): CheckInEvent => ({
    id: e.id, title: e.title, hostId: e.hostId, hostName: e.hostName, startsAt: e.startsAt!.toISOString(), endsAt: e.endsAt!.toISOString(),
    booked: n?.booked ?? 0, in: n?.in ?? 0,
  });
  const eventCols = { id: events.id, title: events.title, hostId: events.hostId, hostName: hosts.name, startsAt: events.startsAt, endsAt: events.endsAt };

  // GET /galaxy/check-in?page=: events whose door is open, or that ended in the last 7 days; latest start first.
  app.get("/galaxy/check-in", auth, hostsOnly, async (c) => {
    const { page, limit, offset } = listPage(c);
    const where = and(ne(events.status, "draft"), lte(events.startsAt, new Date(now() + DAY)), gte(events.endsAt, new Date(now() - 7 * DAY)), realHost(events.hostId));
    const rows = await db.select(eventCols).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(where).orderBy(desc(events.startsAt), events.id).limit(limit).offset(offset);
    const [total] = await db.select({ n: count() }).from(events).where(where);
    const n = await counts(db, rows.map((r) => r.id));
    const out: CheckInEvents = { events: rows.map((r) => eventOut(r, n.get(r.id))), total: total!.n, page, pageSize: limit };
    return c.json(out);
  });

  // GET /galaxy/check-in/:eventId: who's in, latest first.
  app.get("/galaxy/check-in/:eventId", auth, hostsOnly, async (c) => {
    const id = c.req.param("eventId");
    const [e] = isUuid(id) ? await db.select(eventCols).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(and(eq(events.id, id), ne(events.status, "draft"))) : [];
    if (!e) return nothing(c);
    const rows = await db
      .select({ b: bookings, name: users.name })
      .from(bookings)
      .innerJoin(users, eq(users.id, bookings.userId))
      .where(and(eq(bookings.eventId, e.id), eq(bookings.status, "confirmed"), gt(bookings.admitted, 0)))
      .orderBy(desc(bookings.checkedInAt))
      .limit(GUESTS_CAP);
    const byIds = [...new Set(rows.map((r) => r.b.checkedInBy).filter((x): x is string => !!x))];
    const who = new Map(byIds.length ? (await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, byIds))).map((u) => [u.id, u.name]) : []);
    const guests: CheckedIn[] = rows.map((r) => ({ ...guestOf(r.b, r.name), by: r.b.checkedInBy ? (who.get(r.b.checkedInBy) ?? null) : null }));
    await db.insert(auditLog).values({ actorId: c.var.actor.id, action: "checkin.view", targetHost: e.hostId, data: { eventId: e.id }, at: at() });
    const out: CheckInEventPage = { event: eventOut(e, (await counts(db, [e.id])).get(e.id)), guests };
    return c.json(out);
  });

  // POST /galaxy/check-in/:bookingId/undo {from, total, reason}: any time, logged, and every holder of Hosts is told
  // (in the same transaction, so a failed notice can't follow a committed undo). A stale `from` is refused as at the door. Staff
  // never act on a host they're on (Roles flow), or their own booking.
  app.post("/galaxy/check-in/:bookingId/undo", auth, hostsOnly, async (c) => {
    const b = await parse(c, StaffUndo);
    if (!b) return invalid(c);
    const id = c.req.param("bookingId");
    const [found] = isUuid(id) ? await db.select({ hostId: events.hostId, userId: bookings.userId }).from(bookings).innerJoin(events, eq(events.id, bookings.eventId)).where(eq(bookings.id, id)) : [];
    if (!found) return nothing(c);
    if (await isOwn(db, c.var.user, found.userId)) return ownBooking(c);
    if (await onHost(db, found.hostId, c.var.user, now())) return ownHost(c);
    const actor = c.var.actor.id;
    const told = await holdersOf(db, ["check-in"], at());
    const done = await db.transaction(async (tx) => {
      const r = (await locked(tx, eq(bookings.id, id)))!;
      if (stale(r.b, b.from, b.total)) return { stale: r.b };
      const row = await lower(tx, r.b, b.total);
      if (row.admitted !== r.b.admitted) {
        await tx.insert(auditLog).values({
          actorId: actor, action: "checkin.undo", targetUser: row.userId, targetHost: r.hostId, reason: b.reason,
          data: { bookingId: row.id, from: r.b.admitted, to: row.admitted }, at: at(),
        });
        for (const userId of told) await notify({ to: { userId }, kind: "staffRiskyAction", data: { action: "checkin.undo", hostId: r.hostId, reason: b.reason, by: actor } }, tx);
      }
      return { row };
    });
    if (done.stale) return fail(c, 409, "changed", CHANGED, { guest: guestOf(done.stale, await nameOf(db, done.stale.userId)) });
    return c.json(guestOf(done.row!, await nameOf(db, done.row!.userId)));
  });

  return app;
}
