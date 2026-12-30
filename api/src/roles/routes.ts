import { and, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lte, ne, notLike, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import {
  EditRole,
  type EventTeam,
  GrantRoles,
  InviteAdmin,
  InviteStaff,
  InviteToEvent,
  type GalaxyPeople,
  type GalaxyPerson,
  type GalaxyPersonFile,
  type InviteState,
  Lift,
  type MyStaffInvite,
  type NoticeKind,
  readPhone,
  SaveRole,
  STAFF_PAGES,
  type StaffPage,
  type StaffGrant,
  type StaffInvite,
  StaffReason,
  StartHost,
  Suspend,
} from "@orbit/contract";
import type { Store } from "../auth/store.ts";
import type { Db } from "../db/index.ts";
import { auditLog, documents, events, hosts, hostSlugs, sessions, signatures, staffGrants, staffInvites, staffRoles, teamRoles, users } from "../db/schema.ts";
import { askedPage, contactOf, type Env, fail, invalid, isUuid, type Notify, listPage, parse, signedIn, taken } from "../http.ts";
import {
  activePages,
  actorOf,
  adminsOf,
  changeable,
  endInvite,
  eventTeamOf as eventTeamOf_,
  holdersOf,
  maskContact,
  masked,
  holdIfUnanswered,
  liftHostsOf,
  lock,
  person,
  type StaffEnv,
  requirePage,
  teamOf as teamOf_,
  tell,
} from "./access.ts";
import { closeWithSeat, seatHeld, tellClosed } from "../hosts/owner.ts";
import { slugFor } from "../slugs.ts";
import { isReview } from "../auth/review.ts";
import { OPEN, type SendPolicy } from "../auth/codes.ts";
import { tellWaiting } from "../broadcasts.ts";
import { askToSign } from "../sign/routes.ts";
import { fill, notWinAnsi } from "../sign/rules.ts";
import {
  acceptInviteRule,
  acceptRule,
  addRule,
  confirmRule,
  confirmSeatRule,
  declineRule,
  doorClosed,
  endRule,
  endSeatRule,
  eventInviteRule,
  expired,
  holds,
  INVITE_DAYS,
  inviteOpen,
  inviteRule,
  inviteState,
  managesSeat,
  roleRule,
  suspendRule,
  waiting,
  withdrawRule,
} from "./rules.ts";

// Hosts and their teams, and Galaxy's staff and People tools (Orbit flows: Roles, Hosts and Galaxy).

type Deps = { db: Db; store: Store; notify: Notify; secret: string; now?: () => number; codes?: SendPolicy };
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const HOSTS_PER_DAY = 5;
const INVITES_PER_DAY = 20; // per inviter; and 1 a day per address, so the invite email is no relay
const EVENT_INVITES_PER_DAY = 10; // event invites to one address, from any host
const DAY = 24 * 3600 * 1000;
const IST = 5.5 * 3600 * 1000; // India is UTC+5:30, with no daylight saving
const HEAVY_PAGES = 20; // 1,000 accounts: a day of honest support work rarely pages this far
const SEARCH_PAGE = 20; // a page of a people search never shows more contacts than one search does

const ERRORS: Record<string, [403 | 404 | 409, string]> = {
  forbidden: [404, "There's nothing here."],
  self: [403, "Staff never act on themselves. Ask another staff member with this access."],
  owner: [403, "The platform owner can't be changed here."],
  needsStaff: [403, "Acting on a staff account needs Staff access as well as People."],
  notWaiting: [409, "That's no longer waiting."],
  notOpen: [409, "That has already ended."],
  accepted: [409, "They accepted while you were looking. They're on the team now."],
  notFound: [404, "That invite isn't for this account, or has gone."],
  notAccepted: [409, "They haven't accepted yet."],
  lapsed: [409, "That invite lapsed after 14 days. Send a new one."],
  notOwner: [403, "Only the platform owner makes, edits and retires roles."],
  inUse: [409, "People hold this role, or are waiting for it. Take it from each of them first."],
  reviewAccount: [409, "That's a demo account for app review. It can't have staff access."],
  hasRoles: [409, "That account already has, or is waiting for, every role this invite gives."],
  invited: [409, "There's already an open invite to them. Withdraw it to send a new one."],
  inviteLapsed: [409, "This invite lapsed after 14 days. Ask for a new one."],
  inviteGone: [409, "This invite can't be accepted any more. Ask for a new one."],
  leaving: [409, "Your account is set to be deleted. Keep it in the Orbit app, then accept."],
  noAccount: [409, "No Orbit account has this email yet. Invite their phone number."],
  adminOnly: [403, "Only an Admin adds an Event lead."],
  eventOver: [409, "Check-in for this event has closed, and its team with it."],
  eventCancelled: [409, "This event is cancelled."],
};
const refuse = (c: Context, error: string) => fail(c, ERRORS[error]![0], error, ERRORS[error]![1]);

// Thrown by startHost for an account with neither phone nor email: the Admin seat needs a contact.
export class NoContact extends Error {}
export const noContact = (c: Context) => fail(c, 409, "noContact", "They need a phone or email on their account first.");

// Thrown by an invite's Accept when one of its papers can't be asked for, so nothing of it is kept.
class NotAsked extends Error {
  title: string;
  code: string;
  constructor(title: string, code: string) {
    super(code);
    this.title = title;
    this.code = code;
  }
}

// A new host, live and unverified, with `u` as its owner and started Admin. POST /hosts and an approved Event Request.
// A review account's host is private (auth/review.ts), so what an App Store or Play reviewer makes never shows in Orbit.
export async function startHost(
  tx: Tx,
  b: { name: string; kind: string; city: string; about?: string | null },
  u: { id: string; phone: string | null; email: string | null; review: string | null },
  at: Date,
) {
  const contact = u.phone ?? u.email;
  if (!contact) throw new NoContact();
  const [h] = await tx.insert(hosts).values({ ...b, ...(isReview(u) && { visibility: "private" as const }), slug: slugFor(b.name), ownerId: u.id, createdBy: u.id, createdAt: at, updatedAt: at }).returning();
  await tx.insert(hostSlugs).values({ slug: h!.slug, hostId: h!.id, createdAt: at });
  await tx.insert(teamRoles).values({ hostId: h!.id, role: "admin", contact, userId: u.id, addedBy: u.id, addedAt: at, acceptedAt: at, startedAt: at });
  return h!;
}

export function rolesRoutes({ db, store, notify, secret, now = Date.now, codes = OPEN }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());
  const audit = (tx: Tx, row: Omit<typeof auditLog.$inferInsert, "at">) => tx.insert(auditLog).values({ ...row, at: at() });

  const holders = (p: StaffPage) => holdersOf(db, [p], at());
  const say = (ids: string[], kind: NoticeKind, data: Record<string, unknown>) => tell(notify, ids, kind, data);

  // ---------- Hosts and teams ----------

  const teamOf = (hostId: string, userId: string) => teamOf_(db, hostId, userId);
  // A seat on the host itself. One on its events is the event team routes' (below), never these.
  const seatById = async (hostId: string, seatId: string) =>
    isUuid(seatId) ? ((await db.select().from(teamRoles).where(and(eq(teamRoles.id, seatId), eq(teamRoles.hostId, hostId), isNull(teamRoles.eventId))))[0] ?? null) : null;
  const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
  // Seats held by whoever a contact is: the text typed, or the account whose verified phone or email it is, so an Admin
  // added by phone is on the team when invited by their email too.
  const heldBy = async (contact: string) => {
    const verified = contact.includes("@")
      ? and(eq(users.email, contact), isNotNull(users.emailVerifiedAt))
      : and(eq(users.phone, contact), isNotNull(users.phoneVerifiedAt));
    const [u] = await db.select({ id: users.id }).from(users).where(and(verified, isNull(users.deletedAt)));
    return u ? or(eq(teamRoles.contact, contact), eq(teamRoles.userId, u.id))! : eq(teamRoles.contact, contact);
  };

  // POST /hosts: Start a host. Live at once, unverified, with the starter as its owner and Admin.
  app.post("/hosts", auth, async (c) => {
    const b = await parse(c, StartHost);
    if (!b) return invalid(c);
    const u = c.var.user;
    const host = await db
      .transaction(async (tx) => {
        // Counted under a lock on the person, so hosts started at once still meet the limit.
        await tx.select({ id: users.id }).from(users).where(eq(users.id, u.id)).for("update");
        const [made] = await tx.select({ n: count() }).from(hosts).where(and(eq(hosts.createdBy, u.id), gt(hosts.createdAt, new Date(now() - DAY))));
        if (made!.n >= HOSTS_PER_DAY) return null;
        return startHost(tx, b, u, at());
      })
      .catch((e) => (e instanceof NoContact ? e : Promise.reject(e)));
    if (host instanceof NoContact) return noContact(c);
    if (!host) return fail(c, 429, "tooMany", `You can start ${HOSTS_PER_DAY} hosts a day. Try again tomorrow.`);
    return c.json({ id: host.id, slug: host.slug, name: host.name, kind: host.kind, city: host.city, status: host.status }, 201);
  });

  // GET /hosts/:id/team: everyone on the team reads it; only Admins see waiting invites, with who accepted each, so the
  // adder can check it's the right person before confirming.
  app.get("/hosts/:id/team", auth, async (c) => {
    const t = await teamOf(c.req.param("id"), c.var.user.id);
    if (!t) return nothing(c);
    const rows = await db
      .select({ seat: teamRoles, name: users.name })
      .from(teamRoles)
      .leftJoin(users, eq(users.id, teamRoles.userId))
      .where(and(eq(teamRoles.hostId, t.host.id), isNull(teamRoles.endedAt), isNull(teamRoles.eventId)))
      .orderBy(desc(teamRoles.addedAt));
    const members = rows
      .filter((r) => r.seat.startedAt)
      .map((r) => ({ id: r.seat.id, userId: r.seat.userId, name: r.name, role: r.seat.role, owner: r.seat.userId === t.host.ownerId }));
    const invites =
      t.mine.role === "admin"
        ? rows
            .filter((r) => waiting(r.seat, now()))
            .map((r) => ({
              id: r.seat.id, contact: r.seat.contact, role: r.seat.role, sentAt: r.seat.addedAt.toISOString(), accepted: !!r.seat.acceptedAt,
              acceptedBy: r.seat.acceptedAt ? r.name : null, addedBy: r.seat.addedBy,
            }))
        : [];
    return c.json({ members, invites });
  });

  // Off the host is off its events too: someone removed from it, or leaving it, keeps no seat on one of them.
  const offEventsOf = (tx: Tx, hostId: string, userId: string, by: string, reason: "removed" | "left") =>
    tx
      .update(teamRoles)
      .set({ endedAt: at(), endedBy: by, endReason: reason })
      .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.userId, userId), isNotNull(teamRoles.eventId), isNull(teamRoles.endedAt)));

  // POST /hosts/:id/team: invite an Admin, or a Venue's Desk, by phone or email. The answer is the same whether or not they're on Orbit.
  app.post("/hosts/:id/team", auth, async (c) => {
    const b = await parse(c, InviteAdmin);
    if (!b) return invalid(c);
    const to = contactOf(c, b.to);
    if (to instanceof Response) return to;
    const contact = to.kind === "phone" ? to.e164 : to.email;
    const t = await teamOf(c.req.param("id"), c.var.user.id);
    if (t?.mine.role !== "admin") return nothing(c);
    const { host } = t;
    if (!changeable(host)) return fail(c, 409, "hostClosed", "This host can't change its team right now.");
    // Desk is a crew seat with no event, and only a Venue has a counter.
    const desk = b.role === "desk";
    if (desk && host.kind !== "venue") return fail(c, 400, "notVenue", "Desk is for a Venue's counter.");

    const seats = await db.select().from(teamRoles).where(and(eq(teamRoles.hostId, host.id), await heldBy(contact), isNull(teamRoles.endedAt), isNull(teamRoles.eventId)));
    // Started first: rows come in no set order, and a waiting invite to their other contact mustn't answer for them.
    const open = seats.find((s) => s.startedAt && !s.endedAt) ?? seats.find((s) => !expired(s, now()));
    const invited = () => fail(c, 409, "invited", "They already have an invite waiting. Withdraw it to send a new one.");
    if (open) return open.startedAt ? fail(c, 409, "onTeam", "They're already on this team.") : invited();
    const tooMany = () => fail(c, 429, "tooMany", "Too many tries today. Try again tomorrow.");
    if ((await store.incr(`invite:${c.var.user.id}`, DAY)) > INVITES_PER_DAY) return tooMany();
    if ((await store.incr(`invited:${contact}`, DAY)) > 1) return tooMany();
    let seat;
    try {
      seat = await db.transaction(async (tx) => {
        if (seats.length) await tx.update(teamRoles).set({ endedAt: at(), endReason: "expired" }).where(and(inArray(teamRoles.id, seats.map((s) => s.id)), isNull(teamRoles.startedAt), isNull(teamRoles.endedAt))); // all lapsed (one confirmed meanwhile stays)
        const [s] = await tx.insert(teamRoles).values({ hostId: host.id, role: desk ? "crew" : "admin", contact, addedBy: c.var.user.id, addedAt: at() }).returning();
        return s!;
      });
    } catch (e) {
      if (taken(e)) return invited(); // another invite to them landed at the same moment
      throw e;
    }
    await notify({ to: { contact }, kind: "teamInvite", data: { seatId: seat.id, hostId: host.id, hostName: host.name, role: desk ? "desk" : "admin" } });
    return c.json({ id: seat.id, contact, status: "waiting" }, 201);
  });

  // The person's verified phone and email: an invite is theirs only if it went to one of them.
  const contactsOf = (u: Env["Variables"]["user"]) => [u.phoneVerifiedAt && u.phone, u.emailVerifiedAt && u.email].filter((x): x is string => !!x);

  // GET /me/invites: team roles waiting for this account. With ?events=1, ones on an event too, naming it (`eventId`,
  // `eventTitle`; null for the host itself) until it's cancelled or its check-in closes (Accept refuses it then). Builds
  // from before event seats don't ask: they'd draw a lead's invite with no name, and an event's Crew as Desk.
  app.get("/me/invites", auth, async (c) => {
    const mine = contactsOf(c.var.user);
    if (!mine.length) return c.json([]);
    const withEvents = c.req.query("events") === "1";
    const rows = await db
      .select({ seat: teamRoles, hostName: hosts.name, eventTitle: events.title, endsAt: events.endsAt, eventStatus: events.status })
      .from(teamRoles)
      .innerJoin(hosts, eq(hosts.id, teamRoles.hostId))
      .leftJoin(events, eq(events.id, teamRoles.eventId))
      .where(and(inArray(teamRoles.contact, mine), isNull(teamRoles.endedAt), isNull(teamRoles.startedAt)));
    return c.json(
      rows
        .filter((r) => waiting(r.seat, now()) && (r.seat.eventId ? withEvents && !doorClosed(r, now()) && r.eventStatus !== "cancelled" : true))
        .map((r) => ({
          id: r.seat.id, hostId: r.seat.hostId, hostName: r.hostName, role: r.seat.role, accepted: !!r.seat.acceptedAt, eventId: r.seat.eventId, eventTitle: r.eventTitle,
        })),
    );
  });

  // POST /invites/:id/accept. An Admin or Event lead then waits for the adder to confirm it's the right person (an
  // Event lead too: owner, 9 Dec 2026, Q8). A crew seat, Desk or an event's Crew, starts on Accept: it holds no money and
  // edits nothing, and the Roles review asked for no confirm step.
  app.post("/invites/:id/accept", auth, async (c) => {
    const id = c.req.param("id");
    const [seat] = isUuid(id) ? await db.select().from(teamRoles).where(eq(teamRoles.id, id)) : [];
    if (!seat) return refuse(c, "notFound");
    // A review account (auth/review.ts) opens with a code written in the review notes: never onto a real host's team.
    if (isReview(c.var.user)) return fail(c, 409, "reviewAccount", "This is a demo account for app review, so it can't join a team.");
    const ok = acceptRule(seat, contactsOf(c.var.user).includes(seat.contact), now());
    if (!ok.ok) return refuse(c, ok.error);
    const starts = seat.role === "crew";
    // The role as notices and the adder name it: crew on the host itself is Desk.
    const role = seat.eventId ? seat.role : seat.role === "crew" ? "desk" : "admin";
    try {
      const done = await db.transaction(async (tx) => {
        // The host before any seat, as a removal takes them.
        const [h] = await tx.select().from(hosts).where(eq(hosts.id, seat.hostId)).for("share");
        // Their own places on this host that lapsed unconfirmed don't stand in the way of this one.
        await tx
          .update(teamRoles)
          .set({ endedAt: at(), endReason: "expired" })
          .where(
            and(
              eq(teamRoles.hostId, seat.hostId),
              eq(teamRoles.userId, c.var.user.id),
              isNull(teamRoles.startedAt),
              isNull(teamRoles.endedAt),
              lte(teamRoles.addedAt, new Date(now() - INVITE_DAYS * DAY)),
            ),
          );
        // A seat on an event: while the event stands and its door is open, and never for someone on the host itself,
        // who has every event already.
        const [event] = seat.eventId ? await tx.select().from(events).where(eq(events.id, seat.eventId)).for("share") : [];
        if (seat.eventId) {
          if (!event || event.status === "cancelled") return "eventCancelled" as const;
          if (doorClosed(event, now())) return "eventOver" as const;
          const [onHost] = await tx
            .select({ id: teamRoles.id })
            .from(teamRoles)
            .where(and(eq(teamRoles.hostId, seat.hostId), eq(teamRoles.userId, c.var.user.id), isNull(teamRoles.eventId), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
          if (onHost) return "onHost" as const;
        }
        // A seat that starts here gets the checks a confirm makes: the host can still change its team (Desk: and still
        // has a counter), and whoever sent it still may: one of its Admins, or for an event's Crew, that event's lead,
        // read in the same statement as the start (none left: it's no longer waiting).
        if (starts && (!h || !changeable(h) || (!seat.eventId && h.kind !== "venue"))) return "closed" as const;
        const adderMay = sql`exists (select 1 from team_roles a where a.host_id = ${seat.hostId} and a.user_id = ${seat.addedBy}
          and a.started_at is not null and a.ended_at is null
          and ((a.role = 'admin' and a.event_id is null) or (a.role = 'lead' and a.event_id = ${seat.eventId})))`;
        const [row] = await tx
          .update(teamRoles)
          .set({ userId: c.var.user.id, acceptedAt: at(), ...(starts ? { startedAt: at() } : {}) })
          .where(and(eq(teamRoles.id, seat.id), isNull(teamRoles.acceptedAt), isNull(teamRoles.endedAt), starts ? adderMay : undefined))
          .returning();
        return row && { row, hostName: h?.name ?? null, eventTitle: event?.title ?? null };
      });
      if (done === "closed") return fail(c, 409, "hostClosed", "This host can't change its team right now.");
      if (done === "eventCancelled" || done === "eventOver") return refuse(c, done);
      if (done === "onHost") return fail(c, 409, "onTeam", "You're on this host's team, so you have this event already.");
      if (!done) return refuse(c, "notWaiting");
      // Desk or Crew started: Desk lands in Play Partner (the notifier reads the host's kind), Crew in Event Partner
      // (the event's id keeps a Venue's out of Play Partner). An Admin's or lead's starts on confirm.
      const about = { hostId: seat.hostId, hostName: done.hostName, ...(seat.eventId && { eventId: seat.eventId, eventTitle: done.eventTitle }) };
      if (starts) await notify({ to: { userId: c.var.user.id }, kind: "teamRoleStarted", key: seat.id, data: { ...about, role } });
    } catch (e) {
      // One open place per person on a host, and on an event: an invite by phone and another by email can't both be accepted.
      if (taken(e)) return fail(c, 409, "onTeam", "You're already on this team, or have accepted a place on it.");
      throw e;
    }
    const event = seat.eventId ? { eventId: seat.eventId } : {};
    await notify({ to: { userId: seat.addedBy }, kind: "teamAccepted", data: { seatId: seat.id, hostId: seat.hostId, ...event, name: c.var.user.name, role } });
    return c.json({ id: seat.id, status: starts ? "started" : "accepted" });
  });

  // POST /hosts/:id/team/:seat/confirm: the adder confirms it's the right person, and the Admin role starts.
  app.post("/hosts/:id/team/:seat/confirm", auth, async (c) => {
    const t = await teamOf(c.req.param("id"), c.var.user.id);
    const seat = t && (await seatById(t.host.id, c.req.param("seat")));
    if (!t || !seat) return nothing(c);
    const ok = confirmSeatRule(c.var.user.id, t.mine.role === "admin", seat, now());
    if (!ok.ok) return refuse(c, ok.error);
    if (!changeable(t.host)) return fail(c, 409, "hostClosed", "This host can't change its team right now.");
    const [done] = await db
      .update(teamRoles)
      .set({ startedAt: at() })
      .where(and(eq(teamRoles.id, seat.id), isNull(teamRoles.startedAt), isNull(teamRoles.endedAt)))
      .returning();
    if (!done) return refuse(c, "notWaiting");
    await notify({ to: { userId: seat.userId! }, kind: "teamRoleStarted", data: { hostId: t.host.id, hostName: t.host.name, role: seat.role } });
    return c.json({ id: seat.id, status: "started" });
  });

  // DELETE /hosts/:id/team/:seat: withdraw an invite, or remove someone. Events they made stay. With ?withdraw=1 (a
  // Withdraw press) it only withdraws: a seat that started meanwhile is refused (`accepted`), never removed. Without it
  // (older apps), a withdraw whose seat started after it was read ends nothing and is refused the same (`accepted`).
  // The person removed and the host are locked and it's all read again, so who the owner is, and which Admin is asking, is
  // as it stands now: EVENT27 changes an owner. Whoever just gave up the host stays 7 days (seatHeld).
  app.delete("/hosts/:id/team/:seat", auth, async (c) => {
    const withdraw = c.req.query("withdraw") === "1";
    const t = await teamOf(c.req.param("id"), c.var.user.id);
    const seat = t && (await seatById(t.host.id, c.req.param("seat")));
    if (!t || !seat) return nothing(c);
    const done = await db.transaction(async (tx) => {
      await lock(tx, [c.var.user.id, ...(seat.userId ? [seat.userId] : [])]);
      await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, t.host.id)).for("no key update");
      const again = await teamOf_(tx, t.host.id, c.var.user.id);
      const [cur] = await tx.select().from(teamRoles).where(eq(teamRoles.id, seat.id));
      if (!again || !cur) return nothing(c);
      const ok = endSeatRule(c.var.user.id, again.mine.role === "admin", { ...cur, owner: !!cur.startedAt && cur.userId === again.host.ownerId }, now());
      if (!ok.ok)
        return ok.error === "owner"
          ? fail(c, 403, "owner", "The owner can't be removed.")
          : ok.error === "self"
            ? fail(c, 403, "self", "To step down, leave the team instead.")
            : refuse(c, ok.error);
      if (cur.startedAt && (withdraw || !seat.startedAt)) return refuse(c, "accepted");
      const held = ok.reason === "removed" ? await seatHeld(tx, again.host, cur.userId!, now()) : null;
      if (held) return fail(c, 409, "wasOwner", "They owned this host until a few days ago, so they can't be removed for 7 days after that. They can leave.", { until: held.toISOString() });
      const [row] = await tx
        .update(teamRoles)
        .set({ endedAt: at(), endedBy: c.var.user.id, endReason: ok.reason })
        .where(and(eq(teamRoles.id, seat.id), isNull(teamRoles.endedAt), ok.reason === "withdrawn" ? isNull(teamRoles.startedAt) : undefined))
        .returning();
      if (!row) return null;
      if (ok.reason === "withdrawn") return { ok, shut: null };
      await offEventsOf(tx, t.host.id, seat.userId!, c.var.user.id, "removed");
      return { ok, shut: await closeWithSeat(tx, t.host.id, seat.userId!, c.var.user.id, at()) };
    });
    if (done instanceof Response) return done;
    if (!done) {
      const [again] = await db.select().from(teamRoles).where(eq(teamRoles.id, seat.id));
      return refuse(c, again?.startedAt && !again.endedAt ? "accepted" : "notOpen");
    }
    const { ok, shut } = done;
    if (ok.reason === "removed") await holdIfUnanswered(db, t.host.id, at());
    if (shut) await tellClosed(db, notify, shut, c.var.user.id, at());
    const data = { hostId: t.host.id, hostName: t.host.name };
    if (ok.reason === "removed") await notify({ to: { userId: seat.userId! }, kind: "teamRemoved", data });
    else if (seat.addedBy !== c.var.user.id) await notify({ to: { userId: seat.addedBy }, kind: "teamInviteWithdrawn", data: { ...data, contact: seat.contact } });
    // ponytail: nobody is told when an invite lapses after 14 days; that needs the job runner (Notifications flow).
    return c.body(null, 204);
  });

  // POST /hosts/:id/leave. The owner can't leave, read again under the host's lock as a removal does.
  app.post("/hosts/:id/leave", auth, async (c) => {
    const t = await teamOf(c.req.param("id"), c.var.user.id);
    if (!t) return nothing(c);
    const me = c.var.user.id;
    const done = await db.transaction(async (tx) => {
      await lock(tx, [me]);
      await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, t.host.id)).for("no key update");
      const again = await teamOf_(tx, t.host.id, me);
      if (!again) return nothing(c);
      if (again.host.ownerId === me) return fail(c, 403, "owner", "The owner can't leave. Hand the host to another Admin first, in the Console's Team.");
      await tx.update(teamRoles).set({ endedAt: at(), endedBy: me, endReason: "left" }).where(and(eq(teamRoles.id, again.mine.id), isNull(teamRoles.endedAt)));
      await offEventsOf(tx, t.host.id, me, me, "left");
      return closeWithSeat(tx, t.host.id, me, me, at());
    });
    if (done instanceof Response) return done;
    await holdIfUnanswered(db, t.host.id, at());
    if (done) await tellClosed(db, notify, done, me, at());
    await say(await adminsOf(db, t.host.id), "teamLeft", { hostId: t.host.id, hostName: t.host.name, name: c.var.user.name });
    return c.body(null, 204);
  });

  // ---------- Event teams (B10): an Event lead and Crew on one event ----------
  // Admins add an event's lead and its Crew; the lead adds Crew (Hosts flow, Team and roles). A lead starts once the
  // Admin who added them confirms (owner, 9 Dec 2026, Q8); Crew on Accept. Every seat on an event ends when its check-in
  // closes, worked out on read. Who someone is on an event is eventTeamOf's answer alone.

  const eventTeamOf = (eventId: string, userId: string) => eventTeamOf_(db, eventId, userId, now());
  const eventSeatById = async (eventId: string, seatId: string) =>
    isUuid(seatId) ? ((await db.select().from(teamRoles).where(and(eq(teamRoles.id, seatId), eq(teamRoles.eventId, eventId))))[0] ?? null) : null;
  // What an event's notices carry. The event's id also keeps a Venue's out of Play Partner (inboxApp).
  const aboutEvent = (t: { host: typeof hosts.$inferSelect; event: typeof events.$inferSelect }) => ({
    hostId: t.host.id, hostName: t.host.name, eventId: t.event.id, eventTitle: t.event.title,
  });
  const eventRole = (r: string) => (r === "lead" ? "lead" : "crew") as "lead" | "crew";
  // Not theirs to touch is the same 404 as no such event or seat.
  const deny = (c: Context, error: string) => (error === "forbidden" ? nothing(c) : refuse(c, error));

  // GET /events/:id/team: its Admins and its lead. The waiting invites are for whoever may withdraw them.
  app.get("/events/:id/team", auth, async (c) => {
    const t = await eventTeamOf(c.req.param("id"), c.var.user.id);
    if (!t || t.role === "crew") return nothing(c);
    if (doorClosed(t.event, now())) return c.json({ members: [], invites: [] } satisfies EventTeam);
    const rows = await db
      .select({ seat: teamRoles, name: users.name })
      .from(teamRoles)
      .leftJoin(users, eq(users.id, teamRoles.userId))
      .where(and(eq(teamRoles.eventId, t.event.id), isNull(teamRoles.endedAt)))
      .orderBy(desc(teamRoles.addedAt));
    return c.json({
      members: rows.filter((r) => r.seat.startedAt).map((r) => ({ id: r.seat.id, userId: r.seat.userId!, name: r.name, role: eventRole(r.seat.role) })),
      invites: rows
        .filter((r) => waiting(r.seat, now()) && managesSeat(t.role, r.seat.role))
        .map((r) => ({
          id: r.seat.id, contact: r.seat.contact, role: eventRole(r.seat.role), sentAt: r.seat.addedAt.toISOString(), accepted: !!r.seat.acceptedAt,
          acceptedBy: r.seat.acceptedAt ? r.name : null, addedBy: r.seat.addedBy,
        })),
    } satisfies EventTeam);
  });

  // POST /events/:id/team: invite its lead or Crew by phone or email. The answer is the same whether or not they're on Orbit.
  app.post("/events/:id/team", auth, async (c) => {
    const b = await parse(c, InviteToEvent);
    if (!b) return invalid(c);
    const to = contactOf(c, b.to);
    if (to instanceof Response) return to;
    const contact = to.kind === "phone" ? to.e164 : to.email;
    const t = await eventTeamOf(c.req.param("id"), c.var.user.id);
    const ok = eventInviteRule(t?.role ?? null, b.role);
    if (!t || !ok.ok) return deny(c, ok.ok ? "forbidden" : ok.error);
    if (!changeable(t.host)) return fail(c, 409, "hostClosed", "This host can't change its team right now.");
    if (t.event.status === "cancelled") return refuse(c, "eventCancelled");
    if (doorClosed(t.event, now())) return refuse(c, "eventOver");
    const lapsed = (s: typeof teamRoles.$inferSelect | undefined) => !!s && expired(s, now());
    // Someone on the host itself, or invited to it (Admin, Desk), has every event already.
    const them = await heldBy(contact);
    const onHost = await db.select().from(teamRoles).where(and(eq(teamRoles.hostId, t.host.id), them, isNull(teamRoles.eventId), isNull(teamRoles.endedAt)));
    if (onHost.some((s) => !lapsed(s))) return fail(c, 409, "onTeam", "They're on this host's team, or invited to it, so they'd have this event already.");
    const opens = await db.select().from(teamRoles).where(and(eq(teamRoles.eventId, t.event.id), them, isNull(teamRoles.endedAt)));
    const open = opens.find((s) => s.startedAt && !s.endedAt) ?? opens.find((s) => !lapsed(s));
    const invited = () => fail(c, 409, "invited", "They already have an invite waiting. Withdraw it to send a new one.");
    if (open) return open.startedAt ? fail(c, 409, "onTeam", "They're already on this event's team.") : invited();
    // One lead per event, waiting or started: to change it, remove them first.
    const [lead] = b.role === "lead" ? await db.select().from(teamRoles).where(and(eq(teamRoles.eventId, t.event.id), eq(teamRoles.role, "lead"), isNull(teamRoles.endedAt))) : [];
    if (lead && !lapsed(lead)) return fail(c, 409, "hasLead", "This event has its Event lead. Remove them, or withdraw that invite, first.");
    const tooMany = () => fail(c, 429, "tooMany", "Too many tries today. Try again tomorrow.");
    if ((await store.incr(`invite:${c.var.user.id}`, DAY)) > INVITES_PER_DAY) return tooMany();
    // One person crews several events, so not the host invite's one a day per address, but still a cap across Orbit.
    if ((await store.incr(`invited:${contact}:events`, DAY)) > EVENT_INVITES_PER_DAY) return tooMany();
    let seat;
    try {
      seat = await db.transaction(async (tx) => {
        const gone = [...opens, lead].filter(lapsed).map((s) => s!.id);
        if (gone.length) await tx.update(teamRoles).set({ endedAt: at(), endReason: "expired" }).where(and(inArray(teamRoles.id, gone), isNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
        const [s] = await tx.insert(teamRoles).values({ hostId: t.host.id, eventId: t.event.id, role: b.role, contact, addedBy: c.var.user.id, addedAt: at() }).returning();
        return s!;
      });
    } catch (e) {
      if (taken(e)) return invited(); // another invite to them, or another lead, landed at the same moment
      throw e;
    }
    await notify({ to: { contact }, kind: "teamInvite", data: { seatId: seat.id, ...aboutEvent(t), role: b.role } });
    return c.json({ id: seat.id, contact, status: "waiting" }, 201);
  });

  // POST /events/:id/team/:seat/confirm: the Admin who added a lead confirms it's the right person, and the lead starts.
  // Their Admin seat is read again in the same statement, so one removed meanwhile confirms nothing.
  app.post("/events/:id/team/:seat/confirm", auth, async (c) => {
    const t = await eventTeamOf(c.req.param("id"), c.var.user.id);
    const seat = t && (await eventSeatById(t.event.id, c.req.param("seat")));
    if (!t || !seat) return nothing(c);
    const ok = confirmSeatRule(c.var.user.id, t.role === "admin", seat, now());
    if (!ok.ok) return deny(c, ok.error);
    if (!changeable(t.host)) return fail(c, 409, "hostClosed", "This host can't change its team right now.");
    if (t.event.status === "cancelled") return refuse(c, "eventCancelled");
    if (doorClosed(t.event, now())) return refuse(c, "eventOver");
    const [done] = await db
      .update(teamRoles)
      .set({ startedAt: at() })
      .where(
        and(
          eq(teamRoles.id, seat.id),
          isNull(teamRoles.startedAt),
          isNull(teamRoles.endedAt),
          sql`exists (select 1 from team_roles a where a.host_id = ${t.host.id} and a.user_id = ${c.var.user.id} and a.role = 'admin'
                      and a.event_id is null and a.started_at is not null and a.ended_at is null)`,
        ),
      )
      .returning();
    if (!done) return refuse(c, "notWaiting");
    await notify({ to: { userId: seat.userId! }, kind: "teamRoleStarted", key: seat.id, data: { ...aboutEvent(t), role: seat.role } });
    return c.json({ id: seat.id, status: "started" });
  });

  // DELETE /events/:id/team/:seat: withdraw an invite, or take someone off the event, at once. An Admin any seat; the
  // lead Crew's. ?withdraw=1 only withdraws, and a plain withdraw that meets the seat started is `accepted`, as on the host's.
  app.delete("/events/:id/team/:seat", auth, async (c) => {
    const withdraw = c.req.query("withdraw") === "1";
    const t = await eventTeamOf(c.req.param("id"), c.var.user.id);
    const seat = t && (await eventSeatById(t.event.id, c.req.param("seat")));
    if (!t || !seat) return nothing(c);
    const ok = endSeatRule(c.var.user.id, managesSeat(t.role, seat.role), { ...seat, owner: false }, now());
    if (!ok.ok) return ok.error === "self" ? fail(c, 403, "self", "Ask an Admin to take you off this event.") : deny(c, ok.error);
    if (doorClosed(t.event, now())) return refuse(c, "notOpen"); // every seat on it ended with its door
    if (withdraw && seat.startedAt) return refuse(c, "accepted");
    const [ended] = await db
      .update(teamRoles)
      .set({ endedAt: at(), endedBy: c.var.user.id, endReason: ok.reason })
      .where(and(eq(teamRoles.id, seat.id), isNull(teamRoles.endedAt), ok.reason === "withdrawn" ? isNull(teamRoles.startedAt) : undefined))
      .returning();
    if (!ended) {
      const [again] = await db.select().from(teamRoles).where(eq(teamRoles.id, seat.id));
      return refuse(c, again?.startedAt && !again.endedAt ? "accepted" : "notOpen");
    }
    if (ok.reason === "removed") await notify({ to: { userId: seat.userId! }, kind: "teamRemoved", data: { ...aboutEvent(t), role: seat.role } });
    else if (seat.addedBy !== c.var.user.id) await notify({ to: { userId: seat.addedBy }, kind: "teamInviteWithdrawn", data: { ...aboutEvent(t), contact: seat.contact } });
    return c.body(null, 204);
  });

  // ---------- Galaxy: Platform › Staff ----------
  const staffOnly = requirePage(db, now, "staff");
  const grantById = async (id: string) => {
    if (!isUuid(id)) return null;
    const [r] = await db
      .select({ grant: staffGrants, role: { id: staffRoles.id, name: staffRoles.name, permissions: staffRoles.permissions } })
      .from(staffGrants)
      .innerJoin(staffRoles, eq(staffRoles.id, staffGrants.roleId))
      .where(eq(staffGrants.id, id));
    return r ? { ...r.grant, role: r.role } : null;
  };
  // The acting holder of Staff, read again under that lock: access a change committed meanwhile took from them counts.
  const actorNow = async (tx: Tx, actorId: string, others: string[] = []) => actorOf(tx, (await lock(tx, [actorId, ...others])).find((u) => u.id === actorId)!, now());
  // Losing Staff takes the person's adds still waiting with it, so a holder removed for cause leaves nothing to confirm.
  // Run after anything that may have taken Staff from them: they keep their adds while another role still gives it.
  const dropAddsOf = async (tx: Tx, userIds: string[], by: string) => {
    const dropped: string[] = [];
    if (userIds.length) await lock(tx, userIds);
    for (const userId of userIds) {
      if ((await activePages(tx, userId, now())).includes("staff")) continue;
      const rows = await tx
        .update(staffGrants)
        .set({ endedAt: at(), endedBy: by })
        .where(and(eq(staffGrants.addedBy, userId), isNull(staffGrants.endedAt), or(isNull(staffGrants.startsAt), gt(staffGrants.startsAt, at()))))
        .returning({ id: staffGrants.id });
      dropped.push(...rows.map((r) => r.id));
    }
    return dropped;
  };

  // GET /galaxy/staff: every open grant, waiting or active, with its role.
  app.get("/galaxy/staff", auth, staffOnly, async (c) => {
    const rows = await db
      .select({ grant: staffGrants, name: users.name, role: { id: staffRoles.id, name: staffRoles.name, permissions: staffRoles.permissions } })
      .from(staffGrants)
      .innerJoin(users, eq(users.id, staffGrants.userId))
      .innerJoin(staffRoles, eq(staffRoles.id, staffGrants.roleId))
      .where(isNull(staffGrants.endedAt))
      .orderBy(desc(staffGrants.addedAt));
    await db.transaction((tx) => audit(tx, { actorId: c.var.actor.id, action: "staff.list" }));
    return c.json(
      rows.map(({ grant: g, name, role }) => ({
        id: g.id,
        userId: g.userId,
        name,
        role,
        addedBy: g.addedBy,
        status: !g.startsAt ? "waitingConfirm" : g.startsAt.getTime() > now() ? "startsLater" : "active",
        startsAt: g.startsAt?.toISOString() ?? null,
      })) satisfies StaffGrant[],
    );
  });

  // GET /galaxy/staff/roles: the roles that aren't retired, each with how many hold it, waiting or started.
  app.get("/galaxy/staff/roles", auth, staffOnly, async (c) => {
    const rows = await db
      .select({ id: staffRoles.id, name: staffRoles.name, permissions: staffRoles.permissions, holders: count(staffGrants.id) })
      .from(staffRoles)
      .leftJoin(staffGrants, and(eq(staffGrants.roleId, staffRoles.id), isNull(staffGrants.endedAt)))
      .where(isNull(staffRoles.endedAt))
      .groupBy(staffRoles.id)
      .orderBy(sql`lower(${staffRoles.name})`);
    return c.json(rows);
  });

  // Every change to a role is logged with before and after, and everyone with Staff is emailed. An edit also tells the
  // role's holders: whoever it took Staff from (holders before it are those after it plus some of these), and whoever
  // lost adds still waiting with it.
  const roleTold = async (action: string, reason: string, by: string, also: string[] = []) =>
    say([...new Set([...(await holders("staff")), ...also])], "staffRiskyAction", { action, reason, by });
  const nameTaken = (c: Context) => fail(c, 409, "nameTaken", "There's already a role with that name.");

  // POST /galaxy/staff/roles: make a role. The platform owner only.
  app.post("/galaxy/staff/roles", auth, staffOnly, async (c) => {
    const ok = roleRule(c.var.actor, "create");
    if (!ok.ok) return refuse(c, ok.error);
    const b = await parse(c, SaveRole);
    if (!b) return invalid(c);
    try {
      const role = await db.transaction(async (tx) => {
        const [r] = await tx.insert(staffRoles).values({ name: b.name, permissions: b.permissions, createdBy: c.var.actor.id, createdAt: at(), updatedAt: at() }).returning();
        await audit(tx, { actorId: c.var.actor.id, action: "staff.role.create", reason: b.reason, data: { roleId: r!.id, before: null, after: { name: r!.name, permissions: r!.permissions } } });
        return r!;
      });
      await roleTold("staff.role.create", b.reason, c.var.actor.id);
      return c.json({ id: role.id, name: role.name, permissions: role.permissions, holders: 0 }, 201);
    } catch (e) {
      if (taken(e)) return nameTaken(c);
      throw e;
    }
  });

  // PATCH /galaxy/staff/roles/:id: rename it or change its permissions, which reaches every holder on their next
  // request; or retire it, once nobody holds it. The platform owner only.
  app.patch("/galaxy/staff/roles/:id", auth, staffOnly, async (c) => {
    const b = await parse(c, EditRole);
    if (!b) return invalid(c);
    const id = c.req.param("id");
    if (!isUuid(id)) return nothing(c);
    const retire = "retire" in b;
    const action = retire ? "staff.role.retire" : "staff.role.edit";
    try {
      const done = await db.transaction(async (tx) => {
        // Locked: a grant of it given meanwhile is counted here, or waits and then finds it retired.
        const [role] = await tx.select().from(staffRoles).where(eq(staffRoles.id, id)).for("update");
        if (!role) return null;
        const holding = (await tx.select({ userId: staffGrants.userId }).from(staffGrants).where(and(eq(staffGrants.roleId, id), isNull(staffGrants.endedAt)))).map((g) => g.userId);
        const ok = roleRule(c.var.actor, retire ? "retire" : "edit", { endedAt: role.endedAt, openGrants: holding.length });
        if (!ok.ok) return ok;
        const [after] = await tx
          .update(staffRoles)
          .set(retire ? { endedAt: at(), updatedAt: at() } : { name: b.name, permissions: b.permissions, updatedAt: at() })
          .where(eq(staffRoles.id, id))
          .returning();
        const alsoEnded = retire ? [] : await dropAddsOf(tx, holding, c.var.actor.id);
        await audit(tx, {
          actorId: c.var.actor.id,
          action,
          reason: b.reason,
          data: { roleId: id, before: { name: role.name, permissions: role.permissions }, after: retire ? null : { name: after!.name, permissions: after!.permissions }, alsoEnded },
        });
        return { ok: true as const, role: after!, holders: holding.length, holding };
      });
      if (!done) return nothing(c);
      if (!done.ok) return refuse(c, done.error);
      await roleTold(action, b.reason, c.var.actor.id, done.holding);
      return c.json({ id: done.role.id, name: done.role.name, permissions: done.role.permissions, holders: done.holders });
    } catch (e) {
      if (taken(e)) return nameTaken(c);
      throw e;
    }
  });

  // POST /galaxy/staff/grants: give roles, one grant each. They wait for a second holder of Staff; the owner's start at once.
  app.post("/galaxy/staff/grants", auth, staffOnly, async (c) => {
    const b = await parse(c, GrantRoles);
    if (!b) return invalid(c);
    const [target] = await db.select().from(users).where(and(eq(users.id, b.userId), isNull(users.deletedAt)));
    if (!target) return fail(c, 404, "notFound", "No account with that id.");
    // An App Store or Play reviewer's account (auth/review.ts) opens with a code written in the review notes.
    if (isReview(target)) return fail(c, 409, "reviewAccount", "That's a demo account for app review. It can't have staff access.");
    const ok = addRule(c.var.actor, { id: target.id, owner: target.platformOwner }, now());
    if (!ok.ok) return refuse(c, ok.error);
    const ids = [...new Set(b.roleIds)];
    try {
      const made = await db.transaction(async (tx) => {
        // Shared locks: a role retired meanwhile isn't given, and one being retired waits to count these grants.
        const roles = await tx
          .select({ id: staffRoles.id, name: staffRoles.name, permissions: staffRoles.permissions })
          .from(staffRoles)
          .where(and(inArray(staffRoles.id, ids), isNull(staffRoles.endedAt)))
          .for("share");
        if (roles.length !== ids.length) return null;
        // After the roles, as an edit locks its role before its holders.
        const again = addRule(await actorNow(tx, c.var.actor.id), { id: target.id, owner: target.platformOwner }, now());
        if (!again.ok) return again;
        const rows = await tx
          .insert(staffGrants)
          .values(roles.map((r) => ({ userId: target.id, roleId: r.id, addedBy: c.var.actor.id, addedAt: at(), startsAt: ok.startsAt })))
          .returning();
        await audit(tx, { actorId: c.var.actor.id, action: "staff.grant", targetUser: target.id, reason: b.reason, data: { roles, startsAt: ok.startsAt } });
        return { ok: true as const, rows, roles };
      });
      if (!made) return fail(c, 404, "noRole", "That role has been retired, or isn't there. Reload and pick again.");
      if (!made.ok) return refuse(c, made.error);
      const names = made.roles.map((r) => r.name);
      await say(await holders("staff"), "staffGrantAdded", { userId: target.id, roles: names, reason: b.reason, by: c.var.actor.id, startsAt: ok.startsAt?.toISOString() ?? null, grants: made.rows.map((g) => g.id) });
      if (ok.startsAt) await tellWaiting(db, notify, target.id, at());
      return c.json(made.rows.map((g) => ({ id: g.id, roleId: g.roleId, status: g.startsAt ? "active" : "waitingConfirm" })), 201);
    } catch (e) {
      if (taken(e)) return fail(c, 409, "hasRole", "They already have, or are waiting for, one of those roles.");
      throw e;
    }
  });

  // POST /galaxy/staff/grants/:id/confirm: a second holder of Staff, neither the adder nor the person.
  app.post("/galaxy/staff/grants/:id/confirm", auth, staffOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const g = await grantById(c.req.param("id"));
    if (!g) return fail(c, 404, "notFound", "There's nothing here.");
    const ok = confirmRule(c.var.actor, g);
    if (!ok.ok) return refuse(c, ok.error);
    const done = await db.transaction(async (tx) => {
      const again = confirmRule(await actorNow(tx, c.var.actor.id), g);
      if (!again.ok) return again;
      const [row] = await tx
        .update(staffGrants)
        .set({ confirmedBy: c.var.actor.id, startsAt: at() })
        .where(and(eq(staffGrants.id, g.id), isNull(staffGrants.startsAt), isNull(staffGrants.endedAt)))
        .returning();
      if (!row) return { ok: false as const, error: "notWaiting" };
      await audit(tx, { actorId: c.var.actor.id, action: "staff.confirm", targetUser: g.userId, reason: b.reason, data: { role: g.role } });
      return again;
    });
    if (!done.ok) return refuse(c, done.error);
    await say(await holders("staff"), "staffGrantStarted", { userId: g.userId, role: g.role.name, reason: b.reason, by: c.var.actor.id });
    await tellWaiting(db, notify, g.userId, at());
    return c.json({ id: g.id, status: "active" });
  });

  // DELETE /galaxy/staff/grants/:id: take a role away, or cancel one still waiting. At once.
  app.delete("/galaxy/staff/grants/:id", auth, staffOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const g = await grantById(c.req.param("id"));
    if (!g) return fail(c, 404, "notFound", "There's nothing here.");
    const ok = endRule(c.var.actor, g);
    if (!ok.ok) return refuse(c, ok.error);
    const ended = await db.transaction(async (tx) => {
      // The person losing it is locked with the actor, before the end, so a second change to them waits for this one.
      const again = endRule(await actorNow(tx, c.var.actor.id, [g.userId]), g);
      if (!again.ok) return again;
      const [row] = await tx
        .update(staffGrants)
        .set({ endedAt: at(), endedBy: c.var.actor.id })
        .where(and(eq(staffGrants.id, g.id), isNull(staffGrants.endedAt)))
        .returning();
      if (!row) return { ok: false as const, error: "notOpen" };
      const alsoEnded = await dropAddsOf(tx, [g.userId], c.var.actor.id);
      await audit(tx, { actorId: c.var.actor.id, action: "staff.end", targetUser: g.userId, reason: b.reason, data: { role: g.role, alsoEnded } });
      return again;
    });
    if (!ended.ok) return refuse(c, ended.error);
    await say([...new Set([...(await holders("staff")), g.userId])], "staffGrantEnded", { userId: g.userId, role: g.role.name, reason: b.reason, by: c.var.actor.id });
    return c.body(null, 204);
  });

  // ---------- Staff onboarding (Galaxy staff plan, PR 8): invite, papers signed, roles start ----------
  // A holder of Staff invites a phone or email with roles and staff papers. The person whose verified phone or email it
  // is accepts in Galaxy, which asks them for the papers; the last signature writes the grants (access.ts, papersDone).
  // Giving more roles to someone already on staff stays the direct grant above.

  type InviteRow = typeof staffInvites.$inferSelect;
  const inviteById = async (id: string) => (isUuid(id) ? ((await db.select().from(staffInvites).where(eq(staffInvites.id, id)))[0] ?? null) : null);
  const lockInvite = async (tx: Tx, id: string) => (await tx.select().from(staffInvites).where(eq(staffInvites.id, id)).for("update"))[0]!;
  const expiresAt = (i: InviteRow) => new Date(i.invitedAt.getTime() + INVITE_DAYS * DAY).toISOString();
  const latestOf = async (q: Db | Tx, slug: string) =>
    (await q.select().from(documents).where(and(eq(documents.slug, slug), isNotNull(documents.publishedAt))).orderBy(desc(documents.version)).limit(1))[0]!;
  // Where each invite stands, and its roles. A signed one, by the person's open grants, whichever invite or grant gave
  // them: waiting while any waits for a confirm, active while any has started, ended once none is left; and the roles
  // shown are those they hold now. Roles get renamed, split and retired, so the ones it was sent with go stale (owner,
  // 8 Dec 2026, after the roles were split by segment).
  const statesOf = async (invs: InviteRow[]) => {
    const ids = invs.filter((i) => i.signedAt).map((i) => i.userId!);
    const open = ids.length
      ? await db.select({ userId: staffGrants.userId, roleId: staffGrants.roleId, startsAt: staffGrants.startsAt }).from(staffGrants).where(and(inArray(staffGrants.userId, ids), isNull(staffGrants.endedAt)))
      : [];
    return (i: InviteRow): { state: InviteState; roleIds: string[] } => {
      const s = inviteState(i, now());
      if (s !== "signed") return { state: s, roleIds: i.roleIds };
      const held = open.filter((g) => g.userId === i.userId);
      const state = held.some((g) => !g.startsAt || g.startsAt.getTime() > now()) ? "waiting" : held.length ? "active" : "ended";
      return { state, roleIds: [...new Set(held.map((g) => g.roleId))] };
    };
  };
  // Invites to one account take turns (POST, Accept): a lock only these take, first, so they never wait in a cycle with
  // a sign or the deletion run, which lock the invite and the account in their own orders.
  const inviteTurn = (tx: Tx, accountId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`staff-invite:${accountId}`}))`);

  // GET /galaxy/staff/invites: the latest 100, newest first. They hold phones and emails, so each read is logged.
  app.get("/galaxy/staff/invites", auth, staffOnly, async (c) => {
    const rows = await db.select({ inv: staffInvites, by: users.name }).from(staffInvites).innerJoin(users, eq(users.id, staffInvites.invitedBy)).orderBy(desc(staffInvites.invitedAt)).limit(100);
    const invs = rows.map((r) => r.inv);
    const stateOf = await statesOf(invs);
    const standing = new Map(invs.map((i) => [i.id, stateOf(i)]));
    const roleIds = [...new Set([...standing.values()].flatMap((s) => s.roleIds))];
    const userIds = [...new Set(invs.flatMap((i) => (i.userId ? [i.userId] : [])))];
    const roles = roleIds.length ? await db.select({ id: staffRoles.id, name: staffRoles.name }).from(staffRoles).where(inArray(staffRoles.id, roleIds)).orderBy(staffRoles.name) : [];
    const names = userIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, userIds)) : [];
    const signed = invs.length
      ? await db
          .select({ id: signatures.inviteId, n: count() })
          .from(signatures)
          .where(and(inArray(signatures.inviteId, invs.map((i) => i.id)), isNotNull(signatures.signedAt)))
          .groupBy(signatures.inviteId)
      : [];
    await db.transaction((tx) => audit(tx, { actorId: c.var.actor.id, action: "staff.invite.list" }));
    return c.json(
      rows.map(({ inv: i, by }): StaffInvite => ({
        id: i.id,
        contact: inviteOpen(i, now()) ? i.contact : maskContact(i.contact), // in full only while it's open
        state: standing.get(i.id)!.state,
        roles: roles.filter((r) => standing.get(i.id)!.roleIds.includes(r.id)),
        papers: i.papers.length,
        signed: signed.find((s) => s.id === i.id)?.n ?? 0,
        invitedBy: { id: i.invitedBy, name: by },
        invitedAt: i.invitedAt.toISOString(),
        expiresAt: expiresAt(i),
        user: i.userId ? { id: i.userId, name: names.find((n) => n.id === i.userId)?.name ?? null } : null,
      })),
    );
  });

  // POST /galaxy/staff/invites. An email is sent the Galaxy link; for a phone, the inviter shares it. Nobody's access
  // changes until the papers are signed.
  app.post("/galaxy/staff/invites", auth, staffOnly, async (c) => {
    const b = await parse(c, InviteStaff);
    if (!b) return invalid(c);
    const to = contactOf(c, b.to);
    if (to instanceof Response) return to;
    const contact = to.kind === "phone" ? to.e164 : to.email;
    const roleIds = [...new Set(b.roleIds)];
    // Whoever holds the contact now, verified or not, for the rule's checks; Accept checks the verified one.
    const [account] = await db.select().from(users).where(and(to.kind === "phone" ? eq(users.phone, contact) : eq(users.email, contact), isNull(users.deletedAt)));
    const held = account
      ? await db.selectDistinct({ roleId: staffGrants.roleId }).from(staffGrants).where(and(eq(staffGrants.userId, account.id), isNull(staffGrants.endedAt), inArray(staffGrants.roleId, roleIds)))
      : [];
    const ok = inviteRule(c.var.actor, account ? { id: account.id, owner: account.platformOwner, review: isReview(account), holdsAll: held.length === roleIds.length } : null);
    if (!ok.ok) return refuse(c, ok.error);
    // An email with no account on it yet: they sign up in Galaxy from the invite's link with it, adding their mobile
    // number on the way. Only while the opening gate is open: as a list it would send that number no code (the invite
    // lets only the email through). A phone works for anyone.
    if (to.kind === "email" && !account?.emailVerifiedAt && codes.openTo) return refuse(c, "noAccount");
    // Each paper a published staff document's latest version, with every blank but the person's name filled.
    const docIds = [...new Set(b.papers.map((p) => p.documentId))];
    if (docIds.length < b.papers.length) return fail(c, 400, "invalid", "Pick each paper once.");
    const docs = docIds.length ? await db.select().from(documents).where(inArray(documents.id, docIds)) : [];
    for (const p of b.papers) {
      const d = docs.find((x) => x.id === p.documentId);
      if (!d || d.audience !== "staff" || !d.publishedAt) return fail(c, 409, "notPublished", "Pick published staff papers only.");
      if ((await latestOf(db, d.slug)).id !== d.id) return fail(c, 409, "newer", `A newer version of ${d.title} is out. Reload, then pick again.`);
      const filled = fill(d.body, { name: p.fields.name ?? "-", date: "-", role: p.fields.role });
      if ("missing" in filled) return fail(c, 400, "blank", `${d.title} has {{${filled.missing[0]}}} to fill. Give the role on the papers.`);
      const bad = notWinAnsi(`${p.fields.name ?? ""}${p.fields.role ?? ""}`);
      if (bad) return fail(c, 400, "unsupported", `The name or role has ${bad}, which a signed copy can't hold yet. Use Latin letters.`);
    }
    try {
      const made = await db.transaction(async (tx) => {
        // Shared locks, as a grant takes: a role retired meanwhile isn't offered.
        const roles = await tx.select({ id: staffRoles.id, name: staffRoles.name }).from(staffRoles).where(and(inArray(staffRoles.id, roleIds), isNull(staffRoles.endedAt))).for("share");
        if (roles.length !== roleIds.length) return null;
        // One open invite per account too: none to its other phone or email, nor one it accepted (inviteTurn).
        if (account) {
          await inviteTurn(tx, account.id);
          const theirs = [account.phone, account.email].filter((x): x is string => !!x);
          const [other] = await tx
            .select({ id: staffInvites.id })
            .from(staffInvites)
            .where(
              and(
                or(eq(staffInvites.userId, account.id), inArray(staffInvites.contact, theirs)),
                ne(staffInvites.contact, contact),
                isNull(staffInvites.endedAt),
                isNull(staffInvites.signedAt),
                gt(staffInvites.invitedAt, new Date(now() - INVITE_DAYS * DAY)),
              ),
            );
          if (other) return "invited" as const;
        }
        // A lapsed invite to them ends here, so this one takes its place.
        const [old] = await tx.select().from(staffInvites).where(and(eq(staffInvites.contact, contact), isNull(staffInvites.endedAt), isNull(staffInvites.signedAt))).for("update");
        if (old && inviteState(old, now()) !== "lapsed") return "invited" as const;
        if (old) await endInvite(tx, old.id, "lapsed", c.var.actor.id, at());
        const [inv] = await tx.insert(staffInvites).values({ contact, roleIds, papers: b.papers, reason: b.reason, invitedBy: c.var.actor.id, invitedAt: at() }).returning();
        // Never the contact itself: it stays on the invite, so a deleted person leaves none in the log.
        await audit(tx, { actorId: c.var.actor.id, action: "staff.invite", reason: b.reason, data: { inviteId: inv!.id, by: to.kind, roles, papers: docIds, replaced: old?.id ?? null } });
        if (to.kind === "email") await notify({ to: { contact }, kind: "staffInvite" }, tx);
        return inv!;
      });
      if (!made) return fail(c, 404, "noRole", "That role has been retired, or isn't there. Reload and pick again.");
      if (made === "invited") return refuse(c, made);
      return c.json({ id: made.id, contact, state: "invited" }, 201);
    } catch (e) {
      if (taken(e)) return refuse(c, "invited"); // another invite to them landed at the same moment
      throw e;
    }
  });

  // POST /galaxy/staff/invites/:id/withdraw: until it's signed. Its unsigned papers go with it.
  app.post("/galaxy/staff/invites/:id/withdraw", auth, staffOnly, async (c) => {
    const b = await parse(c, StaffReason);
    if (!b) return invalid(c);
    const inv = await inviteById(c.req.param("id"));
    if (!inv) return nothing(c);
    const ok = withdrawRule(c.var.actor, inv, now());
    if (!ok.ok) return refuse(c, ok.error);
    const done = await db.transaction(async (tx) => {
      const again = withdrawRule(c.var.actor, await lockInvite(tx, inv.id), now());
      if (!again.ok) return again;
      const voided = await endInvite(tx, inv.id, "withdrawn", c.var.actor.id, at());
      await audit(tx, { actorId: c.var.actor.id, action: "staff.invite.withdraw", targetUser: inv.userId, reason: b.reason, data: { inviteId: inv.id, voided } });
      return again;
    });
    return done.ok ? c.body(null, 204) : refuse(c, done.error);
  });

  // The invitee. An invite is theirs before Accept if it went to their verified phone or email, and after it if they
  // accepted it.
  const mineInvite = (u: Env["Variables"]["user"], i: InviteRow) => (i.userId ? i.userId === u.id : contactsOf(u).includes(i.contact));

  // GET /me/staff-invite: the newest invite this account can answer or is onboarding through, or null. Never one for a
  // review account (auth/review.ts): an invite sent to an email before it became a review email is a real person's.
  app.get("/me/staff-invite", auth, async (c) => {
    const u = c.var.user;
    if (isReview(u)) return c.json(null);
    const mine = contactsOf(u);
    const rows = await db
      .select()
      .from(staffInvites)
      .where(and(isNull(staffInvites.endedAt), or(eq(staffInvites.userId, u.id), mine.length ? and(isNull(staffInvites.userId), inArray(staffInvites.contact, mine)) : undefined)))
      .orderBy(desc(staffInvites.invitedAt));
    // One accepted and under way comes first: Accept refuses another till it ends or starts.
    const live = rows.filter((r) => inviteState(r, now()) !== "lapsed");
    const inv = live.find((r) => r.acceptedAt && !r.signedAt) ?? live[0];
    if (!inv) return c.json(null);
    const where = (await statesOf([inv]))(inv);
    const roles = where.roleIds.length ? await db.select({ name: staffRoles.name }).from(staffRoles).where(inArray(staffRoles.id, where.roleIds)).orderBy(staffRoles.name) : [];
    const [by] = await db.select({ name: users.name }).from(users).where(eq(users.id, inv.invitedBy));
    const docIds = inv.papers.map((p) => p.documentId);
    const papers = inv.acceptedAt
      ? await db
          .select({ id: signatures.id, title: documents.title, signedAt: signatures.signedAt })
          .from(signatures)
          .innerJoin(documents, eq(documents.id, signatures.documentId))
          .where(and(eq(signatures.inviteId, inv.id), isNull(signatures.voidedAt)))
          .orderBy(signatures.requestedAt)
      : docIds.length
        ? (await db.select({ title: documents.title }).from(documents).where(inArray(documents.id, docIds))).map((d) => ({ id: null, title: d.title, signedAt: null }))
        : [];
    return c.json({
      id: inv.id,
      state: where.state,
      roles: roles.map((r) => r.name),
      invitedBy: by?.name ?? null,
      expiresAt: expiresAt(inv),
      papers: papers.map((p) => ({ ...p, signedAt: p.signedAt?.toISOString() ?? null })),
    } satisfies MyStaffInvite);
  });

  // POST /me/staff-invite/:id/accept: asks for its papers, each the latest version of what was picked, in one step.
  app.post("/me/staff-invite/:id/accept", auth, async (c) => {
    const u = c.var.user;
    const inv = await inviteById(c.req.param("id"));
    if (!inv) return refuse(c, "notFound");
    const ok = acceptInviteRule(inv, mineInvite(u, inv), now());
    if (!ok.ok) return refuse(c, ok.error === "lapsed" ? "inviteLapsed" : ok.error);
    if (isReview(u)) return refuse(c, "reviewAccount");
    // Not while their account is set to be deleted (askToSign refuses the papers too).
    if (u.deletionDueAt) return refuse(c, "leaving");
    // Nobody signs for an invite that couldn't start: the inviter's add, as if now. Again when it starts.
    const [inviter] = await db.select().from(users).where(eq(users.id, inv.invitedBy));
    const add = addRule(await actorOf(db, inviter!, now()), { id: u.id, owner: u.platformOwner }, now());
    if (!add.ok) return refuse(c, add.error === "forbidden" ? "inviteGone" : add.error);
    const held = await db.selectDistinct({ roleId: staffGrants.roleId }).from(staffGrants).where(and(eq(staffGrants.userId, u.id), isNull(staffGrants.endedAt), inArray(staffGrants.roleId, inv.roleIds)));
    if (held.length === inv.roleIds.length) return refuse(c, "hasRoles");
    try {
      const done = await db.transaction(async (tx) => {
        await inviteTurn(tx, u.id);
        const fresh = await lockInvite(tx, inv.id);
        const again = acceptInviteRule(fresh, mineInvite(u, fresh), now());
        if (!again.ok) return again;
        // One under way per account: two invites can both reach it when they went out before it had both contacts.
        const [other] = await tx
          .select({ id: staffInvites.id })
          .from(staffInvites)
          .where(and(eq(staffInvites.userId, u.id), isNull(staffInvites.endedAt), isNull(staffInvites.signedAt), gt(staffInvites.invitedAt, new Date(now() - INVITE_DAYS * DAY))));
        if (other) return "invited" as const;
        await tx.update(staffInvites).set({ userId: u.id, acceptedAt: at() }).where(eq(staffInvites.id, inv.id));
        for (const p of fresh.papers) {
          const [d] = await tx.select({ slug: documents.slug }).from(documents).where(eq(documents.id, p.documentId));
          // A version published since the invite went is the one signed. The slug's newest row is share-locked, as a
          // publish locks it first: one at the same moment waits for this step, then asks these papers again on its
          // version; or this waits for it and reads its version below. (askToSign's own lock, on the version it's given,
          // would wait and then find a newer one out.)
          await tx.select({ id: documents.id }).from(documents).where(eq(documents.slug, d!.slug)).orderBy(desc(documents.version)).limit(1).for("share");
          const latest = await latestOf(tx, d!.slug);
          const asked = await askToSign(tx, { documentId: latest.id, userId: u.id, fields: p.fields, by: fresh.invitedBy, at: at(), inviteId: fresh.id }, (a) => a === "staff");
          if ("error" in asked) throw new NotAsked(latest.title, asked.error[1]);
        }
        await audit(tx, { actorId: u.id, action: "staff.invite.accept", targetUser: u.id, data: { inviteId: inv.id } });
        return again;
      });
      if (done === "invited") return fail(c, 409, "invited", "You're already signing the papers of another staff invite. Finish or decline that one first.");
      if (!done.ok) return refuse(c, done.error === "lapsed" ? "inviteLapsed" : done.error);
      return c.json({ id: inv.id, state: "accepted" });
    } catch (e) {
      if (!(e instanceof NotAsked)) throw e;
      if (e.code === "asked") return fail(c, 409, "asked", `You already have ${e.title} to sign in My papers. Sign it, then accept this invite.`);
      if (e.code === "leaving") return refuse(c, "leaving"); // set to be deleted since the check above
      return fail(c, 409, "cantAccept", "This invite needs a change by whoever sent it. Ask them for a new one.");
    }
  });

  // POST /me/staff-invite/:id/decline: until it's signed. Its unsigned papers go with it. A review account has none.
  app.post("/me/staff-invite/:id/decline", auth, async (c) => {
    const u = c.var.user;
    if (isReview(u)) return refuse(c, "notFound");
    const inv = await inviteById(c.req.param("id"));
    if (!inv) return refuse(c, "notFound");
    const ok = declineRule(inv, mineInvite(u, inv), now());
    if (!ok.ok) return refuse(c, ok.error);
    const done = await db.transaction(async (tx) => {
      const fresh = await lockInvite(tx, inv.id);
      const again = declineRule(fresh, mineInvite(u, fresh), now());
      if (!again.ok) return again;
      const voided = await endInvite(tx, inv.id, "declined", u.id, at());
      await audit(tx, { actorId: u.id, action: "staff.invite.decline", targetUser: u.id, data: { inviteId: inv.id, voided } });
      return again;
    });
    return done.ok ? c.body(null, 204) : refuse(c, done.error);
  });

  // ---------- Galaxy: People ----------
  const peopleOnly = requirePage(db, now, "users");
  // Holders of Staff search too, for HQ app builds from before HQ50, which give access from Users.
  const peopleOrStaff = requirePage(db, now, "users", "staff");
  // Paging is how every contact could be taken, so each HEAVY_PAGES pages one person reads in a day (India's), of the
  // list or past a search's first, tell everyone with People; nobody is stopped (owner, 17 Nov 2026: "Alert on heavy
  // paging"). Every 20th, not only the first, so two pages read at once across the line can't skip it for the rest of the day.
  // A search's page read again (back from someone's page, or after a suspend) shows nobody new, so it counts once a day.
  const tellHeavyPaging = async (by: string, results?: string[]) => {
    const dayStart = new Date(Math.floor((now() + IST) / DAY) * DAY - IST);
    const mine = and(eq(auditLog.actorId, by), gte(auditLog.at, dayStart));
    // As jsonb, so a row whose page isn't a number is left out, never an error.
    const searched = and(eq(auditLog.action, "people.search"), sql`${auditLog.data}->'page' > '1'::jsonb`);
    if (results) {
      const [same] = await db.select({ n: count() }).from(auditLog).where(and(mine, searched, sql`${auditLog.data}->'results' = ${JSON.stringify(results)}::jsonb`));
      if (same!.n > 1) return; // this read's own row is one
    }
    const [today] = await db
      .select({ n: sql<number>`(count(*) filter (where ${auditLog.action} = 'people.list') + count(distinct ${auditLog.data}->'results') filter (where ${auditLog.action} = 'people.search'))::int` })
      .from(auditLog)
      .where(and(mine, or(eq(auditLog.action, "people.list"), searched)));
    if (today!.n % HEAVY_PAGES === 0) await say(await holders("users"), "staffHeavyPaging", { by, pages: today!.n });
  };
  // GET /galaxy/people?q=&page=: by exact phone or email, or by name, A to Z, 20 a page with the total (with no page,
  // the HQ app: the first 20, as an array); without q, every account, newest first, 50 a page (People only).
  // Contacts show in full to holders of Users, masked to holders of Staff alone. Every read is logged, by ids only.
  app.get("/galaxy/people", auth, peopleOrStaff, async (c) => {
    const shown = holds(c.var.actor, "users") ? person : masked;
    if (c.req.query("q") === undefined) {
      if (!holds(c.var.actor, "users")) return refuse(c, "forbidden");
      const { page, limit, offset } = listPage(c);
      const live = and(isNull(users.deletedAt), isNull(users.review)); // a deleted account's row stays, scrubbed, for bookings and payments
      const rows = await db.select().from(users).where(live).orderBy(desc(users.createdAt), desc(users.id)).limit(limit).offset(offset);
      const [total] = await db.select({ n: count() }).from(users).where(live);
      await db.transaction((tx) => audit(tx, { actorId: c.var.actor.id, action: "people.list", data: { page, results: rows.map((r) => r.id) } }));
      await tellHeavyPaging(c.var.actor.id);
      return c.json({ people: rows.map(person), total: total!.n, page, pageSize: limit } satisfies GalaxyPeople);
    }
    const q = (c.req.query("q") ?? "").trim();
    if (q.length < 3) return fail(c, 400, "invalid", "Type at least 3 characters.");
    const phone = readPhone(q);
    const exact = typeof phone === "string" && phone !== "abroad" ? eq(users.phone, phone) : q.includes("@") ? eq(users.email, q.toLowerCase()) : null;
    // Holders of Staff alone find someone by their exact number or email; browsing by name is Users'.
    if (!exact && !holds(c.var.actor, "users")) return fail(c, 400, "invalid", "Search by their exact phone number or email.");
    const where = exact ?? ilike(users.name, `%${q.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
    const found = and(where, isNull(users.deletedAt));
    const page = askedPage(c)?.page;
    const rows = await db.select().from(users).where(found).orderBy(users.name, users.id).limit(SEARCH_PAGE).offset(((page ?? 1) - 1) * SEARCH_PAGE);
    // Only ids are kept, never the phone or email typed, so a deleted person leaves no contact in the log.
    const by = exact ? (q.includes("@") ? "email" : "phone") : "name";
    await db.transaction((tx) => audit(tx, { actorId: c.var.actor.id, action: "people.search", data: { by, ...(page && { page }), results: rows.map((r) => r.id) } }));
    if (!page) return c.json(rows.map(shown) satisfies GalaxyPerson[]);
    if (page > 1) await tellHeavyPaging(c.var.actor.id, rows.map((r) => r.id));
    const [total] = await db.select({ n: count() }).from(users).where(found);
    return c.json({ people: rows.map(shown), total: total!.n, page, pageSize: SEARCH_PAGE } satisfies GalaxyPeople);
  });

  // GET /galaxy/people/:id: a person's page (Galaxy flow, People): contacts and the ways in, staff access, the hosts
  // they're an Admin of, signed-in devices and what staff did to the account. Opening it is logged.
  app.get("/galaxy/people/:id", auth, peopleOnly, async (c) => {
    const id = c.req.param("id");
    const [u] = isUuid(id) ? await db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))) : [];
    if (!u) return fail(c, 404, "notFound", "No account with that id.");
    // Staff access, and the staff.* rows in the history, are for holders of Staff, as the Staff page is.
    const seesStaff = holds(c.var.actor, "staff");
    const staff = !seesStaff ? null : u.platformOwner ? [...STAFF_PAGES] : await activePages(db, u.id, now());
    const onHosts = await db
      .select({ id: hosts.id, slug: hosts.slug, name: hosts.name, status: hosts.status, ownerId: hosts.ownerId })
      .from(teamRoles)
      .innerJoin(hosts, eq(hosts.id, teamRoles.hostId))
      .where(and(eq(teamRoles.userId, u.id), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNull(teamRoles.eventId)))
      .orderBy(hosts.name);
    const devices = await db
      .select({ name: sessions.name, client: sessions.client, since: sessions.createdAt, lastActive: sessions.lastActiveAt })
      .from(sessions)
      .where(and(eq(sessions.userId, u.id), isNull(sessions.endedAt), gt(sessions.expiresAt, at())))
      .orderBy(desc(sessions.lastActiveAt));
    // What was done to the account, never who opened this page: views would push the suspensions out of the last 50.
    const history = await db
      .select({ action: auditLog.action, by: users.name, reason: auditLog.reason, at: auditLog.at })
      .from(auditLog)
      .innerJoin(users, eq(users.id, auditLog.actorId))
      .where(and(eq(auditLog.targetUser, u.id), ne(auditLog.action, "people.view"), seesStaff ? undefined : notLike(auditLog.action, "staff.%")))
      .orderBy(desc(auditLog.at))
      .limit(50);
    await db.transaction((tx) => audit(tx, { actorId: c.var.actor.id, action: "people.view", targetUser: u.id }));
    return c.json({
      ...person(u),
      phoneVerified: !!u.phoneVerifiedAt,
      emailVerified: !!u.emailVerifiedAt,
      dob: u.dob,
      gender: u.gender,
      suspendedUntil: u.suspendedUntil?.toISOString() ?? null,
      suspensionReason: u.suspensionReason,
      deletionDue: u.deletionDueAt?.toISOString() ?? null,
      roomBarredAt: u.inRoomBarredAt?.toISOString() ?? null, // barred from every inRoom (rooms.ts)
      waitlistedAt: u.waitlistedAt?.toISOString() ?? null, // when they joined the old heyorbit.in waitlist
      review: isReview(u), // an App Store or Play reviewer's account (auth/review.ts), not a real person
      owner: seesStaff ? u.platformOwner : null,
      staff,
      hosts: onHosts.map(({ ownerId, ...h }) => ({ ...h, owner: ownerId === u.id })),
      devices: devices.map((d) => ({ ...d, since: d.since.toISOString(), lastActive: d.lastActive.toISOString() })),
      history: history.map((h) => ({ ...h, at: h.at.toISOString() })),
    } satisfies GalaxyPersonFile);
  });

  const isStaffAccount = async (userId: string) =>
    (await db.select({ id: staffGrants.id }).from(staffGrants).where(and(eq(staffGrants.userId, userId), isNull(staffGrants.endedAt))).limit(1)).length > 0;

  // POST /galaxy/people/:id/suspend: until a date, or closed for good. Ends every session at once, and suspends hosts
  // where they're the only Admin, so nothing keeps selling with nobody to answer.
  app.post("/galaxy/people/:id/suspend", auth, peopleOnly, async (c) => {
    const b = await parse(c, Suspend);
    if (!b) return invalid(c);
    if (b.until && Date.parse(b.until) <= now()) return fail(c, 400, "invalid", "Pick a time in the future, or close the account for good.");
    const id = c.req.param("id");
    const [target] = isUuid(id) ? await db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))) : [];
    if (!target) return fail(c, 404, "notFound", "No account with that id.");
    const ok = suspendRule(c.var.actor, { id: target.id, owner: target.platformOwner, staff: await isStaffAccount(target.id) });
    if (!ok.ok) return refuse(c, ok.error);

    const held = await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ suspendedAt: at(), suspendedUntil: b.until ? new Date(b.until) : null, suspensionReason: b.reason, updatedAt: at() })
        .where(eq(users.id, target.id));
      await tx.update(sessions).set({ endedAt: at() }).where(and(eq(sessions.userId, target.id), isNull(sessions.endedAt)));
      // Live hosts where no other Admin can answer: none, or only ones suspended themselves. A paused host isn't selling.
      const alone = await tx.execute<{ id: string }>(sql`
        select h.id from hosts h
        join team_roles t on t.host_id = h.id and t.user_id = ${target.id} and t.role = 'admin' and t.started_at is not null and t.ended_at is null
        where h.status = 'live'
          and not exists (select 1 from team_roles o join users ou on ou.id = o.user_id
                          where o.host_id = h.id and o.role = 'admin' and o.started_at is not null and o.ended_at is null
                            and o.user_id <> ${target.id}
                            and not (ou.suspended_at is not null and (ou.suspended_until is null or ou.suspended_until > ${at().toISOString()}::timestamptz)))`);
      const found = [...alone].map((r) => r.id);
      // Still live when the update lands: a host staff suspended meanwhile keeps its own suspension.
      const ids = found.length
        ? (await tx.update(hosts).set({ status: "suspended", suspendedWith: target.id, updatedAt: at() }).where(and(inArray(hosts.id, found), eq(hosts.status, "live"))).returning({ id: hosts.id })).map((r) => r.id)
        : [];
      await audit(tx, { actorId: c.var.actor.id, action: "people.suspend", targetUser: target.id, reason: b.reason, data: { until: b.until, hosts: ids } });
      return ids;
    });
    await notify({ to: { userId: target.id }, kind: "accountSuspended", data: { until: b.until, reason: b.reason } });
    await say(await holders("users"), "staffRiskyAction", { action: "people.suspend", userId: target.id, reason: b.reason, by: c.var.actor.id });
    return c.json({ id: target.id, suspended: true, hosts: held });
  });

  // POST /galaxy/people/:id/lift: lifts the suspension, and the hosts it suspended.
  app.post("/galaxy/people/:id/lift", auth, peopleOnly, async (c) => {
    const b = await parse(c, Lift);
    if (!b) return invalid(c);
    const id = c.req.param("id");
    const [target] = isUuid(id) ? await db.select().from(users).where(and(eq(users.id, id), isNull(users.deletedAt))) : [];
    if (!target) return fail(c, 404, "notFound", "No account with that id.");
    const ok = suspendRule(c.var.actor, { id: target.id, owner: target.platformOwner, staff: await isStaffAccount(target.id) });
    if (!ok.ok) return refuse(c, ok.error);
    if (!target.suspendedAt) return fail(c, 409, "notSuspended", "That account isn't suspended.");
    await db.transaction(async (tx) => {
      await tx.update(users).set({ suspendedAt: null, suspendedUntil: null, suspensionReason: null, updatedAt: at() }).where(eq(users.id, target.id));
      await liftHostsOf(tx, target.id, at());
      await audit(tx, { actorId: c.var.actor.id, action: "people.lift", targetUser: target.id, reason: b.reason });
    });
    await notify({ to: { userId: target.id }, kind: "accountLifted", data: {} });
    await tellWaiting(db, notify, target.id, at());
    await say(await holders("users"), "staffRiskyAction", { action: "people.lift", userId: target.id, reason: b.reason, by: c.var.actor.id });
    return c.json({ id: target.id, suspended: false });
  });

  return app;
}

