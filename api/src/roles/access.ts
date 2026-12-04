import { and, eq, gt, inArray, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { type NoticeKind, type Roles, STAFF_FEATURES, type StaffFeature, type Team } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { auditLog, hosts, staffGrants, staffRoles, teamRoles, users } from "../db/schema.ts";
import type { User } from "../auth/sessions.ts";
import { type Env, fail, isUuid, type Notify } from "../http.ts";
import { ownerOnly } from "../hosts/rules.ts";
import { type Actor, holds, INVITE_DAYS } from "./rules.ts";

// `ownerOnly` for queries: an archived host, or one archived and then suspended. `is not distinct from` keeps it
// true or false when lift_to is null.
export const ownerOnlySql = sql`(${hosts.status} = 'archived' or (${hosts.status} = 'suspended' and ${hosts.liftTo} is not distinct from 'archived'))`;

// A person's roles, read from the tables on every request, never from a token, so taking one away, or editing or
// retiring a role, is immediate.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Grants that have started and not ended, on roles that aren't retired.
export const started = (at: Date) => and(isNull(staffGrants.endedAt), isNotNull(staffGrants.startsAt), lte(staffGrants.startsAt, at), isNull(staffRoles.endedAt));

// The permissions a person holds through their roles, each once, in STAFF_FEATURES order.
export const activeFeatures = async (db: Db | Tx, userId: string, now: number) => {
  const rows = await db
    .selectDistinct({ f: sql<string>`unnest(${staffRoles.permissions})` })
    .from(staffGrants)
    .innerJoin(staffRoles, eq(staffRoles.id, staffGrants.roleId))
    .where(and(eq(staffGrants.userId, userId), started(new Date(now))));
  return STAFF_FEATURES.filter((f) => rows.some((r) => r.f === f));
};

export async function actorOf(db: Db | Tx, u: User, now: number): Promise<Actor> {
  return { id: u.id, owner: u.platformOwner, features: u.platformOwner ? STAFF_FEATURES : await activeFeatures(db, u.id, now) };
}

// What the app's mode switcher draws from: roles that have started only.
export async function rolesOf(db: Db, u: User, now: number): Promise<Roles> {
  const a = await actorOf(db, u, now);
  const seats = await db
    .select({ hostId: hosts.id, name: hosts.name, ownerId: hosts.ownerId, kind: hosts.kind, role: teamRoles.role })
    .from(teamRoles)
    .innerJoin(hosts, eq(hosts.id, teamRoles.hostId))
    // An archived host is closed to all but its owner, also while staff suspend it.
    .where(
      and(
        eq(teamRoles.userId, u.id),
        isNotNull(teamRoles.startedAt),
        isNull(teamRoles.endedAt),
        or(sql`not ${ownerOnlySql}`, eq(hosts.ownerId, u.id)),
      ),
    );
  return {
    teams: seats.map((s) => ({ hostId: s.hostId, kind: s.kind, name: s.name, owner: s.ownerId === u.id, admin: s.role === "admin", desk: s.role === "crew" && s.kind === "venue", events: {} })),
    staff: a.owner || a.features.length ? { owner: a.owner, features: [...a.features], confirmed: true } : null,
  };
}

export type StaffEnv = { Variables: Env["Variables"] & { actor: Actor } };

// Staff routes, each behind the feature it needs (any one of `fs`). To anyone without it, Galaxy doesn't exist.
// The phone's passcode on entering Galaxy (Roles decision 11) is the app's to ask; the API sees only the session.
export const requireFeature = (db: Db, now: () => number, ...fs: StaffFeature[]) =>
  createMiddleware<StaffEnv>(async (c, next) => {
    const actor = await actorOf(db, c.var.user, now());
    if (!fs.some((f) => holds(actor, f))) return fail(c, 404, "notFound", "There's nothing here.");
    c.set("actor", actor);
    await next();
  });

// The person's open seat on a host, if it has started.
const seatOf = async (db: Db, hostId: string, userId: string) =>
  (
    await db
      .select()
      .from(teamRoles)
      .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.userId, userId), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)))
  )[0] ?? null;

// The host in the path and the person's started seat on it.
export const teamOf = async (db: Db, hostId: string, userId: string) => {
  if (!isUuid(hostId)) return null;
  const [host] = await db.select().from(hosts).where(eq(hosts.id, hostId));
  if (!host || (ownerOnly(host) && host.ownerId !== userId)) return null;
  const mine = await seatOf(db, host.id, userId);
  return mine ? { host, mine } : null;
};

// Team changes need a live or paused host; a suspended one's team can still read (Hosts flow).
export const changeable = (h: typeof hosts.$inferSelect) => h.status === "live" || h.status === "paused";

// Staff never act on a host whose team they're on, or have just left (Roles flow). Matches by account or by a verified
// phone or email an invite went to. Only places they took count: one they started, one they accepted while it's still
// waiting (14 days), or one that had started and ended in the last 30 days. An invite they never accepted doesn't, or an
// Admin could shield a host from staff by inviting one of them, then withdrawing it or letting it lapse; and one they
// accepted that was never confirmed stops counting when it lapses, since they can't leave a place that never started.
// The platform owner is never locked out.
export const onHost = async (db: Db | Tx, hostId: string, u: User, now: number) => {
  if (u.platformOwner) return false;
  const mine = [u.phoneVerifiedAt && u.phone, u.emailVerifiedAt && u.email].filter((x): x is string => !!x);
  const [seat] = await db
    .select({ id: teamRoles.id })
    .from(teamRoles)
    .where(
      and(
        eq(teamRoles.hostId, hostId),
        mine.length ? or(eq(teamRoles.userId, u.id), inArray(teamRoles.contact, mine)) : eq(teamRoles.userId, u.id),
        or(
          and(
            isNull(teamRoles.endedAt),
            or(isNotNull(teamRoles.startedAt), and(isNotNull(teamRoles.acceptedAt), gt(teamRoles.addedAt, new Date(now - INVITE_DAYS * 24 * 3600 * 1000)))),
          ),
          and(isNotNull(teamRoles.startedAt), gt(teamRoles.endedAt, new Date(now - 30 * 24 * 3600 * 1000))),
        ),
      ),
    )
    .limit(1);
  return !!seat;
};

// Everyone who holds a feature: the platform owner, and active grants of a role that has it.
export const holdersOf = async (db: Db | Tx, f: StaffFeature, at: Date) => {
  const owners = await db.select({ id: users.id }).from(users).where(eq(users.platformOwner, true));
  const granted = await db
    .selectDistinct({ id: staffGrants.userId })
    .from(staffGrants)
    .innerJoin(staffRoles, eq(staffRoles.id, staffGrants.roleId))
    .where(and(sql`${f} = any(${staffRoles.permissions})`, started(at)));
  return [...new Set([...owners, ...granted].map((r) => r.id))];
};
export const tell = async (notify: Notify, ids: string[], kind: NoticeKind, data: Record<string, unknown>, key?: string) => {
  for (const userId of ids) await notify({ to: { userId }, kind, data, key });
};

// A person as Galaxy shows them: contacts stay masked until a reveal (a later slice).
export const masked = (u: typeof users.$inferSelect) => ({
  id: u.id,
  name: u.name,
  phone: u.phone ? `+91 ••••••${u.phone.slice(-4)}` : null,
  email: u.email ? `${u.email[0]}•••@${u.email.split("@")[1]}` : null,
  suspended: !!u.suspendedAt,
  since: u.createdAt.toISOString(),
});
// As holders of People see them: contacts in full (owner, 17 Nov 2026: "Contacts dont stay masked"). Holders of Staff
// alone, who only find someone by the exact contact they typed, and a host's owner on the host page stay masked.
export const person = (u: typeof users.$inferSelect) => ({ ...masked(u), phone: u.phone, email: u.email });

// The host's started Admins.
export const adminsOf = async (db: Db, hostId: string) =>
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
