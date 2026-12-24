import { OWNER_PAGES, type StaffPage } from "@orbit/contract";

// Who may make roles, give, confirm and take them, act on people, and run a host's team (Orbit flows: Roles). Pure, so
// each rule is tested as a table in rules.test.ts; the routes load the rows and apply the answer.

const DAY = 24 * 3600 * 1000;
export const INVITE_DAYS = 14;

export type Actor = { id: string; owner: boolean; pages: readonly StaffPage[] };
// An owner page (OWNER_PAGES) is the platform owner's alone, whatever a role row says.
const ownerPages: readonly StaffPage[] = OWNER_PAGES;
export const holds = (a: Actor, p: StaffPage) => a.owner || (!ownerPages.includes(p) && a.pages.includes(p));

type No<E extends string> = { ok: false; error: E };

// Giving a feature: a holder of Staff adds it, never to themselves. The platform owner's adds start at once (every holder
// of Staff is emailed); anyone else's wait for a second holder to confirm.
export function addRule(actor: Actor, target: { id: string; owner: boolean }, now: number): { ok: true; startsAt: Date | null } | No<"forbidden" | "self" | "owner"> {
  if (!holds(actor, "staff")) return { ok: false, error: "forbidden" };
  if (target.id === actor.id) return { ok: false, error: "self" };
  if (target.owner) return { ok: false, error: "owner" }; // holds everything already
  return { ok: true, startsAt: actor.owner ? new Date(now) : null };
}

export type Grant = { userId: string; addedBy: string; startsAt: Date | null; endedAt: Date | null };

// Confirming: a holder of Staff who is neither the adder nor the person.
export function confirmRule(actor: Actor, g: Grant): { ok: true } | No<"forbidden" | "notWaiting" | "self"> {
  if (!holds(actor, "staff")) return { ok: false, error: "forbidden" };
  if (g.endedAt || g.startsAt) return { ok: false, error: "notWaiting" };
  if (actor.id === g.addedBy || actor.id === g.userId) return { ok: false, error: "self" };
  return { ok: true };
}

// Taking a feature away, or cancelling one still waiting: at once, by any holder of Staff but the person.
export function endRule(actor: Actor, g: Grant): { ok: true } | No<"forbidden" | "notOpen" | "self"> {
  if (!holds(actor, "staff")) return { ok: false, error: "forbidden" };
  if (g.endedAt) return { ok: false, error: "notOpen" };
  if (actor.id === g.userId) return { ok: false, error: "self" };
  return { ok: true };
}

// Making, editing or retiring a role: the platform owner only, as an edit changes every holder's access at once. A
// retired role stays retired; one is retired only once nobody holds it, waiting or started.
export function roleRule(
  actor: Actor,
  op: "create" | "edit" | "retire",
  role: { endedAt: Date | null; openGrants: number } | null = null,
): { ok: true } | No<"notOwner" | "notOpen" | "inUse"> {
  if (!actor.owner) return { ok: false, error: "notOwner" };
  if (op === "create") return { ok: true };
  if (!role || role.endedAt) return { ok: false, error: "notOpen" };
  if (op === "retire" && role.openGrants > 0) return { ok: false, error: "inUse" };
  return { ok: true };
}

// ---------- Staff onboarding (Galaxy staff plan, PR 8) ----------

// An invite, as far as the rules need it. `userId`: the account that accepted it.
export type Invite = { invitedAt: Date; userId: string | null; acceptedAt: Date | null; signedAt: Date | null; endedAt: Date | null; endReason: "withdrawn" | "declined" | "lapsed" | "deleted" | null };
// Where it stands. Signed is done: its grants say whether they're waiting. Lapsed: unsigned INVITE_DAYS after it went.
export const inviteState = (i: Invite, now: number) =>
  i.endedAt ? i.endReason! : i.signedAt ? "signed" : i.invitedAt.getTime() + INVITE_DAYS * DAY <= now ? "lapsed" : i.acceptedAt ? "accepted" : "invited";
export const inviteOpen = (i: Invite, now: number) => ["invited", "accepted"].includes(inviteState(i, now));

// Inviting: a holder of Staff, never to themselves, the platform owner, an app review account, or someone who already
// has, or waits for, every role it gives. `account`: the account holding the phone or email, if any.
export function inviteRule(
  actor: Actor,
  account: { id: string; owner: boolean; review: boolean; holdsAll: boolean } | null,
): { ok: true } | No<"forbidden" | "self" | "owner" | "reviewAccount" | "hasRoles"> {
  if (!holds(actor, "staff")) return { ok: false, error: "forbidden" };
  if (!account) return { ok: true };
  if (account.id === actor.id) return { ok: false, error: "self" };
  if (account.owner) return { ok: false, error: "owner" };
  if (account.review) return { ok: false, error: "reviewAccount" };
  if (account.holdsAll) return { ok: false, error: "hasRoles" };
  return { ok: true };
}

// `mine`: the account may answer it. Before Accept, its verified phone or email is the one invited; after, it's the
// account that accepted.
// Accepting: once, while it waits for an answer. Anyone else's is the same 404 as one that doesn't exist.
export function acceptInviteRule(i: Invite, mine: boolean, now: number): { ok: true } | No<"notFound" | "lapsed" | "notWaiting"> {
  if (!mine) return { ok: false, error: "notFound" };
  const s = inviteState(i, now);
  return s === "invited" ? { ok: true } : { ok: false, error: s === "lapsed" ? "lapsed" : "notWaiting" };
}

// Declining: the person, until it's signed.
export function declineRule(i: Invite, mine: boolean, now: number): { ok: true } | No<"notFound" | "notOpen"> {
  if (!mine) return { ok: false, error: "notFound" };
  return inviteOpen(i, now) ? { ok: true } : { ok: false, error: "notOpen" };
}

// Withdrawing: any holder of Staff but the person it's for (who declines instead), until it's signed.
export function withdrawRule(actor: Actor, i: Invite, now: number): { ok: true } | No<"forbidden" | "self" | "notOpen"> {
  if (!holds(actor, "staff")) return { ok: false, error: "forbidden" };
  if (i.userId === actor.id) return { ok: false, error: "self" };
  return inviteOpen(i, now) ? { ok: true } : { ok: false, error: "notOpen" };
}

// Suspending or closing an account, or lifting it: Users; never yourself or the platform owner; a staff account
// needs Staff as well.
export function suspendRule(actor: Actor, target: { id: string; owner: boolean; staff: boolean }): { ok: true } | No<"forbidden" | "self" | "owner" | "needsStaff"> {
  if (!holds(actor, "users")) return { ok: false, error: "forbidden" };
  if (target.id === actor.id) return { ok: false, error: "self" };
  if (target.owner) return { ok: false, error: "owner" };
  if (target.staff && !holds(actor, "staff")) return { ok: false, error: "needsStaff" };
  return { ok: true };
}

// A place on a team, as far as the rules need it.
export type Seat = { userId: string | null; addedBy: string; addedAt: Date; acceptedAt: Date | null; startedAt: Date | null; endedAt: Date | null };
export const expired = (s: Seat, now: number) => !s.startedAt && !s.endedAt && s.addedAt.getTime() + INVITE_DAYS * DAY <= now;
export const waiting = (s: Seat, now: number) => !s.startedAt && !s.endedAt && !expired(s, now);

// Accepting: only the person the invite went to, while it waits.
export function acceptRule(s: Seat, mine: boolean, now: number): { ok: true } | No<"notFound" | "notWaiting"> {
  if (!mine) return { ok: false, error: "notFound" }; // never says an invite exists for someone else
  if (!waiting(s, now) || s.acceptedAt) return { ok: false, error: "notWaiting" };
  return { ok: true };
}

// Confirming an Admin: the adder, once they've accepted.
export function confirmSeatRule(actorId: string, actorIsAdmin: boolean, s: Seat, now: number): { ok: true } | No<"forbidden" | "notAccepted" | "lapsed" | "notWaiting"> {
  if (!actorIsAdmin || actorId !== s.addedBy) return { ok: false, error: "forbidden" };
  if (expired(s, now)) return { ok: false, error: "lapsed" };
  if (!waiting(s, now)) return { ok: false, error: "notWaiting" };
  if (!s.acceptedAt) return { ok: false, error: "notAccepted" };
  return { ok: true };
}

// ---------- Event seats (B10): an Event lead or Crew on one event ----------

export type EventRole = "admin" | "lead" | "crew";
const HOUR = 3600 * 1000;
// An event's check-in closes 3 hours after its end (the door, checkin.ts), and every seat on that event ends with it,
// worked out on read: no job ends it. An event with no end yet hasn't a door to close.
export const DOOR_CLOSES_AFTER = 3 * HOUR;
export const doorClosed = (e: { endsAt: Date | null }, now: number) => !!e.endsAt && now > e.endsAt.getTime() + DOOR_CLOSES_AFTER;

// Who someone is on one event, from their started, open seats on its host: an Admin of the host first; then their own
// seat on this event, until its door closes; then Desk (a crew seat with no event), who works every event's door, as
// before event seats. A seat on another event gives nothing here. The seat that answers, or null for nobody.
export function eventSeatOf<S extends { role: string; eventId: string | null }>(seats: S[], event: { id: string; endsAt: Date | null }, now: number): S | null {
  return (
    seats.find((s) => !s.eventId && s.role === "admin") ??
    (doorClosed(event, now) ? undefined : seats.find((s) => s.eventId === event.id)) ??
    seats.find((s) => !s.eventId && s.role === "crew") ??
    null
  );
}

// Who each event route lets in (B11), as access.ts eventAs reads them. An Admin of its host: everything. Its lead: the
// event, its tickets, acts and pictures, its messages, its door, its stats and its statement; never publish, cancel,
// copy, a venue's ask, payouts, the bank or the fee plan. Its Crew, and Desk: the door, and reading its messages.
export const ADMIN_ONLY: readonly EventRole[] = ["admin"];
export const LEAD_TOO: readonly EventRole[] = ["admin", "lead"];
export const CREW_TOO: readonly EventRole[] = ["admin", "lead", "crew"];

// Adding to an event's team: an Admin adds its lead or Crew; its lead adds Crew. Never Crew, nor anyone off it.
export function eventInviteRule(actor: EventRole | null, role: "lead" | "crew"): { ok: true } | No<"forbidden" | "adminOnly"> {
  if (actor === "admin") return { ok: true };
  if (actor === "lead" && role === "crew") return { ok: true };
  return { ok: false, error: actor === "lead" ? "adminOnly" : "forbidden" };
}
// Removing someone from it, or withdrawing their invite, follows the same line: an Admin any seat, the lead Crew's.
export const managesSeat = (actor: EventRole | null, role: string) => actor === "admin" || (actor === "lead" && role === "crew");

// Withdrawing an invite or removing someone: any Admin, never the owner, and never yourself (that's leaving).
export function endSeatRule(actorId: string, actorIsAdmin: boolean, s: Seat & { owner: boolean }, now: number): { ok: true; reason: "withdrawn" | "removed" } | No<"forbidden" | "owner" | "self" | "notOpen"> {
  if (!actorIsAdmin) return { ok: false, error: "forbidden" };
  if (s.endedAt || expired(s, now)) return { ok: false, error: "notOpen" };
  if (s.owner) return { ok: false, error: "owner" };
  if (s.userId === actorId) return { ok: false, error: "self" };
  return { ok: true, reason: s.startedAt ? "removed" : "withdrawn" };
}
