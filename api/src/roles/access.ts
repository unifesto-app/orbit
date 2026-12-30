import { and, arrayOverlaps, eq, gt, gte, inArray, isNotNull, isNull, lte, or, sql, type SQLWrapper } from "drizzle-orm";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { routePath } from "hono/route";
import { featuresOf, type NoticeKind, ROLE_PAGES, type RolePage, type Roles, STAFF_FEATURES, STAFF_PAGES, type StaffPage, type Team } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { auditLog, documents, events, hosts, signatures, staffGrants, staffInvites, staffRoles, teamRoles, users } from "../db/schema.ts";
import type { User } from "../auth/sessions.ts";
import { type Env, fail, isUuid, type Notify } from "../http.ts";
import { ownerOnly } from "../hosts/rules.ts";
import { currentOn } from "../sign/routes.ts";
import { FILES, SAMPLES } from "../auth/review-demo.ts";
import { type Actor, addRule, DOOR_CLOSES_AFTER, type EventRole, eventSeatOf, holds, INVITE_DAYS, inviteOpen, inviteState } from "./rules.ts";

// `ownerOnly` for queries: an archived host, or one archived and then suspended. `is not distinct from` keeps it
// true or false when lift_to is null.
export const ownerOnlySql = sql`(${hosts.status} = 'archived' or (${hosts.status} = 'suspended' and ${hosts.liftTo} is not distinct from 'archived'))`;

// A person's roles, read from the tables on every request, never from a token, so taking one away, or editing or
// retiring a role, is immediate.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Grants that have started and not ended, on roles that aren't retired.
export const started = (at: Date) => and(isNull(staffGrants.endedAt), isNotNull(staffGrants.startsAt), lte(staffGrants.startsAt, at), isNull(staffRoles.endedAt));

// The pages a person holds through their roles, each once, in STAFF_PAGES order; never an owner page (ROLE_PAGES).
export const activePages = async (db: Db | Tx, userId: string, now: number) => {
  const rows = await db
    .selectDistinct({ p: sql<string>`unnest(${staffRoles.permissions})` })
    .from(staffGrants)
    .innerJoin(staffRoles, eq(staffRoles.id, staffGrants.roleId))
    .where(and(eq(staffGrants.userId, userId), started(new Date(now))));
  return ROLE_PAGES.filter((p) => rows.some((r) => r.p === p));
};

export async function actorOf(db: Db | Tx, u: User, now: number): Promise<Actor> {
  return { id: u.id, owner: u.platformOwner, pages: u.platformOwner ? STAFF_PAGES : await activePages(db, u.id, now) };
}

// What the app's mode switcher draws from: roles that have started only. A review account (auth/review.ts) never shows
// real staff access, whatever it holds. HQ's looks like staff, so the hq app shows Home, and holds nothing: requirePage
// answers it samples or "demo". Only /me shows this; nothing on the API side reads it.
export async function rolesOf(db: Db, u: User, now: number): Promise<Roles> {
  const a = await actorOf(db, u, now);
  const seats = await db
    .select({ hostId: hosts.id, name: hosts.name, ownerId: hosts.ownerId, kind: hosts.kind, status: hosts.status, liftTo: hosts.liftTo, role: teamRoles.role, eventId: teamRoles.eventId })
    .from(teamRoles)
    .innerJoin(hosts, eq(hosts.id, teamRoles.hostId))
    .leftJoin(events, eq(events.id, teamRoles.eventId))
    // An archived host is closed to all but its owner, also while staff suspend it.
    .where(
      and(
        eq(teamRoles.userId, u.id),
        isNotNull(teamRoles.startedAt),
        isNull(teamRoles.endedAt),
        seatLive(now),
        or(sql`not ${ownerOnlySql}`, eq(hosts.ownerId, u.id)),
      ),
    )
    // Seats on a host (Admin, Desk) first, as they were taken. Then event seats, soonest first: events not yet over by their
    // start, so the one on now leads (a festival before the gig inside it, the late show before the early one whose door is
    // still open); then those over, door still open; then those with no date yet; cancelled last. The app (EVENT13) lands a
    // lead or Crew on the first.
    .orderBy(
      sql`case when ${teamRoles.eventId} is null then 0 when ${events.status} = 'cancelled' then 4 when ${events.endsAt} is null then 3 when ${events.endsAt} < ${new Date(now).toISOString()}::timestamptz then 2 else 1 end`,
      sql`${events.startsAt} nulls last`,
      events.endsAt,
      events.id,
      teamRoles.startedAt,
    );
  // One team per host: its seat on the host (Admin, Desk) and its seats on the host's events, so each app knows where to
  // send the person (a lead to their event, Crew to its door). Both keep the seats' order: eventRoles' keys are uuids, which
  // objects, JSON and the contract's record keep in insertion order.
  const teams = new Map<string, Team>();
  for (const s of seats) {
    const t = teams.get(s.hostId) ?? { hostId: s.hostId, kind: s.kind, name: s.name, owner: s.ownerId === u.id, admin: false, desk: false, events: {}, eventRoles: {}, status: teamStatus(s) };
    if (s.eventId) t.eventRoles[s.eventId] = s.role === "lead" ? "lead" : "crew";
    else if (s.role === "admin") t.admin = true;
    else t.desk = s.kind === "venue";
    teams.set(s.hostId, t);
  }
  return {
    teams: [...teams.values()],
    staff: u.review
      ? u.review === "hq"
        ? { owner: false, pages: [...ROLE_PAGES], features: [...STAFF_FEATURES], confirmed: true, demo: true } // no owner page: nothing would answer it
        : null
      : a.owner || a.pages.length
        ? { owner: a.owner, pages: [...a.pages], features: featuresOf(a.pages), confirmed: true }
        : null,
  };
}

// A team's host status for /me: suspended reads as archived when a lift returns it there (ownerOnly), else as paused, as
// it's closed to players and the owner can't act on it.
const teamStatus = (h: { status: string; liftTo: string | null }): Team["status"] =>
  ownerOnly(h) ? "archived" : h.status === "suspended" ? "paused" : (h.status as Team["status"]);

export type StaffEnv = { Variables: Env["Variables"] & { actor: Actor } };

// Staff routes, each behind the HQ page that reads it (any one of `ps`; STAFF_PAGES for any staff member). To anyone
// without it, Galaxy doesn't exist.
// The phone's passcode on entering Galaxy (Roles decision 11) is the app's to ask; the API sees only the session.
// An App Review account (auth/review.ts) never gets past here, whatever it holds: no staff access is read for it and no
// staff handler runs, so no audit row (signedIn before this has read its session and marked it active, as for anyone).
// HQ's gets the route's sample answer if it has one (auth/review-demo.ts), and on any other staff route 403 "demo" (a
// file with DEMO_FILE's words); every other review account gets the same 404.
// POST /galaxy/assistant answers HQ's review account before this, from the Dashboard's sample (ask.ts).
export const DEMO = { error: "demo", message: "Demo account: changes are off." } as const;
export const DEMO_FILE = { error: "demo", message: "Demo account: files are off." } as const;
export const requirePage = (db: Db, now: () => number, ...ps: readonly StaffPage[]) =>
  createMiddleware<StaffEnv>(async (c, next) => {
    const nothing = () => fail(c, 404, "notFound", "There's nothing here.");
    if (c.var.user.review) {
      if (c.var.user.review !== "hq") return nothing();
      const key = `${c.req.method} ${routePath(c)}`;
      const sample = SAMPLES.get(key);
      if (sample) return c.json(sample(now(), c.req.query(), c.req.param()));
      const no = FILES.has(key) ? DEMO_FILE : DEMO;
      return fail(c, 403, no.error, no.message);
    }
    const actor = await actorOf(db, c.var.user, now());
    if (!ps.some((p) => holds(actor, p))) return nothing();
    c.set("actor", actor);
    await next();
  });

// The person's open seat on the host itself (Admin, Desk), if it has started. Never a seat on one of its events: that
// gives nothing on the host (eventTeamOf below).
const seatOf = async (db: Db | Tx, hostId: string, userId: string) =>
  (
    await db
      .select()
      .from(teamRoles)
      .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.userId, userId), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNull(teamRoles.eventId)))
  )[0] ?? null;

// The host in the path and the person's started seat on it.
export const teamOf = async (db: Db | Tx, hostId: string, userId: string) => {
  if (!isUuid(hostId)) return null;
  const [host] = await db.select().from(hosts).where(eq(hosts.id, hostId));
  if (!host || (ownerOnly(host) && host.ownerId !== userId)) return null;
  const mine = await seatOf(db, host.id, userId);
  return mine ? { host, mine } : null;
};

// Who someone is on one event (B10): "admin" of its host, its "lead", "crew" (its own Crew, or Desk on its host), or
// nobody (null, the usual 404). Every event route asks this and nothing else (B11): a seat on one event gives nothing on
// another, and ends with its door (rules.ts, eventSeatOf). Read from the tables on every request, as teamOf is; `mine`
// is the seat that answered (no event: an Admin's or Desk's). An archived host is its owner's alone, as in teamOf.
export const eventTeamOf = async (db: Db | Tx, eventId: string, userId: string, now: number) => {
  if (!isUuid(eventId)) return null;
  const [row] = await db.select({ event: events, host: hosts }).from(events).innerJoin(hosts, eq(hosts.id, events.hostId)).where(eq(events.id, eventId));
  if (!row || (ownerOnly(row.host) && row.host.ownerId !== userId)) return null;
  const seats = await db
    .select()
    .from(teamRoles)
    .where(
      and(
        eq(teamRoles.hostId, row.host.id),
        eq(teamRoles.userId, userId),
        isNotNull(teamRoles.startedAt),
        isNull(teamRoles.endedAt),
        or(isNull(teamRoles.eventId), eq(teamRoles.eventId, row.event.id)),
      ),
    );
  const mine = eventSeatOf(seats, row.event, now);
  return mine ? { ...row, mine, role: mine.role as EventRole } : null;
};

// eventTeamOf for one route (B11): the answer when the person's role is one the route lets in (rules.ts: ADMIN_ONLY,
// LEAD_TOO, CREW_TOO); anyone else is nobody, the same 404 as no such event. In a transaction, after the host's lock,
// it's the re-read that lets a seat removed or ended since the first read stand.
export const eventAs = async (db: Db | Tx, eventId: string, userId: string, now: number, who: readonly EventRole[]) => {
  const t = await eventTeamOf(db, eventId, userId, now);
  return t && who.includes(t.role) ? t : null;
};

// A seat that hasn't ended with its event's door (rules.ts, doorClosed), for a query that left-joins the seat's event.
export const seatLive = (now: number) => or(isNull(teamRoles.eventId), isNull(events.endsAt), gte(events.endsAt, new Date(now - DOOR_CLOSES_AFTER)));

// Team changes need a live or paused host; a suspended one's team can still read (Hosts flow).
export const changeable = (h: typeof hosts.$inferSelect) => h.status === "live" || h.status === "paused";

// Staff never act on a host whose team they're on, or have just left (Roles flow). Matches by account or by a verified
// phone or email an invite went to. Only places they took count: one they started, one they accepted while it's still
// waiting (14 days), or one that had started and ended in the last 30 days. An invite they never accepted doesn't, or an
// Admin could shield a host from staff by inviting one of them, then withdrawing it or letting it lapse; and one they
// accepted that was never confirmed stops counting when it lapses, since they can't leave a place that never started.
// A seat on one event ends with its door, with no ended_at: a started one counts as one that ended then, and one accepted
// and never confirmed stops counting then, as it would on lapsing.
// The platform owner is never locked out.
const seatsOf = (u: User, now: number) => {
  const mine = [u.phoneVerifiedAt && u.phone, u.emailVerifiedAt && u.email].filter((x): x is string => !!x);
  // A seat with no event, or on one whose door closed no more than `ms` ago (or is still open).
  const doorWithin = (ms: number) =>
    sql`(${teamRoles.eventId} is null or exists (select 1 from events e where e.id = ${teamRoles.eventId}
         and (e.ends_at is null or e.ends_at >= ${new Date(now - ms - DOOR_CLOSES_AFTER).toISOString()}::timestamptz)))`;
  return and(
    mine.length ? or(eq(teamRoles.userId, u.id), inArray(teamRoles.contact, mine)) : eq(teamRoles.userId, u.id),
    or(
      and(
        isNull(teamRoles.endedAt),
        or(
          and(isNotNull(teamRoles.startedAt), doorWithin(30 * 24 * 3600 * 1000)),
          and(isNotNull(teamRoles.acceptedAt), gt(teamRoles.addedAt, new Date(now - INVITE_DAYS * 24 * 3600 * 1000)), doorWithin(0)),
        ),
      ),
      and(isNotNull(teamRoles.startedAt), gt(teamRoles.endedAt, new Date(now - 30 * 24 * 3600 * 1000))),
    ),
  );
};
export const onHost = async (db: Db | Tx, hostId: string, u: User, now: number) => {
  if (u.platformOwner) return false;
  const [seat] = await db.select({ id: teamRoles.id }).from(teamRoles).where(and(eq(teamRoles.hostId, hostId), seatsOf(u, now))).limit(1);
  return !!seat;
};
export const ownHost = (c: Context) =>
  fail(c, 403, "ownHost", "Staff never act on a host they're on, invited to or left in the last 30 days. Ask another staff member with this access.");
// Nor on their own booking, payment, refund ask or slot hold: `userId` is its person (payer, holder and player are one),
// their account or another of theirs: one signed in where they have signed in too, ended or not: on the same device (a
// sessions row each with the same device_hash) or in Orbit's phone apps on the same phone (the same phone_hash, from
// the vendor id the apps send). `ownBy` is that as a condition on a column. The platform owner, as above, is never
// locked out: nothing is theirs.
// ponytail: a device is one app install or one site in one browser. The phone id joins the apps on one phone, only so
// far: on Android, only apps signed with the same key (ANDROID_ID is per signing key since Android 8); on iOS it changes
// once every Orbit app is removed; and each session keeps only the last one it sent. The web is matched only by site
// (Galaxy, the Console and heyorbit.in each their own). So a second account only ever signed in on another phone,
// browser or site, or in an app build from before the phone id, isn't seen; a match is all the API knows of who holds
// an account, as onHost knows a seat by verified phone or email. And a shared office browser or test phone makes every
// account signed in there one person's, for good.
export const ownBy = (u: User, userId: SQLWrapper) =>
  u.platformOwner
    ? sql`false`
    : sql`(${userId} = ${u.id} or exists (select 1 from sessions mine join sessions theirs
         on (theirs.device_hash = mine.device_hash or theirs.phone_hash = mine.phone_hash)
       where mine.user_id = ${u.id} and theirs.user_id = ${userId}))`;
export const isOwn = async (db: Db | Tx, u: User, userId: string | null) => {
  if (u.platformOwner || !userId) return false;
  if (userId === u.id) return true;
  const [r] = await db.execute<{ own: boolean }>(sql`select ${ownBy(u, sql`${userId}::uuid`)} as own`);
  return r?.own === true;
};
export const ownBooking = (c: Context) =>
  fail(c, 403, "ownBooking", "Staff never act on their own booking, payment or slot hold. Ask another staff member with this access.");
// Every host onHost is true of, in one read: for lists that would otherwise ask onHost once per host.
export const hostsOn = async (db: Db | Tx, u: User, now: number) =>
  new Set(u.platformOwner ? [] : (await db.selectDistinct({ id: teamRoles.hostId }).from(teamRoles).where(seatsOf(u, now))).map((r) => r.id));

// Everyone who holds any of these pages: the platform owner, and active grants of a role that has one. Never a review
// account (auth/review.ts), whatever it holds, so staff notices never reach one.
export const holdersOf = async (db: Db | Tx, ps: readonly StaffPage[], at: Date) => {
  const owners = await db.select({ id: users.id }).from(users).where(and(eq(users.platformOwner, true), isNull(users.review)));
  const granted = await db
    .selectDistinct({ id: staffGrants.userId })
    .from(staffGrants)
    .innerJoin(staffRoles, eq(staffRoles.id, staffGrants.roleId))
    .innerJoin(users, and(eq(users.id, staffGrants.userId), isNull(users.review)))
    .where(and(arrayOverlaps(staffRoles.permissions, [...ps] as RolePage[]), started(at))); // an owner page is in no role
  return [...new Set([...owners, ...granted].map((r) => r.id))];
};
export const tell = async (notify: Notify, ids: string[], kind: NoticeKind, data: Record<string, unknown>, key?: string) => {
  for (const userId of ids) await notify({ to: { userId }, kind, data, key });
};
// A staff queue notice (HQ build plan PR 17), sent after the action committed, to each holder of `ps` that `skip` leaves.
// It never throws: a failure is logged (the kind and the error code only) and the action stands; a `skip` that fails for
// one holder leaves that holder out, not the rest. `key` makes a retry a no-op (the notifier's dedupe key, per holder).
export const tellQueue = async (
  db: Db,
  notify: Notify,
  ps: readonly StaffPage[],
  kind: NoticeKind,
  data: Record<string, unknown>,
  key: string,
  at: Date,
  skip?: (id: string) => boolean | Promise<boolean>,
) => {
  const failed = (e: unknown) => {
    const err = e as { code?: string; cause?: { code?: string } };
    console.error(`[notify] ${kind} not sent to staff (${err?.cause?.code ?? err?.code ?? "error"})`);
  };
  let ids: string[];
  try {
    ids = await holdersOf(db, ps, at);
  } catch (e) {
    return failed(e);
  }
  for (const userId of ids) {
    try {
      if (skip && (await skip(userId))) continue;
      await notify({ to: { userId }, kind, data, key }); // no tx: the notifier runs and catches its own
    } catch (e) {
      failed(e);
    }
  }
};

// Locks these people's rows, in id order so two changes never wait on each other. Every change to someone's staff
// access locks them before reading what they hold, so two changes to one person take turns, and each reads what the
// other committed. "No key update", not "update": it still makes them take turns, but doesn't block the foreign-key
// checks of audit rows and grants that name them, which deadlocked a confirm against a cancel of the same grant.
export const lock = (tx: Tx, ids: string[]) => tx.select().from(users).where(inArray(users.id, ids)).orderBy(users.id).for("no key update");

// ---------- Staff onboarding (Galaxy staff plan, PR 8) ----------

type InviteRow = typeof staffInvites.$inferSelect;

// The invite's roles, given in the caller's transaction once its papers are signed: one grant each, added by the inviter
// as if now, so the platform owner's start at once and anyone else's wait for a second holder of Staff (confirmRule;
// never the inviter). Roles retired meanwhile, and ones the person already has, are left out. An inviter who lost Staff
// meanwhile, a person who became the owner, or no role left starts nothing: the invite ends.
export async function startInvite(tx: Tx, inv: InviteRow, at: Date, notify: Notify) {
  const userId = inv.userId!;
  // Roles before people, as a role's edit locks it before its holders.
  const roles = await tx
    .select({ id: staffRoles.id, name: staffRoles.name, permissions: staffRoles.permissions })
    .from(staffRoles)
    .where(and(inArray(staffRoles.id, inv.roleIds), isNull(staffRoles.endedAt)))
    .for("share");
  const people = await lock(tx, [inv.invitedBy, userId]);
  const by = people.find((p) => p.id === inv.invitedBy)!;
  const person = people.find((p) => p.id === userId)!;
  const ok = addRule(await actorOf(tx, by, at.getTime()), { id: person.id, owner: person.platformOwner }, at.getTime());
  if (!ok.ok || !roles.length) {
    await tx.update(staffInvites).set({ endedAt: at, endReason: "withdrawn" }).where(eq(staffInvites.id, inv.id));
    await tx.insert(auditLog).values({ actorId: userId, action: "staff.invite.void", targetUser: userId, data: { inviteId: inv.id, why: ok.ok ? "noRoles" : ok.error }, at });
    return null;
  }
  const grants = await tx
    .insert(staffGrants)
    .values(roles.map((r) => ({ userId, roleId: r.id, addedBy: inv.invitedBy, addedAt: at, startsAt: ok.startsAt })))
    .onConflictDoNothing()
    .returning({ id: staffGrants.id });
  await tx.update(staffInvites).set({ signedAt: at }).where(eq(staffInvites.id, inv.id));
  const data = { inviteId: inv.id, by: inv.invitedBy, roles, startsAt: ok.startsAt, grants: grants.map((g) => g.id) };
  await tx.insert(auditLog).values({ actorId: userId, action: "staff.invite.start", targetUser: userId, reason: inv.reason, data, at });
  // As a direct grant tells them: everyone with Staff.
  const told = { userId, roles: roles.map((r) => r.name), reason: inv.reason, by: inv.invitedBy, startsAt: ok.startsAt?.toISOString() ?? null, grants: data.grants };
  for (const id of await holdersOf(tx, ["staff"], at)) await notify({ to: { userId: id }, kind: "staffGrantAdded", data: told }, tx);
  return { startsAt: ok.startsAt };
}

// The sign route's one call (sign/routes.ts), in the signing transaction, after the signature row: once the person is
// current on every paper of the invite (currentOn: a version since the last that asked everyone to sign again), its
// roles start. An ended, lapsed or started invite, or another account's, starts nothing.
export async function papersDone(tx: Tx, inviteId: string, userId: string, at: Date, notify: Notify) {
  // Locked: a withdraw waits for this and then finds it signed, or this waits for a withdraw and finds it ended.
  const [inv] = await tx.select().from(staffInvites).where(eq(staffInvites.id, inviteId)).for("update");
  if (!inv || inv.userId !== userId || inviteState(inv, at.getTime()) !== "accepted") return null;
  // Each of its papers signed (none left open), and on the version that counts now: one signed outside the invite
  // never stands in for an invite paper still open.
  const [open] = await tx.select({ id: signatures.id }).from(signatures).where(and(eq(signatures.inviteId, inv.id), isNull(signatures.signedAt), isNull(signatures.voidedAt))).limit(1);
  if (open) return null;
  // And each signed within the invite: a paper voided and not asked again (a publish meeting the lapse) leaves no open
  // row, and an earlier signature outside the invite must not stand in for it then either.
  const signed = await tx
    .select({ slug: documents.slug })
    .from(signatures)
    .innerJoin(documents, eq(documents.id, signatures.documentId))
    .where(and(eq(signatures.inviteId, inv.id), isNotNull(signatures.signedAt), isNull(signatures.voidedAt)));
  const has = new Set(signed.map((s) => s.slug));
  const docs = await tx.select({ slug: documents.slug }).from(documents).where(inArray(documents.id, inv.papers.map((p) => p.documentId)));
  for (const d of docs) if (!has.has(d.slug) || !(await currentOn(tx, d.slug, userId))) return null;
  return startInvite(tx, inv, at, notify);
}

// Ends an invite and withdraws its papers nobody has signed. A paper being signed this moment is skipped, not waited for
// (its signing locks it, then waits for the invite): that signing then finds the invite ended and starts nothing.
export async function endInvite(tx: Tx, id: string, reason: "withdrawn" | "declined" | "lapsed", by: string, at: Date) {
  const open = tx
    .select({ id: signatures.id })
    .from(signatures)
    .where(and(eq(signatures.inviteId, id), isNull(signatures.signedAt), isNull(signatures.voidedAt)))
    .for("update", { skipLocked: true });
  const voided = await tx.update(signatures).set({ voidedAt: at, voidedBy: by }).where(inArray(signatures.id, open)).returning({ id: signatures.id });
  await tx.update(staffInvites).set({ endedAt: at, endedBy: by, endReason: reason }).where(eq(staffInvites.id, id));
  return voided.map((v) => v.id);
}

// Whether an invite still takes papers (askToSign, sign/routes.ts: Accept, and a publish asking a paper again), held so
// till the caller commits. Shared, after the paper's own rows, as a sign takes them: a withdraw locks the invite first
// but never waits on a paper (endInvite skips a locked one), so it waits for this step and then voids the paper asked
// here, or this waits for it and asks nothing.
export const inviteStillOpen = async (tx: Tx, id: string, at: Date) => {
  const [inv] = await tx.select().from(staffInvites).where(eq(staffInvites.id, id)).for("share");
  return !!inv && inviteOpen(inv, at.getTime());
};

// Whether a phone or email gets a code while the opening gate is a list (auth/codes.ts): an open staff invite went to it,
// or it's the verified phone or email of an account that came in by a signed invite and still has staff access, started
// or waiting. So it follows a changed number, and closes when their access ends.
export async function invitedContact(db: Db, contact: string, now: number) {
  const [open] = await db
    .select({ id: staffInvites.id })
    .from(staffInvites)
    .where(and(eq(staffInvites.contact, contact), isNull(staffInvites.endedAt), isNull(staffInvites.signedAt), gt(staffInvites.invitedAt, new Date(now - INVITE_DAYS * 24 * 3600 * 1000))))
    .limit(1);
  if (open) return true;
  const [staff] = await db
    .select({ id: users.id })
    .from(users)
    .innerJoin(staffInvites, and(eq(staffInvites.userId, users.id), isNotNull(staffInvites.signedAt)))
    .innerJoin(staffGrants, and(eq(staffGrants.userId, users.id), isNull(staffGrants.endedAt)))
    .where(or(and(eq(users.phone, contact), isNotNull(users.phoneVerifiedAt)), and(eq(users.email, contact), isNotNull(users.emailVerifiedAt))))
    .limit(1);
  return !!staff;
}

// A phone or email masked: "+91 ••••••3210", "r•••@example.com". Anything else (a scrubbed "deleted") as it is.
export const maskContact = (c: string) => (c.startsWith("+") ? `+91 ••••••${c.slice(-4)}` : c.includes("@") ? `${c[0]}•••@${c.split("@")[1]}` : c);
// A person as Galaxy shows them: contacts stay masked until a reveal (a later slice).
export const masked = (u: typeof users.$inferSelect) => ({
  id: u.id,
  name: u.name,
  phone: u.phone ? maskContact(u.phone) : null,
  email: u.email ? maskContact(u.email) : null,
  suspended: !!u.suspendedAt,
  since: u.createdAt.toISOString(),
});
// As holders of People see them: contacts in full (owner, 17 Nov 2026: "Contacts dont stay masked"). Holders of Staff
// alone, who only find someone by the exact contact they typed, and a host's owner on the host page stay masked.
export const person = (u: typeof users.$inferSelect) => ({ ...masked(u), phone: u.phone, email: u.email });

// The host's started Admins.
export const adminsOf = async (db: Db | Tx, hostId: string) =>
  (
    await db
      .select({ id: teamRoles.userId })
      .from(teamRoles)
      .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)))
  ).map((a) => a.id!);

// The person is back: every host suspended for want of an Admin goes live again where they're a started Admin, whoever's
// suspension took it down (Staff's own suspensions of a host aren't tied to an account and stay).
export const liftHostsOf = (tx: Db | Tx, userId: string, at: Date) =>
  tx
    .update(hosts)
    .set({ status: "live", suspendedWith: null, updatedAt: at })
    .where(
      and(
        eq(hosts.status, "suspended"),
        isNotNull(hosts.suspendedWith),
        sql`exists (select 1 from team_roles t where t.host_id = ${hosts.id} and t.user_id = ${userId} and t.role = 'admin'
                    and t.started_at is not null and t.ended_at is null)`,
      ),
    );

// A live host whose started Admins are all suspended goes on hold, tied to one of them, so nothing keeps selling with
// nobody to answer. Run after anything that takes an Admin away.
export const holdIfUnanswered = (tx: Db | Tx, hostId: string, at: Date) =>
  tx.execute(sql`
    update hosts h set status = 'suspended', updated_at = ${at.toISOString()}::timestamptz,
      suspended_with = (select t.user_id from team_roles t where t.host_id = h.id and t.role = 'admin'
                        and t.started_at is not null and t.ended_at is null limit 1)
    where h.id = ${hostId} and h.status = 'live'
      and exists (select 1 from team_roles t where t.host_id = h.id and t.role = 'admin' and t.started_at is not null and t.ended_at is null)
      and not exists (select 1 from team_roles t join users u on u.id = t.user_id
                      where t.host_id = h.id and t.role = 'admin' and t.started_at is not null and t.ended_at is null
                        and not (u.suspended_at is not null and (u.suspended_until is null or u.suspended_until > ${at.toISOString()}::timestamptz)))`);

// A suspension with an end date that has passed: cleared, with its hosts, the next time the person signs in.
export async function clearLapsedSuspension(db: Db, u: User, now: number): Promise<User> {
  if (!u.suspendedAt || !u.suspendedUntil || u.suspendedUntil.getTime() > now) return u;
  const at = new Date(now);
  return db.transaction(async (tx) => {
    const [cleared] = await tx
      .update(users)
      .set({ suspendedAt: null, suspendedUntil: null, suspensionReason: null, updatedAt: at })
      // Only the suspension that lapsed: one placed meanwhile stands.
      .where(and(eq(users.id, u.id), lte(users.suspendedUntil, at)))
      .returning();
    if (!cleared) return u;
    await liftHostsOf(tx, u.id, at);
    await tx.insert(auditLog).values({ actorId: u.id, action: "people.lapse", targetUser: u.id, at });
    return cleared;
  });
}
