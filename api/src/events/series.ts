import { and, asc, eq, gt, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { datesOf, SERIES_AHEAD, type Series } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { coupons, eventActLeaves, eventActs, events, eventSeries, eventSlugs, hosts, teamRoles, ticketTypes } from "../db/schema.ts";
import type { Tx } from "../http.ts";
import { onTickets } from "../questions.ts";
import { copyFile, drop, type Media } from "../media.ts";
import { slugFor } from "../slugs.ts";

// EVENT16: a series' dates, each its own event (Hosts flow): what publish, "Add dates" and the copy route share, and
// "the rest" of a series that edit and cancel take.

type Event = typeof events.$inferSelect;
type SeriesRow = typeof eventSeries.$inferSelect;

export const toSeries = (s: SeriesRow, index: number): Series => ({ id: s.id, every: s.every, until: s.until?.toISOString() ?? null, count: s.count, index });

// The series of each event that has one, by event id.
export async function seriesOf(q: Db | Tx, es: Pick<Event, "id" | "seriesId" | "seriesIndex">[]) {
  const ids = [...new Set(es.flatMap((e) => (e.seriesId ? [e.seriesId] : [])))];
  const rows = ids.length ? await q.select().from(eventSeries).where(inArray(eventSeries.id, ids)) : [];
  const by = new Map(rows.map((s) => [s.id, s]));
  return new Map(es.flatMap((e) => (e.seriesId && by.has(e.seriesId) ? [[e.id, toSeries(by.get(e.seriesId)!, e.seriesIndex!)] as const] : [])));
}
// What "Add dates" counts from (eventSeries.anchor): date 0's start and length, set at PUT and again at publish.
export const anchorOf = (e: Pick<Event, "startsAt" | "endsAt">) => ({ anchor: e.startsAt!, lengthMs: e.endsAt!.getTime() - e.startsAt!.getTime() });
export const seriesOne = async (q: Db | Tx, e: Pick<Event, "id" | "seriesId" | "seriesIndex">) => (await seriesOf(q, [e])).get(e.id) ?? null;

// What anything that takes several dates of a series holds first, in this order: the host's shared lock (a no-op when the
// caller holds it), the series' row (no key update: "Add dates" takes it too, so the two queue there, and a new date's key
// share isn't blocked), then e itself for update, read again. The other dates come after, by (startsAt, id).
export async function holdDate(tx: Tx, e: Pick<Event, "id" | "hostId">): Promise<Event | undefined> {
  await tx.select({ id: hosts.id }).from(hosts).where(eq(hosts.id, e.hostId)).for("share");
  const [peek] = await tx.select({ seriesId: events.seriesId }).from(events).where(eq(events.id, e.id));
  if (peek?.seriesId) await tx.select({ id: eventSeries.id }).from(eventSeries).where(eq(eventSeries.id, peek.seriesId)).for("no key update");
  // A published date's series never changes, nor that of a draft staff unpublished from among others (hasOthers). A draft
  // that is its series' only date can lose it before its lock (DELETE repeat): no matter, there are no others to hold.
  return (await tx.select().from(events).where(eq(events.id, e.id)).for("update"))[0];
}
// Every date of e's series, past, cancelled and draft ones too, held for update; a lone event's is itself.
export async function allDates(tx: Tx, e: Pick<Event, "id" | "hostId">): Promise<Event[]> {
  const cur = await holdDate(tx, e);
  if (!cur?.seriesId) return cur ? [cur] : [];
  return tx.select().from(events).where(eq(events.seriesId, cur.seriesId)).orderBy(asc(events.startsAt), asc(events.id)).for("update");
}
// "The rest" of e's series: this date and every later one, by (startsAt, id), that hasn't ended and isn't cancelled,
// booked or not, each held for update (holdDate). The order is from where e is now; it is in the answer only when it
// hasn't ended and isn't cancelled. A lone event's rest is itself.
export async function restOf(tx: Tx, e: Pick<Event, "id" | "hostId">, now: number): Promise<Event[]> {
  const cur = await holdDate(tx, e);
  if (!cur) return [];
  return tx.select().from(events).where(restWhere(cur, now)).orderBy(asc(events.startsAt), asc(events.id)).for("update");
}
// restOf's dates as a condition, for a read that takes no locks (Cancel the rest's preview).
export const restWhere = (cur: Pick<Event, "id" | "seriesId" | "startsAt">, now: number) =>
  and(
    cur.seriesId && cur.startsAt
      ? and(eq(events.seriesId, cur.seriesId), sql`(${events.startsAt}, ${events.id}) >= (${cur.startsAt.toISOString()}::timestamptz, ${cur.id}::uuid)`)
      : eq(events.id, cur.id),
    ne(events.status, "cancelled"),
    or(isNull(events.endsAt), gt(events.endsAt, new Date(now))),
  );

// The page a copy takes from `src`: everything but the dates, pictures and status. `shift` moves the agenda's instants
// with a series date; a plain copy (null) keeps them. Not venueHostId: a venue holds one
// date's hours, never a series'; the copy route adds it.
export const pageOf = (src: Event, shift: number | null) => ({
  title: src.title, category: src.category, timezone: src.timezone,
  venue: src.venue, address: src.address, area: src.area, city: src.city, lat: src.lat, lng: src.lng, placeId: src.placeId,
  online: src.online, onlineLink: src.onlineLink, visibility: src.visibility,
  about: src.about, agenda: shift === null ? src.agenda : src.agenda.map((a) => ({ at: new Date(Date.parse(a.at) + shift).toISOString(), item: a.item })),
  faq: src.faq, terms: src.terms, vibes: src.vibes, details: src.details, inRoom: src.inRoom, minAge: src.minAge, languages: src.languages,
  refundCutoffHours: src.refundCutoffHours,
});

type Pics = { poster: string | null; wide: string | null };
// Each new event's own copies of src's poster and 4:3, made before the transaction that writes them (S3 isn't in it).
// `undo` deletes them again: after a refusal, a throw, or a retry.
export async function copyPictures(media: Media | undefined, src: Pick<Event, "id" | "poster" | "wide">, ids: string[]) {
  const made: { id: string; link: string }[] = [];
  const undo = async () => {
    for (const m of made.splice(0)) await drop(media!, m.link, "events", m.id);
  };
  const pics = new Map<string, Pics>();
  const copy = async (link: string | null, id: string) => {
    const out = media ? await copyFile(media, link, "events", src.id, id) : null;
    if (out) made.push({ id, link: out });
    return out;
  };
  try {
    for (const id of ids) pics.set(id, { poster: await copy(src.poster, id), wide: await copy(src.wide, id) });
  } catch (e) {
    await undo();
    throw e;
  }
  return { pics, undo };
}

// The picture columns of a copy, tones only with their picture.
export const pictureColumns = (src: Event, p: Pics) => ({
  poster: p.poster, posterTone: p.poster && src.posterTone, wide: p.wide, wideEdge: p.wide && src.wideEdge, wideTone: p.wide && src.wideTone,
});

// The ticket types and acts of `src` onto event `id`, and with `seats` its started event seats (lead and Crew).
// `shift`: a series date's sale windows move with it; a plain copy (null) has none, as they're dates.
// The questions asked at booking (EVENT18) come too, with their ids, ticked for the copy's own tickets; ones the host
// stopped asking stay behind. A series date takes the coupons (EVENT19) the same way, each with its own uses and its end
// moved; a plain copy takes none, as their codes are out there. Acts only whose host is public and live, as setActs asks of a new one.
// A series date takes who left src too (EVENT25), so the host can't put them on the new one, but not whose account it
// was (one deleted meanwhile would come back); a plain copy is another event. Answers the act hosts copied, and the questions.
export async function copyInto(tx: Tx, src: Event, id: string, o: { shift: number | null; seats: boolean; userId: string; when: Date }) {
  const by = (d: Date | null) => (d && o.shift !== null ? new Date(d.getTime() + o.shift) : null);
  const tiers = await tx.select().from(ticketTypes).where(eq(ticketTypes.eventId, src.id)).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt));
  const ids = new Map(tiers.map((k) => [k.id, crypto.randomUUID() as string]));
  if (tiers.length) await tx.insert(ticketTypes).values(tiers.map((k) => ({
    id: ids.get(k.id)!, eventId: id, name: k.name, pricePaise: k.pricePaise, quantity: k.quantity, note: k.note, perPersonLimit: k.perPersonLimit, team: k.team, sortOrder: k.sortOrder,
    salesStartAt: by(k.salesStartAt), salesEndAt: by(k.salesEndAt), createdAt: o.when, updatedAt: o.when,
  })));
  const questions = onTickets(src.questions.filter((q) => !q.off), ids);
  if (questions.length) await tx.update(events).set({ questions }).where(eq(events.id, id));
  const codes = o.shift === null ? [] : onTickets(await tx.select().from(coupons).where(and(eq(coupons.eventId, src.id), isNull(coupons.stoppedAt))), ids);
  if (codes.length) await tx.insert(coupons).values(codes.map((k) => ({
    eventId: id, code: k.code, percent: k.percent, offPaise: k.offPaise, uses: k.uses, endsAt: by(k.endsAt), tickets: k.tickets, createdBy: o.userId, createdAt: o.when, updatedAt: o.when,
  })));
  const acts = await tx
    .select({ hostId: eventActs.hostId })
    .from(eventActs)
    .innerJoin(hosts, and(eq(hosts.id, eventActs.hostId), eq(hosts.visibility, "public"), eq(hosts.status, "live")))
    .where(eq(eventActs.eventId, src.id))
    .orderBy(asc(eventActs.position));
  if (acts.length) await tx.insert(eventActs).values(acts.map((a, position) => ({ eventId: id, hostId: a.hostId, position, addedBy: o.userId, addedAt: o.when })));
  const left = o.shift === null ? [] : await tx.select().from(eventActLeaves).where(eq(eventActLeaves.eventId, src.id));
  if (left.length) await tx.insert(eventActLeaves).values(left.map((l) => ({ ...l, eventId: id, leftBy: null })));
  if (o.seats) {
    const seats = await tx.select().from(teamRoles).where(and(eq(teamRoles.eventId, src.id), isNotNull(teamRoles.startedAt), isNull(teamRoles.endedAt)));
    if (seats.length) await tx.insert(teamRoles).values(seats.map((s) => ({
      hostId: s.hostId, role: s.role, eventId: id, contact: s.contact, userId: s.userId, addedBy: s.addedBy, addedAt: o.when, acceptedAt: s.acceptedAt, startedAt: o.when,
    })));
  }
  return { acts: acts.map((a) => a.hostId), questions };
}

// One date's ticket types as another's own (EVENT18, "edit the rest"): the same name, the nth of it in order.
export async function sameTickets(tx: Tx, from: string, to: string) {
  const named = async (id: string) => {
    const seen = new Map<string, number>();
    return (await tx.select({ id: ticketTypes.id, name: ticketTypes.name }).from(ticketTypes).where(eq(ticketTypes.eventId, id)).orderBy(asc(ticketTypes.sortOrder), asc(ticketTypes.createdAt))).map((k) => {
      const n = (seen.get(k.name) ?? 0) + 1;
      seen.set(k.name, n);
      return [`${n} ${k.name}`, k.id] as const;
    });
  };
  const theirs = new Map(await named(to));
  return new Map((await named(from)).flatMap(([k, id]) => (theirs.has(k) ? [[id, theirs.get(k)!] as const] : [])));
}

export type NewDate = { id: string; index: number; startsAt: Date; endsAt: Date };

// The dates as published events of src's series, copied from src: a fresh link each, its dates, the page with the agenda
// and sale windows moved by as much as the date, its pictures (copied already), tickets, acts and seats.
export async function addDates(tx: Tx, src: Event, dates: NewDate[], pics: Map<string, Pics>, userId: string, when: Date) {
  const rows: Event[] = [];
  const acts = new Set<string>();
  for (const d of dates) {
    const shift = d.startsAt.getTime() - src.startsAt!.getTime();
    const [e] = await tx
      .insert(events)
      .values({
        ...pageOf(src, shift), ...pictureColumns(src, pics.get(d.id) ?? { poster: null, wide: null }),
        id: d.id, hostId: src.hostId, slug: slugFor(src.title, "event"), status: "published", publishedAt: when, startsAt: d.startsAt, endsAt: d.endsAt,
        autoMessages: src.autoMessages, seriesId: src.seriesId, seriesIndex: d.index, createdBy: userId, createdAt: when, updatedAt: when,
      })
      .returning();
    await tx.insert(eventSlugs).values({ slug: e!.slug, eventId: e!.id, createdAt: when });
    for (const h of (await copyInto(tx, src, d.id, { shift, seats: true, userId, when })).acts) acts.add(h);
    rows.push(e!);
  }
  return { rows, acts: [...acts] };
}

// Whether e's series has any other date, whatever its status: it has been published, and a draft in it is a date staff
// unpublished. Its repeat stays as it is, and it publishes again as itself only. Sure only under the series' row.
export async function hasOthers(q: Db | Tx, e: Pick<Event, "id" | "seriesId">) {
  if (!e.seriesId) return false;
  return (await q.select({ id: events.id }).from(events).where(and(eq(events.seriesId, e.seriesId), ne(events.id, e.id))).limit(1)).length > 0;
}

// Publish's later dates (1 to 11) of a draft with a repeat, each with a new id; none for a lone draft, one with no dates,
// or one whose series has its dates already.
export async function publishPlan(q: Db | Tx, e: Event): Promise<NewDate[]> {
  if (!e.seriesId || !e.startsAt || !e.endsAt) return [];
  const [s] = await q.select().from(eventSeries).where(eq(eventSeries.id, e.seriesId));
  if (!s) return []; // its repeat was removed since e was read: publish's check under the locks tries again
  if (await hasOthers(q, e)) return [];
  return datesOf(e.startsAt, e.endsAt, s, 1, SERIES_AHEAD - 1).map((d) => ({ ...d, id: crypto.randomUUID() }));
}

// "Add dates": the next dates after the series' last one, so at most SERIES_AHEAD are upcoming (not ended, not
// cancelled), within the rule's end, never one that has started. Date k is the rule's date k from the series' anchor,
// moved by its shift and its length long (an edit of the rest carries on; one date moved alone doesn't), the end and
// "started" tested on that moved start. Copied from the last date. Each new date gets a new id.
// ponytail: scans at most 600 rule dates past the last one for future ones; a series left that long adds none.
export async function morePlan(q: Db | Tx, s: SeriesRow, now: number): Promise<{ error: "notNow" | "noMore" } | { src: Event; dates: NewDate[] }> {
  const all = await q.select().from(events).where(eq(events.seriesId, s.id)).orderBy(asc(events.seriesIndex));
  if (!all.length || all.some((e) => e.status === "draft")) return { error: "notNow" };
  const last = all.at(-1)!;
  const room = SERIES_AHEAD - all.filter((e) => e.status === "published" && e.endsAt!.getTime() > now).length;
  if (room <= 0) return { error: "noMore" };
  const until = s.until?.getTime() ?? Infinity;
  const dates = datesOf(s.anchor, s.anchor, { every: s.every, count: s.count }, last.seriesIndex! + 1, 600)
    .map((d) => ({ id: crypto.randomUUID(), index: d.index, startsAt: new Date(d.startsAt.getTime() + s.shiftMs), endsAt: new Date(d.startsAt.getTime() + s.shiftMs + s.lengthMs) }))
    .filter((d) => d.startsAt.getTime() <= until && d.startsAt.getTime() > now)
    .slice(0, room);
  return dates.length ? { src: last, dates } : { error: "noMore" };
}

// The same plan read twice (unlocked for the pictures, then under the locks): same source pictures and the same dates.
export const samePlan = (a: { src: Pick<Event, "poster" | "wide">; dates: NewDate[] }, b: { src: Pick<Event, "poster" | "wide">; dates: NewDate[] }) =>
  a.src.poster === b.src.poster && a.src.wide === b.src.wide && a.dates.length === b.dates.length &&
  a.dates.every((d, i) => d.index === b.dates[i]!.index && d.startsAt.getTime() === b.dates[i]!.startsAt.getTime() && d.endsAt.getTime() === b.dates[i]!.endsAt.getTime());

// Thrown inside a transaction when what was planned before it changed: the caller drops the pictures and plans again.
export class Stale extends Error {}
