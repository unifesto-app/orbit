import { and, asc, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono, type Context } from "hono";
import { AskOwner, DecideRequest, type HostOwnership, OfferOwner, type OwnerAskBlock, type OwnerEvidence, type RequestHost, type StaffOwnerRequest, type StaffVerifyRequest } from "@orbit/contract";
import { isReview } from "../auth/review.ts";
import { provedIt } from "../auth/security.ts";
import { isSuspended, type User } from "../auth/sessions.ts";
import type { Store } from "../auth/store.ts";
import type { Db } from "../db/index.ts";
import { auditLog, deliveries, documents, eventRequests, follows, hosts, payoutAccounts, payouts, sessions, signatures, teamRoles, users } from "../db/schema.ts";
import { fail, invalid, isUuid, type Notify, parse, signedIn, taken, type Tx } from "../http.ts";
import { changeable, holdersOf, isOwn, lock, masked, onHost, ownHost, requirePage, type StaffEnv, teamOf, tell, tellQueue } from "../roles/access.ts";

// Changing a host's owner (EVENT27; docs/context/event27-host-owner-plan.md). Two ways, both rows of kind `owner` in
// event_requests: the owner offers the host to another Admin, who accepts within 14 days; or, with the owner gone, an Admin
// asks Orbit for themselves (`why`), the owner and every other Admin can stop it, and staff approve it after 7 days or
// decline it at any time. Nothing lands by itself. The owner is who can't be removed, so everything here is read again
// under its locks.
//
// Locks: the people it names (`lock`, in id order), the host, the request, and only then a seat or a paper. What holds it:
// - Account deletion takes its person, their seats, then perhaps a host, then their requests: whoever a change names is
//   locked first here, and a removal (roles/routes.ts) locks who it removes, so each waits before it holds anything.
// - Bookings and slot holds take their person, then the host shared. Payout asks take the host, then events; nothing here
//   takes an event. Staff Verify takes the host, then its verify ask, which nothing here touches.
// - Asking to delete an account takes its person, then each host with a change of theirs open, in id order (closeLeaving).
// - The host "no key update", not "update": signing a paper holds the paper and then names the host in its audit row (a
//   key share), while a landing holds the host and voids the paper. The bank account comes after the host everywhere.

type Deps = { db: Db; store: Store; notify: Notify; secret: string; now?: () => number };
type Host = typeof hosts.$inferSelect;
type Row = typeof eventRequests.$inferSelect;

const DAY = 24 * 3600 * 1000;
const OFFER_DAYS = 14; // to accept; then it's lapsed
const WAIT_DAYS = 7; // before staff may approve an ask
const LOCK_DAYS = 7; // the bank account, the previous owner's seat and another hand over, after a change
const SEAT_DAYS = 30; // on the team before asking
const COOL_DAYS = 30; // after an ask was stopped or declined
const GONE_DAYS = 30; // how far before an ask HQ sees Admins who went
const ASKS = 3; // a person's, on a host, in 30 days, their own withdrawn ones too
const OFFERS_PER_DAY = 5; // each is an email

const later = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const nothing = (c: Context) => fail(c, 404, "notFound", "There's nothing here.");
const ownerRow = eq(eventRequests.kind, "owner");
const isAsk = isNotNull(eventRequests.why);
// What HQ sees of these: asks, and hand overs once they landed, so Undo reaches both. An offer is its two people's.
export const forStaff = and(ownerRow, or(isAsk, eq(eventRequests.status, "approved")));
const startedAdmin = (hostId: string) => and(eq(teamRoles.hostId, hostId), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt));

const lockHost = async (tx: Tx, id: string) => (await tx.select().from(hosts).where(eq(hosts.id, id)).for("no key update"))[0];
const adminSeat = async (q: Db | Tx, hostId: string, userId: string) => {
  const t = await teamOf(q, hostId, userId);
  return t?.mine.role === "admin" ? t : null;
};
// The host's open change. An offer older than 14 days has lapsed, whatever its row says.
const openOf = async (q: Db | Tx, hostId: string, now: number) =>
  (
    await q
      .select()
      .from(eventRequests)
      .where(and(ownerRow, eq(eventRequests.hostId, hostId), eq(eventRequests.status, "open"), or(isAsk, gt(eventRequests.createdAt, new Date(now - OFFER_DAYS * DAY)))))
  )[0] ?? null;
// The changes of owner that landed on each of these hosts and still stand, oldest first. Undoing one undoes those after it.
const landedOn = async (q: Db | Tx, hostIds: string[]) => {
  if (!hostIds.length) return new Map<string, Row[]>();
  const rows = await q
    .select()
    .from(eventRequests)
    .where(and(ownerRow, inArray(eventRequests.hostId, hostIds), eq(eventRequests.status, "approved"), isNull(eventRequests.undoneAt)))
    .orderBy(asc(eventRequests.decidedAt), asc(eventRequests.createdAt));
  return Map.groupBy(rows, (r) => r.hostId!);
};
// What undoing `r` undoes: it and every change since. None when it hasn't landed or is undone already, when the last of them
// isn't how the owner got the host, or when the host came back to `r`'s owner by itself.
const undoes = (landed: Row[] | undefined, r: Row, ownerId: string) => {
  const i = landed?.findIndex((x) => x.id === r.id) ?? -1;
  return i < 0 || landed!.at(-1)!.toUserId !== ownerId || r.fromUserId === ownerId ? [] : landed!.slice(i);
};
// Everyone these changes name, once each.
const named = (rows: Row[]) => [...new Set(rows.flatMap((r) => [r.fromUserId!, r.toUserId!]))];
// Whether an account can be given a host: not a reviewer's, and here to run it.
const cantOwn = (u: User | undefined, now: number) =>
  !u || u.deletedAt || u.deletionRequestedAt || isSuspended(u, now) ? ("unavailable" as const) : isReview(u) ? ("review" as const) : null;

// ---------- What waits on a change ----------

// While an Admin's ask is open, nobody asks for a payout and none is marked paid (payments/galaxy.ts). An offer holds nothing.
export const ownerAsked = async (q: Db | Tx, hostId: string) =>
  (await q.select({ id: eventRequests.id }).from(eventRequests).where(and(ownerRow, isAsk, eq(eventRequests.hostId, hostId), eq(eventRequests.status, "open")))).length > 0;
const lockedUntil = (h: Host, now: number) => (h.ownerSince && later(h.ownerSince, LOCK_DAYS).getTime() > now ? later(h.ownerSince, LOCK_DAYS) : null);
// Whether the host's last change was staff undoing one: undoing sets both at the same moment.
const undoneLast = async (q: Db | Tx, h: Host) =>
  !!h.ownerSince && (await q.select({ id: eventRequests.id }).from(eventRequests).where(and(ownerRow, eq(eventRequests.hostId, h.id), gte(eventRequests.undoneAt, h.ownerSince))).limit(1)).length > 0;
// Till when this Admin can't add or change the bank account for a change of owner. After an undo the owner can: whoever
// wrongly had the host may have put their own there.
const bankLocked = async (q: Db | Tx, h: Host, userId: string, now: number) => {
  const until = lockedUntil(h, now);
  return until && h.ownerId === userId && (await undoneLast(q, h)) ? null : until;
};
type Held = [409, string, string, { until: string | null }];
/** Why this Admin can't add or change the host's bank account now, as `fail` takes it: an open ask, or 7 days from a change
 * of owner. */
export async function bankHeld(q: Db | Tx, h: Host, userId: string, now: number): Promise<Held | null> {
  if (await ownerAsked(q, h.id)) return [409, "ownerAsked", "An Admin has asked Orbit to be this host's owner. The bank account can't be added or changed until that's settled.", { until: null }];
  const until = await bankLocked(q, h, userId, now);
  if (!until) return null;
  const why = (await undoneLast(q, h)) ? "This host just went back to its owner, so only they can add or change its bank account for 7 days." : "This host's owner just changed, so its bank account can't be added or changed for 7 days.";
  return [409, "ownerChanged", why, { until: until.toISOString() }];
}
/** Why staff can't verify an account the host saved at `saved` now: one put there just before a change may be the thief's. One
 * saved since, by the owner after an undo, can be. Rejecting is never held. */
export async function checkHeld(q: Db | Tx, h: Host, saved: Date, now: number): Promise<Held | null> {
  if (await ownerAsked(q, h.id)) return [409, "ownerAsked", "An Admin has asked Orbit to be this host's owner. Its bank account can't be verified until that's settled.", { until: null }];
  const until = lockedUntil(h, now);
  return until && saved <= h.ownerSince! ? [409, "ownerChanged", "This host's owner just changed, and this account was saved before that. It can't be verified for 7 days after the change.", { until: until.toISOString() }] : null;
}
/** Till when this person can't be removed: 7 days from giving up the host, while whoever got it then still has it. */
export async function seatHeld(q: Db | Tx, h: Host, userId: string, now: number) {
  const r = (await landedOn(q, [h.id])).get(h.id)?.at(-1);
  if (r?.fromUserId !== userId || r.toUserId !== h.ownerId) return null;
  const until = later(r.decidedAt!, LOCK_DAYS);
  return until.getTime() > now ? until : null;
}

// ---------- Closing ----------

// Closed by a person, under the host's lock. `decidedBy` only when that isn't its sender: that's what starts the 30 days.
// Nor when it closed because staff undid a change (`undone`), which was no answer to it: the audit row has who.
async function close(tx: Tx, r: Row, by: string, at: Date, undone = false) {
  const theirs = undone || by === r.userId;
  await tx.update(eventRequests).set({ status: "withdrawn", decidedBy: theirs ? null : by, decidedAt: theirs ? null : at, updatedAt: at }).where(eq(eventRequests.id, r.id));
  await tx.insert(auditLog).values({ actorId: by, action: "hosts.ownerStop", targetUser: r.toUserId, targetHost: r.hostId, data: { requestId: r.id, ask: !!r.why }, at });
  return r;
}
/** Off the team, off its change of owner: the open one they'd get the host by closes with their seat (roles/routes.ts), in
 * the same transaction, under the host's lock. Tell its sender after (tellClosed). */
export async function closeWithSeat(tx: Tx, hostId: string, userId: string, by: string, at: Date) {
  const r = await openOf(tx, hostId, at.getTime());
  return r?.toUserId === userId ? close(tx, r, by, at) : null;
}
/** The owner archiving the host closes whatever is open on it, in the same transaction, under its lock (hosts/routes.ts). */
export async function closeArchived(tx: Tx, hostId: string, by: string, at: Date) {
  const r = await openOf(tx, hostId, at.getTime());
  return r && close(tx, r, by, at);
}
/** Whoever asks to delete their account gives up what they'd sent or been offered (auth/deletion.ts): them, then each host in
 * id order, then its change, read again. Tell each one's sender after. */
export async function closeLeaving(tx: Tx, userId: string, at: Date) {
  await lock(tx, [userId]);
  const theirs = or(eq(eventRequests.userId, userId), eq(eventRequests.toUserId, userId));
  const on = await tx.select({ hostId: eventRequests.hostId }).from(eventRequests).where(and(ownerRow, eq(eventRequests.status, "open"), theirs)).orderBy(asc(eventRequests.hostId));
  const shut: Row[] = [];
  for (const { hostId } of on) {
    await lockHost(tx, hostId!);
    const r = await openOf(tx, hostId!, at.getTime());
    if (r && (r.userId === userId || r.toUserId === userId)) shut.push(await close(tx, r, userId, at));
  }
  return shut;
}
/** Whoever sent it hears it was closed, unless they closed it. `how`: stopped by a person, declined by Orbit (`reason`), or
 * closed with the host archived or a change undone. */
export async function tellClosed(db: Db, notify: Notify, r: Row, by: string, at: Date, how: "stopped" | "declined" | "archived" | "undone" = "stopped", reason: string | null = null) {
  if (by === r.userId) return;
  const [h] = await db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, r.hostId!));
  const [to] = await db.select({ name: users.name }).from(users).where(eq(users.id, r.toUserId!));
  const data = { hostId: r.hostId, hostName: h!.name, name: to!.name, ask: !!r.why, how, reason, until: r.why && how !== "undone" ? later(at, COOL_DAYS).toISOString() : null };
  await tell(notify, [r.userId], "hostOwnerClosed", data, `owner:${r.id}`);
}

// ---------- Landing ----------

// The host is `to`'s now. Both are locked, then the host. The old owner keeps their Admin seat; the tick, the fee plan, the
// bank account, payouts and every other ask are the host's, and stay. Orbit's host agreement is signed by the owner, so a
// copy still waiting on the old one is voided (as POST /galaxy/signatures/:id/void); a signed one is a legal record.
// `undone`: every request an undo undid.
async function land(tx: Tx, r: Row, x: { from: string; to: string; how: "handover" | "orbit" | "undo"; by: string; reason: string | null; at: Date; undone?: string[]; recheck?: boolean }) {
  const { at, by, reason } = x;
  await tx.update(hosts).set({ ownerId: x.to, ownerSince: at, updatedAt: at }).where(eq(hosts.id, r.hostId!));
  const voided = await tx
    .update(signatures)
    .set({ voidedAt: at, voidedBy: by })
    .where(and(eq(signatures.hostId, r.hostId!), eq(signatures.userId, x.from), isNull(signatures.signedAt), isNull(signatures.voidedAt)))
    .returning({ id: signatures.id, documentId: signatures.documentId });
  for (const s of voided) {
    const [d] = await tx.select({ slug: documents.slug, version: documents.version }).from(documents).where(eq(documents.id, s.documentId));
    await tx.insert(auditLog).values({ actorId: by, action: "signatures.void", targetUser: x.from, targetHost: r.hostId, reason: "The host's owner changed", data: { id: s.id, ...d! }, at });
  }
  await tx.insert(auditLog).values({ actorId: by, action: "hosts.owner", targetUser: x.to, targetHost: r.hostId, reason, data: { from: x.from, to: x.to, how: x.how, requestId: r.id, ...(x.undone && { undone: x.undone }), ...(x.recheck && { bankRecheck: true }) }, at });
}

// The old owner, the new one and every other Admin. `reason`: why staff undid it, for the two it's about.
async function tellChanged(db: Db, notify: Notify, r: Row, from: string, to: string, how: "handover" | "orbit" | "undo", at: Date, reason: string | null = null) {
  const [h] = await db.select({ name: hosts.name }).from(hosts).where(eq(hosts.id, r.hostId!));
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, to));
  const admins = await db.select({ id: teamRoles.userId }).from(teamRoles).where(startedAdmin(r.hostId!));
  for (const id of new Set([from, to, ...admins.map((a) => a.id!)])) {
    const you = id === to ? "new" : id === from ? "old" : "admin";
    await tell(notify, [id], "ownerChange", { hostId: r.hostId, hostName: h!.name, name: u!.name, you, how, until: later(at, LOCK_DAYS).toISOString(), reason: you === "admin" ? null : reason }, `owner:${r.id}:${how}`);
  }
}

// ---------- GET /hosts/:id's `ownership` ----------

// Why this Admin can't ask Orbit for the host now, and from when they can. The same answer the ask itself gives.
async function askBlock(q: Db | Tx, h: Host, u: User, since: Date, now: number): Promise<{ block: OwnerAskBlock; from: Date | null } | null> {
  const no = (block: OwnerAskBlock, from: Date | null = null) => ({ block, from });
  if (!changeable(h)) return no("closed");
  const [owner] = await q.select({ review: users.review }).from(users).where(eq(users.id, h.ownerId));
  if (isReview(u) || isReview(owner!)) return no("review");
  if (u.deletionRequestedAt) return no("leaving");
  if (await openOf(q, h.id, now)) return no("open");
  if (later(since, SEAT_DAYS).getTime() > now) return no("tooNew", later(since, SEAT_DAYS));
  const mine = await q
    .select()
    .from(eventRequests)
    .where(and(ownerRow, isAsk, eq(eventRequests.hostId, h.id), eq(eventRequests.userId, u.id)))
    .orderBy(desc(eventRequests.createdAt));
  const stopped = mine.flatMap((r) => (r.status === "declined" || (r.status === "withdrawn" && r.decidedBy) ? [r.decidedAt!.getTime()] : []));
  const cool = stopped.length ? later(new Date(Math.max(...stopped)), COOL_DAYS) : null;
  if (cool && cool.getTime() > now) return no("cooldown", cool);
  const third = mine[ASKS - 1]; // newest first, so it's the first of the last three to drop out
  return third && later(third.createdAt, COOL_DAYS).getTime() > now ? no("tooMany", later(third.createdAt, COOL_DAYS)) : null;
}

/** Where a change of owner stands, for one of the host's Admins (`since`: when their seat started). */
export async function ownershipOf(q: Db | Tx, h: Host, u: User, since: Date, now: number): Promise<HostOwnership> {
  const owner = h.ownerId === u.id;
  const open = await openOf(q, h.id, now);
  const r = open && (open.why || open.userId === u.id || open.toUserId === u.id) ? open : null;
  const people = r ? await q.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [r.fromUserId!, r.toUserId!])) : [];
  const person = (id: string | null) => people.find((p) => p.id === id) ?? null;
  const block = owner ? null : await askBlock(q, h, u, since, now);
  const team = owner && changeable(h) && !isReview(u) ? await q.select({ u: users }).from(teamRoles).innerJoin(users, eq(users.id, teamRoles.userId)).where(startedAdmin(h.id)).orderBy(users.name, users.id) : [];
  return {
    state: !r ? "none" : r.why ? "asked" : "offered",
    from: person(r?.fromUserId ?? null), to: person(r?.toUserId ?? null), why: r?.why ?? null, at: iso(r?.createdAt),
    until: r && !r.why ? later(r.createdAt, OFFER_DAYS).toISOString() : null,
    decideFrom: r?.why ? later(r.createdAt, WAIT_DAYS).toISOString() : null,
    mine: r?.userId === u.id, forMe: !!r && !r.why && r.toUserId === u.id, canStop: !!r?.why && r.userId !== u.id,
    canAsk: !owner && !block, askBlock: block?.block ?? null, askFrom: iso(block?.from),
    admins: team.filter((x) => x.u.id !== u.id && !cantOwn(x.u, now)).map((x) => ({ id: x.u.id, name: x.u.name })),
    lockedUntil: iso(await bankLocked(q, h, u.id, now)), handOverFrom: owner ? iso(lockedUntil(h, now)) : null,
  };
}

// ---------- HQ ----------

export const senderOf = (u: User) => {
  const m = masked(u);
  return { id: m.id, name: m.name, phone: m.phone, email: m.email };
};
// A host as HQ's requests show it, as it is now.
export const hostForStaff = (h: Host, followers: number): StaffVerifyRequest["host"] => ({
  id: h.id, slug: h.slug, name: h.name, kind: h.kind as RequestHost["kind"], city: h.city, about: h.about, logo: h.logo, website: h.website,
  status: h.status, visibility: h.visibility, verified: !!h.verifiedAt, followers,
});

export const followersOf = (q: Db | Tx, hostId: string) => q.$count(follows, eq(follows.hostId, hostId));

const evidenceOf = async (q: Db | Tx, r: Row, from: User, now: number): Promise<Omit<OwnerEvidence, "ownerSince">> => {
  const [host, to] = [r.hostId!, r.toUserId!];
  const [used] = await q.select({ at: sessions.lastActiveAt }).from(sessions).where(eq(sessions.userId, from.id)).orderBy(desc(sessions.lastActiveAt)).limit(1);
  // Its key as the notifier writes it: the kind, the person, tellAsked's own.
  const told = r.why ? await q.select({ channel: deliveries.channel, status: deliveries.status }).from(deliveries).where(eq(deliveries.dedupeKey, `hostOwnerAsked:${from.id}:owner:${r.id}`)) : [];
  const [seat] = await q
    .select({ since: teamRoles.startedAt, id: users.id, name: users.name })
    .from(teamRoles)
    .innerJoin(users, eq(users.id, teamRoles.addedBy))
    .where(and(eq(teamRoles.hostId, host), eq(teamRoles.userId, to), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt)))
    .orderBy(desc(teamRoles.startedAt))
    .limit(1);
  const [bank] = await q.select({ at: payoutAccounts.updatedAt }).from(payoutAccounts).where(eq(payoutAccounts.hostId, host));
  const [asked] = await q.select({ count: count(), amountPaise: sql<number>`coalesce(sum(${payouts.amountPaise}), 0)`.mapWith(Number) }).from(payouts).where(and(eq(payouts.hostId, host), eq(payouts.status, "requested")));
  const admins = await q.select({ id: users.id, name: users.name }).from(teamRoles).innerJoin(users, eq(users.id, teamRoles.userId)).where(startedAdmin(host)).orderBy(users.name, users.id);
  const by = alias(users, "by");
  const gone = await q
    .select({ id: users.id, name: users.name, at: teamRoles.endedAt, byId: by.id, byName: by.name })
    .from(teamRoles)
    .innerJoin(users, eq(users.id, teamRoles.userId))
    .leftJoin(by, eq(by.id, teamRoles.endedBy))
    .where(and(eq(teamRoles.hostId, host), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), gte(teamRoles.endedAt, later(r.createdAt, -GONE_DAYS))))
    .orderBy(desc(teamRoles.endedAt));
  const [earlier] = await q.select({ n: count() }).from(eventRequests).where(and(ownerRow, isAsk, eq(eventRequests.hostId, host), ne(eventRequests.id, r.id), lt(eventRequests.createdAt, r.createdAt)));
  return {
    ownerLastActiveAt: iso(used?.at), ownerSuspended: isSuspended(from, now), ownerTold: told.flatMap((d) => (d.channel === "inbox" ? [] : [{ channel: d.channel, status: d.status }])),
    adminSince: iso(seat?.since), addedBy: seat ? { id: seat.id, name: seat.name } : null, bankChangedAt: iso(bank?.at), payouts: asked!,
    otherAdmins: admins.filter((a) => a.id !== to && a.id !== from.id),
    adminsGone: gone.map((g) => ({ id: g.id, name: g.name, at: g.at!.toISOString(), by: g.byId && g.byId !== g.id ? { id: g.byId, name: g.byName } : null })), earlierAsks: earlier!.n,
  };
};

/** Owner rows as HQ reads them, in order; `full`: with what Orbit holds for deciding one, which a list leaves out. */
export async function ownersForStaff(q: Db | Tx, rows: { r: Row; h: Host | null; followers: number }[], now: number, full = false): Promise<StaffOwnerRequest[]> {
  if (!rows.length) return [];
  const ids = [...new Set(rows.flatMap(({ r, h }) => [r.userId, r.toUserId!, r.fromUserId!, h!.ownerId]))];
  const people = new Map((await q.select().from(users).where(inArray(users.id, ids))).map((u) => [u.id, u]));
  const landed = await landedOn(q, [...new Set(rows.map(({ r }) => r.hostId!))]);
  const out: StaffOwnerRequest[] = [];
  for (const { r, h, followers } of rows) {
    const [from, owner] = [people.get(r.fromUserId!)!, people.get(h!.ownerId)!];
    const back = undoes(landed.get(h!.id), r, h!.ownerId);
    out.push({
      id: r.id, kind: "owner", status: r.status as StaffOwnerRequest["status"], note: r.note, why: r.why, askedName: r.host.name, host: hostForStaff(h!, followers),
      user: senderOf(people.get(r.userId)!), to: senderOf(people.get(r.toUserId!)!), from: senderOf(from), owner: senderOf(owner),
      decideFrom: r.why ? later(r.createdAt, WAIT_DAYS).toISOString() : null,
      undoesLater: back.length > 1, canUndo: back.length > 0 && !cantOwn(from, now),
      createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(), decidedAt: iso(r.decidedAt), decidedBy: r.decidedBy, undoneAt: iso(r.undoneAt),
      ...(full ? { evidence: { ...(await evidenceOf(q, r, from, now)), ownerSince: h!.ownerId === from.id ? iso(h!.ownerSince ?? h!.createdAt) : null } } : {}),
    });
  }
  return out;
}

/** Staff who can't answer these, all one host's: whoever would get the host or had it, their other accounts included (isOwn),
 * and anyone on the host (onHost). The platform owner passes both, but still never gives themselves a host (approve and undo, below). */
export const involved = async (q: Db | Tx, u: User, rows: Row[], now: number) => {
  for (const id of named(rows)) if (await isOwn(q, u, id)) return "self" as const;
  return (await onHost(q, rows[0]!.hostId!, u, now)) ? ("ownHost" as const) : null;
};
/** Every change answering `r` is about: those an undo of it undoes, or itself. For `involved`. */
export const answeredWith = async (q: Db | Tx, r: Row, h: Host) => {
  const back = undoes((await landedOn(q, [h.id])).get(h.id), r, h.ownerId);
  return back.length ? back : [r];
};
export const ownRequest = (c: Context) => fail(c, 403, "self", "Staff never answer a request about themselves. Ask another staff member with this access.");

export function ownerRoutes({ db, store, notify, secret, now = Date.now }: Deps) {
  const app = new Hono<StaffEnv>();
  const auth = signedIn(db, secret, now);
  const at = () => new Date(now());
  // A code on this device in the last 10 minutes, and no hold on it: what a thief with a phone in hand hasn't got. Asked for
  // to take the host, never to stop it.
  const proved = (c: Context<StaffEnv>) =>
    provedIt({ db, store, notify, now }, c, c.var.user, c.var.sid, { method: "host", change: "change the owner of", to: "change a host's owner this week", always: true });
  const answer = async (c: Context<StaffEnv>, hostId: string, status: 200 | 201 = 200) => {
    const t = await adminSeat(db, hostId, c.var.user.id);
    return t ? c.json(await ownershipOf(db, t.host, c.var.user, t.mine.startedAt!, now()), status) : nothing(c);
  };

  const closed = (c: Context) => fail(c, 409, "hostClosed", "This host's owner can't be changed right now.");
  const demo = (c: Context) => fail(c, 409, "reviewAccount", "A demo host or account can't change owner.");
  const open = (c: Context) => fail(c, 409, "ownerOpen", "A change of this host's owner is already open.");
  const unavailable = (c: Context) => fail(c, 409, "unavailable", "Their account can't own a host right now.");
  const notAdmin = (c: Context) => fail(c, 409, "notAdmin", "They need to be an Admin of this host first.");
  const refused = { closed, review: demo, open, unavailable, notAdmin };

  // A new row, under the host's lock. A lapsed offer still holds the host's one open row, so it's put away first.
  const send = async (tx: Tx, h: Host, r: { userId: string; toUserId: string; why?: Row["why"] }) => {
    await tx.update(eventRequests).set({ status: "withdrawn", updatedAt: at() }).where(and(ownerRow, eq(eventRequests.hostId, h.id), eq(eventRequests.status, "open"), isNull(eventRequests.why), sql`${eventRequests.createdAt} <= ${new Date(now() - OFFER_DAYS * DAY).toISOString()}::timestamptz`));
    const was = { name: h.name, kind: h.kind, city: h.city, about: h.about } as RequestHost;
    const [made] = await tx.insert(eventRequests).values({ ...r, kind: "owner", host: was, hostId: h.id, fromUserId: h.ownerId, createdAt: at(), updatedAt: at() }).returning();
    await tx.insert(auditLog).values({ actorId: r.userId, action: r.why ? "hosts.ownerAsk" : "hosts.ownerOffer", targetUser: r.toUserId, targetHost: h.id, data: { requestId: made!.id, ...(r.why && { why: r.why }) }, at: at() });
    return made!;
  };

  // POST /hosts/:id/owner {to}: the owner offers the host to another of its Admins.
  app.post("/hosts/:id/owner", auth, async (c) => {
    const b = await parse(c, OfferOwner);
    if (!b) return invalid(c);
    const u = c.var.user;
    const id = c.req.param("id");
    if ((await adminSeat(db, id, u.id))?.host.ownerId !== u.id) return nothing(c);
    const no = await proved(c);
    if (no) return no;
    try {
      const done = await db.transaction(async (tx) => {
        const to = (await lock(tx, [u.id, b.to])).find((p) => p.id !== u.id);
        const h = await lockHost(tx, id);
        if (h?.ownerId !== u.id) return "gone" as const;
        if (!changeable(h)) return "closed" as const;
        if (isReview(u)) return "review" as const;
        if (!to || !(await adminSeat(tx, h.id, to.id))) return "notAdmin" as const;
        const cant = cantOwn(to, now());
        if (cant) return cant;
        if (await openOf(tx, h.id, now())) return "open" as const;
        // Not in the 7 days after a change: handed on again, whoever gave it up first would lose their seat's hold
        // (seatHeld).
        const until = lockedUntil(h, now());
        if (until) return { until };
        // The person's, on any host, counted under their lock.
        const [sent] = await tx.select({ n: count() }).from(eventRequests).where(and(ownerRow, isNull(eventRequests.why), eq(eventRequests.userId, u.id), gt(eventRequests.createdAt, new Date(now() - DAY))));
        if (sent!.n >= OFFERS_PER_DAY) return "tooMany" as const;
        return { h, r: await send(tx, h, { userId: u.id, toUserId: to.id }) };
      });
      if (done === "gone") return nothing(c);
      if (done === "tooMany") return fail(c, 429, "tooMany", `You can offer a host ${OFFERS_PER_DAY} times a day. Try again tomorrow.`);
      if (typeof done === "string") return refused[done](c);
      if (done.until) return fail(c, 409, "ownerChanged", `This host's owner just changed. It can be handed over again ${LOCK_DAYS} days after that.`, { until: done.until.toISOString() });
      const data = { hostId: id, hostName: done.h.name, name: u.name, until: later(done.r.createdAt, OFFER_DAYS).toISOString() };
      await tell(notify, [done.r.toUserId!], "hostOwnerOffered", data, `owner:${done.r.id}`);
      return answer(c, id, 201);
    } catch (e) {
      if (taken(e)) return open(c);
      throw e;
    }
  });

  // POST /hosts/:id/owner/ask {why}: another Admin asks Orbit for the host, for themselves. The owner and every other Admin
  // hear at once, and can stop it; until it's settled the money waits (ownerAsked).
  const cantAsk = (c: Context, x: { block: OwnerAskBlock; from: Date | null }) => {
    const until = { until: iso(x.from) };
    if (x.block === "leaving") return fail(c, 409, "leaving", "Your account is set to be deleted. Keep it in the Orbit app, then ask.");
    if (x.block === "tooNew") return fail(c, 409, "tooNew", `You can ask once you've been an Admin here for ${SEAT_DAYS} days.`, until);
    if (x.block === "cooldown") return fail(c, 409, "cooldown", `Your last ask was stopped or declined. You can ask again ${COOL_DAYS} days after that.`, until);
    if (x.block === "tooMany") return fail(c, 429, "tooMany", `You can ask ${ASKS} times in ${COOL_DAYS} days. Try again later.`, until);
    return refused[x.block](c);
  };
  app.post("/hosts/:id/owner/ask", auth, async (c) => {
    const b = await parse(c, AskOwner);
    if (!b) return invalid(c);
    const u = c.var.user;
    const id = c.req.param("id");
    const t = await adminSeat(db, id, u.id);
    if (!t || t.host.ownerId === u.id) return nothing(c);
    const no = await proved(c);
    if (no) return no;
    try {
      const done = await db.transaction(async (tx) => {
        const [me] = await lock(tx, [u.id]);
        const h = await lockHost(tx, id);
        const seat = await adminSeat(tx, id, u.id);
        if (!h || !seat || h.ownerId === u.id) return null;
        const block = await askBlock(tx, h, me!, seat.mine.startedAt!, now());
        return block ?? { h, r: await send(tx, h, { userId: u.id, toUserId: u.id, why: b.why }) };
      });
      if (!done) return nothing(c);
      if ("block" in done) return cantAsk(c, done);
      const { h, r } = done;
      const admins = await db.select({ id: teamRoles.userId }).from(teamRoles).where(startedAdmin(id));
      const data = { hostId: id, hostName: h.name, name: u.name, why: b.why, from: later(r.createdAt, WAIT_DAYS).toISOString() };
      await tell(notify, [...new Set([h.ownerId, ...admins.map((a) => a.id!)])].filter((x) => x !== u.id), "hostOwnerAsked", data, `owner:${r.id}`);
      const skip = async (uid: string) => {
        if (uid === u.id) return true;
        const [s] = await db.select().from(users).where(eq(users.id, uid));
        return !s || (await onHost(db, id, s, now()));
      };
      await tellQueue(db, notify, ["requests"], "staffOwnerAsked", {}, `owner:${r.id}`, at(), skip);
      return answer(c, id, 201);
    } catch (e) {
      if (taken(e)) return open(c);
      throw e;
    }
  });

  // POST /hosts/:id/owner/accept: whoever it's offered to takes it, now.
  app.post("/hosts/:id/owner/accept", auth, async (c) => {
    const u = c.var.user;
    const id = c.req.param("id");
    const seen = (await adminSeat(db, id, u.id)) && (await openOf(db, id, now()));
    if (!seen || seen.why || seen.toUserId !== u.id) return nothing(c);
    const no = await proved(c);
    if (no) return no;
    const done = await db.transaction(async (tx) => {
      const people = await lock(tx, [u.id, seen.userId]);
      const h = await lockHost(tx, id);
      const [r] = await tx.select().from(eventRequests).where(eq(eventRequests.id, seen.id)).for("update");
      if (r?.status !== "open" || later(r.createdAt, OFFER_DAYS).getTime() <= now() || h?.ownerId !== r.fromUserId || !(await adminSeat(tx, id, u.id))) return "gone" as const;
      if (!changeable(h)) return "closed" as const;
      // Its sender too: an owner Orbit suspended since hands nothing on. An Admin asks Orbit instead, and staff see why.
      const owner = people.find((p) => p.id === r.fromUserId)!;
      if (isSuspended(owner, now())) return "unavailable" as const;
      const cant = isReview(owner) ? "review" : cantOwn(people.find((p) => p.id === u.id), now());
      if (cant) return cant;
      await tx.update(eventRequests).set({ status: "approved", decidedBy: u.id, decidedAt: at(), updatedAt: at() }).where(eq(eventRequests.id, r.id));
      await land(tx, r, { from: r.fromUserId!, to: u.id, how: "handover", by: u.id, reason: null, at: at() });
      return r;
    });
    if (done === "gone") return nothing(c);
    if (typeof done === "string") return refused[done](c);
    await tellChanged(db, notify, done, done.fromUserId!, u.id, "handover", at());
    return answer(c, id);
  });

  // DELETE /hosts/:id/owner: an offer, by either of its people; an ask, by any of the host's Admins. No code: stopping one
  // is easier than taking the host.
  app.delete("/hosts/:id/owner", auth, async (c) => {
    const u = c.var.user;
    const id = c.req.param("id");
    if (!(await adminSeat(db, id, u.id))) return nothing(c);
    const r = await db.transaction(async (tx) => {
      await lock(tx, [u.id]);
      await lockHost(tx, id);
      const r = (await adminSeat(tx, id, u.id)) && (await openOf(tx, id, now()));
      return r && (r.why || r.userId === u.id || r.toUserId === u.id) ? close(tx, r, u.id, at()) : null;
    });
    if (!r) return nothing(c);
    await tellClosed(db, notify, r, u.id, at());
    return answer(c, id);
  });

  // ---------- HQ: approve an ask, undo a change ----------

  // The previous owner's Admin seat again, if they'd left it: any other open seat or invite of theirs on the host ends first
  // (one open place per person and per contact). Keyed by the account, as a given-up number is (auth/security.ts), so it
  // never meets an invite someone else has.
  const seatAgain = async (tx: Tx, hostId: string, u: User, by: string) => {
    const contacts = [u.phoneVerifiedAt && u.phone, u.emailVerifiedAt && u.email].filter((x): x is string => !!x);
    const mine = or(eq(teamRoles.userId, u.id), contacts.length ? and(isNull(teamRoles.userId), inArray(teamRoles.contact, contacts)) : undefined);
    const open = await tx.select().from(teamRoles).where(and(eq(teamRoles.hostId, hostId), isNull(teamRoles.eventId), isNull(teamRoles.endedAt), mine)).for("update");
    if (open.some((s) => s.role === "admin" && s.startedAt)) return;
    for (const s of open) await tx.update(teamRoles).set({ endedAt: at(), endedBy: by, endReason: s.startedAt ? "removed" : "withdrawn" }).where(eq(teamRoles.id, s.id));
    await tx.insert(teamRoles).values({ hostId, role: "admin", contact: `user:${u.id}`, userId: u.id, addedBy: by, addedAt: at(), acceptedAt: at(), startedAt: at() });
    // Held for want of an Admin (holdIfUnanswered): there's one again.
    await tx.update(hosts).set({ status: "live", suspendedWith: null, updatedAt: at() }).where(and(eq(hosts.id, hostId), eq(hosts.status, "suspended"), isNotNull(hosts.suspendedWith)));
  };

  // POST /galaxy/event-requests/:id/owner {reason}: approve an ask, from 7 days after it was sent. POST …/undo {reason}: the
  // host goes back to whoever had it before that change, which is undone with every one since, whatever became of the people in
  // between and whatever the host's status. Both need Requests and Hosts. The platform owner answers any but one that would
  // give them the host.
  for (const how of ["orbit", "undo"] as const)
    app.post(`/galaxy/event-requests/:id/${how === "orbit" ? "owner" : "undo"}`, auth, requirePage(db, now, "requests"), requirePage(db, now, "hosts"), async (c) => {
      const b = await parse(c, DecideRequest);
      if (!b) return invalid(c);
      const id = c.req.param("id");
      const actor = c.var.actor.id;
      const done = await db.transaction(async (tx) => {
        const mine = and(eq(eventRequests.id, id), how === "orbit" ? and(ownerRow, isAsk) : forStaff);
        // Its people and host never change once sent.
        const [sent] = isUuid(id) ? await tx.select().from(eventRequests).where(mine) : [];
        if (!sent) return "missing" as const;
        // An undo: every change it undoes, read before the locks to know whom to lock, and again under them.
        const chain = async (ownerId: string) => (how === "orbit" ? [] : undoes((await landedOn(tx, [sent.hostId!])).get(sent.hostId!), sent, ownerId));
        const [seen] = await tx.select({ ownerId: hosts.ownerId }).from(hosts).where(eq(hosts.id, sent.hostId!));
        const back = await chain(seen!.ownerId);
        const about = back.length ? back : [sent];
        const people = await lock(tx, [actor, ...named(about)]);
        const h = (await lockHost(tx, sent.hostId!))!;
        const rows = await tx.select().from(eventRequests).where(inArray(eventRequests.id, about.map((x) => x.id))).orderBy(eventRequests.id).for("update");
        const r = rows.find((x) => x.id === id);
        if (!r) return "missing" as const; // its sender's account was deleted meanwhile
        const [to, from] = [people.find((p) => p.id === r.toUserId)!, people.find((p) => p.id === r.fromUserId)!];
        if ((how === "orbit" ? to : from).id === actor) return "self" as const;
        const theirs = await involved(tx, c.var.user, rows, now());
        if (theirs) return theirs;
        if (how === "orbit") {
          if (r.status !== "open" || h.ownerId !== from.id) return "notOpen" as const;
          const opens = later(r.createdAt, WAIT_DAYS);
          if (opens.getTime() > now()) return { r: null, opens };
          if (!changeable(h)) return "closed" as const;
          if (isReview(from)) return "review" as const;
          const cant = cantOwn(to, now());
          if (cant) return cant;
          if (!(await adminSeat(tx, h.id, to.id))) return "notAdmin" as const;
          const [out] = await tx.update(eventRequests).set({ status: "approved", note: null, decidedBy: actor, decidedAt: at(), updatedAt: at() }).where(eq(eventRequests.id, r.id)).returning();
          await land(tx, r, { from: from.id, to: to.id, how, by: actor, reason: b.reason, at: at() });
          return { r: out!, shut: null, from: from.id, to: to.id };
        }
        const still = await chain(h.ownerId);
        if (!still.length || still.map((x) => x.id).join() !== back.map((x) => x.id).join()) return "moved" as const;
        const loser = h.ownerId;
        const cant = cantOwn(from, now());
        if (cant) return cant;
        // Whatever is open was about the owner it's taken from: their offer to someone else, or an ask against them.
        const other = await openOf(tx, h.id, now());
        const shut = other && (await close(tx, other, actor, at(), true));
        const when = at(); // one moment for both rows: undoneLast compares them
        const undone = still.map((x) => x.id);
        await tx.update(eventRequests).set({ undoneAt: when, updatedAt: when }).where(inArray(eventRequests.id, undone));
        // An account saved, or verified, while the host was wrongly theirs may be theirs: one saved just before the change too,
        // as staff could verify it once the 7 days were up. It's checked again before Orbit pays to it, and not till the owner saves one or the lock ends (checkHeld).
        const since = new Date(Math.min(...still.map((x) => x.decidedAt!.getTime())));
        const [recheck] = await tx
          .update(payoutAccounts)
          .set({ state: "checking", reason: null, checkedBy: null, checkedAt: null })
          .where(and(eq(payoutAccounts.hostId, h.id), eq(payoutAccounts.state, "verified"), or(gte(payoutAccounts.updatedAt, since), gte(payoutAccounts.checkedAt, since))))
          .returning({ id: payoutAccounts.hostId });
        await seatAgain(tx, h.id, from, actor);
        await land(tx, r, { from: loser, to: from.id, how, by: actor, reason: b.reason, at: when, undone, recheck: !!recheck });
        return { r: { ...r, undoneAt: when, updatedAt: when }, shut, from: loser, to: from.id };
      });
      if (done === "missing") return nothing(c);
      if (done === "self") return ownRequest(c);
      if (done === "ownHost") return ownHost(c);
      if (done === "notOpen") return fail(c, 409, "notOpen", "That request isn't waiting for this answer any more.");
      if (done === "moved") return fail(c, 409, "ownerMoved", "This can't be undone: it never went through, it's undone already, or the host's owner just changed. Open it again and check.");
      if (typeof done === "string") return refused[done](c);
      if (!done.r) return fail(c, 409, "tooSoon", `The owner has ${WAIT_DAYS} days to answer first.`, { until: done.opens.toISOString() });
      const { r, shut, from, to } = done;
      await tellChanged(db, notify, r, from, to, how, at(), how === "undo" ? b.reason : null);
      if (shut && shut.userId !== to) await tellClosed(db, notify, shut, actor, at(), "undone");
      await tell(notify, await holdersOf(db, ["requests", "hosts"], at()), "staffRiskyAction", { action: "hosts.owner", how, hostId: r.hostId, requestId: r.id, reason: b.reason, by: actor });
      const [h] = await db.select().from(hosts).where(eq(hosts.id, r.hostId!));
      return c.json((await ownersForStaff(db, [{ r, h: h!, followers: await followersOf(db, h!.id) }], now(), true))[0]!);
    });

  return app;
}
