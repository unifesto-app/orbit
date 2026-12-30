import { and, asc, count, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { CancelEvent, EditEventDetails, EventStatus, StaffReason, type StaffEvent, type StaffEvents } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { auditLog, bookings, events, hosts, payments, ticketTypes } from "../db/schema.ts";
import { seatsTaken } from "../bookings.ts";
import { fail, invalid, isUuid, listPage, type Notify, parse, pgCode, signedIn } from "../http.ts";
import { realHost } from "../auth/review.ts";
import type { Media } from "../media.ts";
import { adminsOf, onHost, ownBooking, ownBy, ownHost, requirePage, type StaffEnv, tell } from "../roles/access.ts";
import { sayStaff } from "../hosts/routes.ts";
import { dropQuestion } from "../questions.ts";
import type { Razorpay } from "../payments/razorpay.ts";
import { startNoticeJobs } from "../notifications.ts";
import { tellShows } from "../shows.ts";
import { latestAsk } from "../slots/asks.ts";
import { dropPhoto, photosOf, removePhoto, toStaffPhoto } from "./after.ts";
import { cancelling, cancelRefused, sawOther, sendBack, tellHolders, toTeamEvent, toTicket } from "./routes.ts";
import { kindColumns, UNPUBLISHED } from "./rules.ts";
import { seriesOne } from "./series.ts";

// Galaxy's Events (X1), for holders of Hosts: every host's events, one with its tickets, and staff's two moves on a
// published one: back to draft while nobody has booked, or cancel with a reason (the host's own cancel, `cancelling`, paid
// tickets refunded in full).
// Each move is logged and told to the host's Admins and every holder of Events, as the host tools do (`sayStaff`). Staff never act on
// a host they're on (Roles flow).

type Deps = { db: Db; notify: Notify; secret: string; now?: () => number; razorpay?: Razorpay; media?: Media };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Event = typeof events.$inferSelect;

const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");

export function galaxyEventsRoutes({ db, notify, secret, razorpay: rz, media, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const eventsOnly = requirePage(db, now, "events");
  const at = () => new Date(now());

  // GET /galaxy/events?status=&host=&q=&page=: newest first, each with its host and confirmed tickets. `q` (2+) is a
  // title, any part of it, or an exact slug; not logged, as the host search isn't.
  app.get("/galaxy/events", auth, eventsOnly, async (c) => {
    const status = c.req.query("status"), host = c.req.query("host"), q = (c.req.query("q") ?? "").trim();
    if (status && !EventStatus.safeParse(status).success) return invalid(c);
    if (host && !isUuid(host)) return invalid(c);
    if (q.length === 1) return fail(c, 400, "invalid", "Type at least 2 characters.");
    const found = q && or(ilike(events.title, `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`), eq(events.slug, q.toLowerCase()));
    const where = and(...([status && eq(events.status, status as EventStatus), host && eq(events.hostId, host), found, !host && !q && realHost(events.hostId)].filter(Boolean) as SQL[]));
    const { page, limit, offset } = listPage(c);
    const rows = await db
      .select({
        id: events.id, slug: events.slug, title: events.title, status: events.status, startsAt: events.startsAt, city: events.city, createdAt: events.createdAt,
        hostId: hosts.id, hostName: hosts.name,
        sold: sql<number>`(select coalesce(sum(${bookings.quantity}), 0)::int from ${bookings} where ${bookings.eventId} = ${events.id} and ${bookings.status} = 'confirmed')`,
      })
      .from(events)
      .innerJoin(hosts, eq(hosts.id, events.hostId))
      .where(where)
      .orderBy(desc(events.createdAt), desc(events.id))
      .limit(limit)
      .offset(offset);
    const [total] = await db.select({ n: count() }).from(events).where(where);
    const out: StaffEvents = {
      events: rows.map(({ hostId, hostName, startsAt, createdAt, ...e }) => ({
        ...e, startsAt: startsAt?.toISOString() ?? null, createdAt: createdAt.toISOString(), host: { id: hostId, name: hostName },
      })),
      total: total!.n,
      page,
      pageSize: limit,
    };
    return c.json(out);
  });

  // GET /galaxy/events/:id
  app.get("/galaxy/events/:id", auth, eventsOnly, async (c) => {
    const id = c.req.param("id");
    const [row] = isUuid(id) ? await db.select().from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(eq(events.id, id)) : [];
    if (!row) return nothing(c);
    const { events: e, hosts: h } = row;
    const tiers = await db.select().from(ticketTypes).where(eq(ticketTypes.eventId, e.id)).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt));
    const sold = await seatsTaken(db, tiers.map((t) => t.id));
    const [booked] = await db.select({ n: count() }).from(bookings).where(eq(bookings.eventId, e.id));
    const { onlineLink: _private, ...event } = toTeamEvent(e, h.visibility, null, await latestAsk(db, e.id), await seriesOne(db, e)); // for ticket holders only
    const out: StaffEvent = {
      event,
      host: { id: h.id, name: h.name, slug: h.slug },
      tickets: tiers.map((t) => ({ ...toTicket(t), sold: sold.get(t.id) ?? 0 })),
      bookings: booked!.n,
      questions: e.questions,
      photos: (await photosOf(db, e.id)).map(toStaffPhoto),
      winners: e.after.winners ?? [], // as stored, whatever the page shows
    };
    return c.json(out);
  });

  // One move on one event, under the event's lock: `step` answers the columns to write or a refusal; the change and its
  // audit row land together, then the host's Admins and every holder of Hosts hear of it, with the reason.
  const act = async (c: Context<StaffEnv>, action: string, reason: string, step: (tx: Tx, cur: Event) => Promise<Response | Partial<typeof events.$inferInsert>>) => {
    const id = c.req.param("id") ?? "";
    const [found] = isUuid(id) ? await db.select({ hostId: events.hostId }).from(events).where(eq(events.id, id)) : [];
    if (!found) return nothing(c);
    if (await onHost(db, found.hostId, c.var.user, now())) return ownHost(c);
    const actor = c.var.actor.id;
    const done = await db.transaction(async (tx) => {
      const [cur] = await tx.select().from(events).where(eq(events.id, id)).for("update");
      const set = await step(tx, cur!);
      if (set instanceof Response) return set;
      const [row] = await tx.update(events).set({ ...set, updatedAt: at() }).where(eq(events.id, id)).returning();
      await tx.insert(auditLog).values({ actorId: actor, action, targetHost: cur!.hostId, reason, data: { eventId: id, from: cur!.status }, at: at() });
      return row!;
    });
    if (done instanceof Response) return done;
    const [h] = await db.select({ name: hosts.name, visibility: hosts.visibility }).from(hosts).where(eq(hosts.id, done.hostId));
    await sayStaff(db, notify, at(), { id: done.hostId, name: h!.name }, "eventTakenDown", { eventId: id, title: done.title, action, reason }, action, reason, actor, "events");
    return c.json(toTeamEvent(done, h!.visibility, null, await latestAsk(db, done.id)));
  };

  // POST /galaxy/events/:id/unpublish: published back to draft, only while it has never had a booking (a cancelled one
  // included: its holder has a ticket for an event that was live). Its first publish time is kept, as a republish keeps it.
  app.post("/galaxy/events/:id/unpublish", auth, eventsOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    return act(c, "events.unpublish", b.reason, async (tx, cur) => {
      if (cur.status !== "published") return fail(c, 409, "notNow", `You can't unpublish an event that is ${cur.status}.`);
      const [booked] = await tx.select({ id: bookings.id }).from(bookings).where(eq(bookings.eventId, cur.id)).limit(1);
      if (booked) return fail(c, 409, "hasBookings", "People have booked this event, so it can't go back to draft. Cancel it instead.");
      return UNPUBLISHED;
    });
  });

  // POST /galaxy/events/:id/cancel: as the host's own cancel, with staff as who cancelled it: the host is charged the
  // same (B50, owner 9 Dec), and its Money says "cancelled by Orbit" (cancelledAs). Never by staff with a paid ticket to
  // it, on this account or another of theirs (ownBy): the cancel sends theirs back in full, fee included, past any
  // refund window.
  app.post("/galaxy/events/:id/cancel", auth, eventsOnly, async (c) => {
    const b = await parse(c, CancelEvent);
    if (!b) return invalid(c);
    const id = c.req.param("id");
    const [mine] = isUuid(id)
      ? await db.select({ id: payments.id }).from(payments).where(and(eq(payments.eventId, id), eq(payments.status, "paid"), ownBy(c.var.user, payments.userId))).limit(1)
      : [];
    if (mine) return ownBooking(c);
    let back: string[] = [];
    let job = "";
    let off: Event[] = [];
    const res = await act(c, "events.cancel", b.reason, async (tx, cur) => {
      const when = at();
      const r = await cancelling(tx, cur, c.var.actor.id, "orbit", b.reason, when, b);
      if ("error" in r) return cancelRefused(c, r.error, cur.status);
      back = r.back;
      // No hostName: staff cancelled it, so it comes from Orbit (the host's Admins hear by eventTakenDown).
      job = await tellHolders(tx, cur.id, r.holders, r.back, { title: cur.title, reason: b.reason }, when);
      off = [cur];
      return r.set;
    }).catch(sawOther(c));
    if (res.status === 200) {
      tellShows(db, notify, "cancelled", off, { orbit: true });
      sendBack(db, rz, notify, back, now);
      startNoticeJobs(db, notify, [job], now);
    }
    return res;
  });

  // POST /galaxy/events/:id/questions/:questionId/remove {reason}: a question Orbit shouldn't ask (EVENT18) goes, with every
  // answer to it on a booking or an order, from this event and every other date of its series (dropQuestion). Answers the
  // event's questions; staff never read an answer. Logged once, with how many dates it came off.
  // ponytail: the host isn't told.
  app.post("/galaxy/events/:id/questions/:questionId/remove", auth, eventsOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const id = c.req.param("id");
    const [found] = isUuid(id) ? await db.select({ hostId: events.hostId }).from(events).where(eq(events.id, id)) : [];
    if (!found) return nothing(c);
    if (await onHost(db, found.hostId, c.var.user, now())) return ownHost(c);
    const run = () => db.transaction(async (tx) => {
      const r = await dropQuestion(tx, id, c.req.param("questionId"));
      if (r) await tx.insert(auditLog).values({ actorId: c.var.actor.id, action: "events.question", targetHost: found.hostId, reason: b.reason, data: { eventId: id, ask: r.ask, dates: r.dates, ...(r.seriesId && { seriesId: r.seriesId }) }, at: at() });
      return r;
    });
    const done = await run().catch((e) => (pgCode(e) === "40P01" ? run() : Promise.reject(e))); // a deadlock (dropQuestion): Postgres rolled it all back
    return done ? c.json({ questions: done.questions }) : nothing(c);
  });

  // EVENT26: a photo or the winners off an event's page, with a reason and no report. Logged, and told to the host's Admins in
  // their inbox alone. `step` answers what the event has left, null when there's nothing to remove, and whether this did it.
  const takeOff = async <T extends object>(c: Context<StaffEnv>, what: "photo" | "winners", step: (tx: Tx, id: string) => Promise<{ left: T; fresh: boolean; data?: object } | null>) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const id = c.req.param("id") ?? "";
    const [found] = isUuid(id) ? await db.select({ hostId: events.hostId, title: events.title }).from(events).where(eq(events.id, id)) : [];
    if (!found) return nothing(c);
    if (await onHost(db, found.hostId, c.var.user, now())) return ownHost(c);
    const done = await db.transaction(async (tx) => {
      const r = await step(tx, id);
      if (r?.fresh) await tx.insert(auditLog).values({ actorId: c.var.actor.id, action: what === "photo" ? "events.photo" : "events.winners", targetHost: found.hostId, reason: b.reason, data: { eventId: id, ...r.data }, at: at() });
      return r;
    });
    if (!done) return nothing(c);
    if (done.fresh) await tell(notify, await adminsOf(db, found.hostId), "takenOff", { ...found, eventId: id, what, reason: b.reason });
    return c.json(done.left);
  };

  // POST /galaxy/events/:id/photos/:photoId/remove {reason}: answers the event's photos. Its open reports stay open, for
  // holders of Queues to close.
  app.post("/galaxy/events/:id/photos/:photoId/remove", auth, eventsOnly, async (c) => {
    const pid = c.req.param("photoId");
    if (!isUuid(pid)) return nothing(c);
    let link = "";
    const res = await takeOff(c, "photo", async (tx, id) => {
      const r = await removePhoto(tx, id, pid, c.var.actor.id, at());
      if (r) link = r.link;
      return r && { left: { photos: (await photosOf(tx, id)).map(toStaffPhoto) }, fresh: r.fresh, data: { photoId: pid } };
    });
    if (res.status === 200) await dropPhoto(media, c.req.param("id"), link);
    return res;
  });

  // POST /galaxy/events/:id/winners/remove {reason}: the audit row keeps who they were.
  app.post("/galaxy/events/:id/winners/remove", auth, eventsOnly, (c) =>
    takeOff(c, "winners", async (tx, id) => {
      const [cur] = await tx.select({ after: events.after }).from(events).where(eq(events.id, id)).for("update");
      const { winners, ...after } = cur!.after;
      if (!winners?.length) return null;
      await tx.update(events).set({ after, updatedAt: at() }).where(eq(events.id, id));
      return { left: { winners: [] }, fresh: true, data: { winners } };
    }),
  );

  // PATCH /galaxy/events/:id/details: what the category's page shows, the meetup's inRoom switch (start lock or not:
  // staff fix what hosts can't) the age and the languages, merged as the host's PATCH does (kindColumns). Page content, so no reason and nobody told; the audit row keeps what
  // was sent, and the languages a typed line gave.
  app.patch("/galaxy/events/:id/details", auth, eventsOnly, async (c) => {
    const b = await parse(c, EditEventDetails);
    if (!b) return invalid(c);
    const id = c.req.param("id");
    const [found] = isUuid(id) ? await db.select({ hostId: events.hostId }).from(events).where(eq(events.id, id)) : [];
    if (!found) return nothing(c);
    if (await onHost(db, found.hostId, c.var.user, now())) return ownHost(c);
    const row = await db.transaction(async (tx) => {
      const [cur] = await tx.select().from(events).where(eq(events.id, id)).for("update");
      const kind = kindColumns(cur!, b);
      const [row] = await tx.update(events).set({ ...b, ...kind, updatedAt: at() }).where(eq(events.id, id)).returning();
      await tx.insert(auditLog).values({ actorId: c.var.actor.id, action: "events.details", targetHost: row!.hostId, data: { eventId: id, ...b, ...(kind.languages && { languages: kind.languages }) }, at: at() });
      return row!;
    });
    const [h] = await db.select({ visibility: hosts.visibility }).from(hosts).where(eq(hosts.id, row.hostId));
    return c.json(toTeamEvent(row, h!.visibility, null, await latestAsk(db, row.id)));
  });

  return app;
}
