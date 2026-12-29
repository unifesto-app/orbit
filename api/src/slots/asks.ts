import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { type NoticeKind, type VenueAsk, venueUnits } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import type { Notify, Tx } from "../http.ts";
import { events, hosts, stationClaims, stations, teamRoles, venueAsks, venues } from "../db/schema.ts";
import { ownerOnly } from "../hosts/rules.ts";
import { ownerOnlySql } from "../roles/access.ts";
import { claimsFrom, stationRule, toClaim } from "./hold.ts";
import { fits, MIN } from "./rules.ts";

// An event at an Orbit venue (plan NB31, B51): the event host's Admins ask a Venue host to hold the event's hours
// (PUT/DELETE /events/:id/venue-ask, events/routes.ts); the venue's Admins accept or decline (slots/routes.ts). Held, the
// units are blocks on station_claims carrying the ask's id, so players can't book them; ending the ask lifts them.
// Lock order, as every slots write: an ask row (for update) before its stations (for update, in id order).

type Ask = typeof venueAsks.$inferSelect;
type Station = typeof stations.$inferSelect;
const IST = 330 * MIN;
export const LIVE = ["asked", "held"] as const;
// ponytail: a guess, as HOLDS_PER_HOUR. Without it one Admin could fill a venue's inbox with asks. Counted under the
// event's lock only, so asks on two events at once can both slip under it.
export const ASKS_PER_HOUR = 10;

export const askOut = (a: Ask, venueName: string, address: string): VenueAsk => ({
  id: a.id, venueHostId: a.venueHostId, venueName, address, units: a.units, startsAt: a.startsAt.toISOString(), endsAt: a.endsAt.toISOString(), note: a.note,
  status: a.status, askedAt: a.askedAt.toISOString(), answeredAt: a.answeredAt?.toISOString() ?? null,
});

// Newest first; at one instant (a replaced ask and its replacement) the live one first.
const newest = [desc(venueAsks.askedAt), desc(sql`${venueAsks.status} in ('asked', 'held')`)];

// Each event's latest ask, as its host reads it on TeamEvent (null when it never asked), and whether the venue it's bound
// to is archived (ownerOnly), so it can never answer: what venueWaits (events/routes.ts) reads.
export type Asked = { ask: VenueAsk | null; gone: boolean };
export async function asksOf(q: Db | Tx, eventIds: string[]): Promise<Map<string, Asked>> {
  if (!eventIds.length) return new Map();
  const bound = alias(hosts, "bound");
  const rows = await q
    .selectDistinctOn([events.id], { id: events.id, a: venueAsks, name: hosts.name, address: venues.address, status: bound.status, liftTo: bound.liftTo })
    .from(events)
    .leftJoin(venueAsks, eq(venueAsks.eventId, events.id))
    .leftJoin(hosts, eq(hosts.id, venueAsks.venueHostId))
    .leftJoin(venues, eq(venues.hostId, venueAsks.venueHostId))
    .leftJoin(bound, eq(bound.id, events.venueHostId))
    .where(inArray(events.id, eventIds))
    .orderBy(events.id, ...newest);
  return new Map(rows.map((r) => [r.id, { ask: r.a && askOut(r.a, r.name!, r.address!), gone: r.status !== null && ownerOnly({ status: r.status, liftTo: r.liftTo }) }]));
}
export const latestAsk = async (q: Db | Tx, eventId: string): Promise<Asked> => (await asksOf(q, [eventId])).get(eventId) ?? { ask: null, gone: false };

// An event whose hold the venue can't let go: published, by a host that can still cancel it. An archived host can't, so
// its event doesn't keep the venue from closing.
export const keepsHold = and(eq(events.status, "published"), sql`not exists (select 1 from ${hosts} where ${hosts.id} = ${events.hostId} and ${ownerOnlySql})`);

/**
 * The picked units, by station: how many of each, and their names. Null when one isn't on a live station of `list` (the
 * venue's), or is past its station's count.
 */
export function unitsOn(list: Station[], unitIds: readonly string[]) {
  const counts = new Map<Station, number>();
  const units: { id: string; name: string }[] = [];
  for (const id of new Set(unitIds)) {
    const s = list.find((x) => x.id === id.split(":")[0] && !x.archivedAt);
    const u = s && venueUnits(s).find((x) => x.id === id);
    if (!s || !u) return null;
    counts.set(s, (counts.get(s) ?? 0) + 1);
    units.push(u);
  }
  return { counts, units };
}

// What a block takes on a station: the hours widened out to the station's grid, so any slot they touch reads as taken.
export function gridSpan(step: number, start: number, end: number): [number, number] {
  const s = step * MIN;
  return [start - ((start + IST) % s), end + ((s - ((end + IST) % s)) % s)];
}

// The stations without room for their picked count over those hours, as the rules count (a live hold counts). `skip`:
// an ask whose own blocks don't count against it.
export async function fullOf(q: Db | Tx, counts: Map<Station, number>, start: Date, end: Date, now: number, skip?: string) {
  const out: Station[] = [];
  for (const [s, k] of counts) {
    const [a, b] = gridSpan(s.step, start.getTime(), end.getTime());
    const rows = (await claimsFrom(q, s.id, new Date(a), new Date(now))).filter((r) => !skip || r.askId !== skip);
    if (!fits(rows.map(toClaim), stationRule(s), a, b, k, now)) out.push(s);
  }
  return out;
}
// "5-a-side football is taken then." / "Box cricket and Turf are taken then."
export const takenLine = (full: Station[]) => {
  const names = full.map((s) => s.name);
  return `${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are` : `${names[0]} is`} taken then. Pick other hours or fewer.`;
};

// Blocks for a held ask, one per station with its picked count, over the station's grid. The caller holds the stations' locks.
export async function addBlocks(tx: Tx, a: Ask, counts: Map<Station, number>, why: string, by: string, at: Date) {
  for (const [s, k] of counts) {
    const [from, to] = gridSpan(s.step, a.startsAt.getTime(), a.endsAt.getTime());
    await tx.insert(stationClaims).values({
      stationId: s.id, kind: "block", status: "paid", count: k, startsAt: new Date(from), endsAt: new Date(to), reason: why.slice(0, 120), askId: a.id,
      createdBy: by, createdAt: at, updatedAt: at,
    });
  }
}

// A hold's blocks go as a venue's own lifted block does: one not started is removed, one started ends now. Under the
// ask's lock (the caller's), then each station's in id order, and read again under them.
export async function liftBlocks(tx: Tx, askId: string, at: Date) {
  const ids = [...new Set((await tx.select({ s: stationClaims.stationId }).from(stationClaims).where(eq(stationClaims.askId, askId))).map((b) => b.s))];
  if (!ids.length) return;
  await tx.select({ id: stations.id }).from(stations).where(inArray(stations.id, ids)).orderBy(asc(stations.id)).for("update");
  for (const b of await tx.select().from(stationClaims).where(eq(stationClaims.askId, askId))) {
    if (b.status !== "paid" || b.endsAt <= at) continue; // lifted already, or over
    if (b.startsAt >= at) await tx.delete(stationClaims).where(eq(stationClaims.id, b.id));
    else await tx.update(stationClaims).set({ status: "ended", endsAt: at, updatedAt: at }).where(eq(stationClaims.id, b.id));
  }
}

/**
 * Ends the event's live ask: withdrawn by its host, or ended by a change of day, hours or place, or a cancel; a hold's
 * blocks go (liftBlocks). Null with no live ask. The caller holds the event's lock.
 */
export async function endAsk(tx: Tx, eventId: string, status: "withdrawn" | "ended", at: Date): Promise<Ask | null> {
  const [a] = await tx.select().from(venueAsks).where(and(eq(venueAsks.eventId, eventId), inArray(venueAsks.status, LIVE))).for("update");
  if (!a) return null;
  if (a.status === "held") await liftBlocks(tx, a.id, at);
  const [row] = await tx.update(venueAsks).set({ status, updatedAt: at }).where(eq(venueAsks.id, a.id)).returning();
  return row!;
}

// A notice to every started Admin of a host, in the caller's transaction, once per ask.
export async function tellAdmins(tx: Tx, notify: Notify, hostId: string, kind: NoticeKind, data: Record<string, unknown>, key: string) {
  const admins = await tx
    .select({ id: teamRoles.userId })
    .from(teamRoles)
    .where(and(eq(teamRoles.hostId, hostId), eq(teamRoles.role, "admin"), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt), isNotNull(teamRoles.userId)));
  for (const a of admins) await notify({ to: { userId: a.id! }, kind, data, key }, tx);
}
