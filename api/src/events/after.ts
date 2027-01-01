import { and, asc, eq, exists, gt, isNotNull, isNull, ne, notExists, or, sql } from "drizzle-orm";
import { AFTER_DAYS, AFTER_KEYS, type CategorySlug, type EventAfter, type EventPhoto, type HostPhoto, type NextDate, type PublicEvent, type ReportReason, type StaffPhoto } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { eventPhotos, events, eventSeries, reports } from "../db/schema.ts";
import { type Notify, pgCode, type Tx } from "../http.ts";
import { copyTo, erase, linkOf, type Media, newKey } from "../media.ts";
import { adminsOf, tell } from "../roles/access.ts";
import { effectiveVisibility } from "./rules.ts";

// After the show (EVENT26): what a host adds to its event's page once it has ended: photos, a setlist or winners, and the
// next date. The host's routes are in routes.ts, staff's in galaxy.ts and reports.ts, the page's read in public.ts.
// A photo's row is locked last, after its event and before the reports on it, by whoever hides, keeps or removes it. Its
// files move and go after the commit, from what the row says is still to do (tidyPhoto).

type Event = typeof events.$inferSelect;
type Photo = typeof eventPhotos.$inferSelect;
type HostVisibility = Parameters<typeof effectiveVisibility>[0];

/** Published and past its end: the only time any of this shows or changes. */
export const isOver = (e: Pick<Event, "status" | "endsAt">, now: number) => e.status === "published" && e.endsAt !== null && e.endsAt.getTime() <= now;
export const openUntil = (e: Pick<Event, "endsAt">) => e.endsAt!.getTime() + AFTER_DAYS * 24 * 3600_000;
export const takesOf = (category: string | null) => AFTER_KEYS[category as CategorySlug] ?? [];

// Only what the category takes now: one changed later hides the rest.
const typedOf = (e: Pick<Event, "category" | "after">) => {
  const takes = takesOf(e.category);
  return { setlist: takes.includes("setlist") ? (e.after.setlist ?? []) : [], winners: takes.includes("winners") ? (e.after.winners ?? []) : [] };
};

// ---------- The next date ----------

type From = Pick<Event, "id" | "hostId" | "visibility" | "seriesId" | "nextEventId">;
const nextColumns = {
  id: events.id, slug: events.slug, title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, timezone: events.timezone, minAge: events.minAge,
  every: eventSeries.every, seriesId: events.seriesId,
};
// The host's events this page may send people to: published and still to start, and a link-only one only from a page that
// is link-only too, so a private link never shows in public. `lead`: an Event lead picks public ones alone, as the host's
// other private events aren't theirs to see.
const canFollow = (e: From, host: HostVisibility, now: number, lead = false) =>
  and(
    eq(events.hostId, e.hostId), ne(events.id, e.id), eq(events.status, "published"), gt(events.startsAt, new Date(now)),
    lead && host === "private" ? sql`false` : lead || effectiveVisibility(host, e.visibility) === "public" ? eq(events.visibility, "public") : undefined,
  );
export const mayFollow = async (q: Db | Tx, e: From, host: HostVisibility, id: string, now: number, lead: boolean) => (await q.$count(events, and(canFollow(e, host, now, lead), eq(events.id, id)))) > 0;
const following = (q: Db | Tx, e: From, host: HostVisibility, now: number, only?: ReturnType<typeof or>, lead?: boolean) =>
  q.select(nextColumns).from(events).leftJoin(eventSeries, eq(eventSeries.id, events.seriesId)).where(and(canFollow(e, host, now, lead), only)).orderBy(asc(events.startsAt), asc(events.id)).limit(100);
const toNext = ({ seriesId: _series, startsAt, endsAt, ...e }: Awaited<ReturnType<typeof following>>[number]): NextDate => ({ ...e, startsAt: startsAt!.toISOString(), endsAt: endsAt!.toISOString() });

// The series' soonest date still to start, else the one the host picked, while it can still be followed.
async function nextOf(q: Db | Tx, e: From, host: HostVisibility, now: number): Promise<{ next: NextDate | null; auto: boolean }> {
  if (!e.seriesId && !e.nextEventId) return { next: null, auto: false };
  const rows = await following(q, e, host, now, or(e.seriesId ? eq(events.seriesId, e.seriesId) : undefined, e.nextEventId ? eq(events.id, e.nextEventId) : undefined));
  const own = rows.find((r) => e.seriesId && r.seriesId === e.seriesId);
  const row = own ?? rows[0];
  return { next: row ? toNext(row) : null, auto: !!own };
}

/** The series' next three dates still to start, soonest first: for the page of a date that hasn't ended. Public ones only,
 * as a lead's picks are: a link-only date's link goes to whoever the host sends it to, never with another date's. */
export const datesOf = async (q: Db | Tx, e: From, host: HostVisibility, now: number) =>
  e.seriesId ? (await following(q, e, host, now, eq(events.seriesId, e.seriesId), true)).slice(0, 3).map(toNext) : [];

// ---------- Photos ----------

const toPhoto = (p: Photo): EventPhoto => ({ id: p.id, url: p.link, ratio: p.ratio, tone: p.tone });
export const toHostPhoto = (p: Photo): HostPhoto => ({ ...toPhoto(p), state: p.hiddenAt ? "reported" : "shown" });
export const toStaffPhoto = (p: Photo): StaffPhoto => ({ id: p.id, url: p.removedAt ? null : p.link, ratio: p.ratio, state: p.removedAt ? "removed" : p.hiddenAt ? "hidden" : "shown" });
/** An event's photos that aren't removed, in the order added. */
export const photosOf = (q: Db | Tx, eventId: string) =>
  q.select().from(eventPhotos).where(and(eq(eventPhotos.eventId, eventId), isNull(eventPhotos.removedAt))).orderBy(asc(eventPhotos.addedAt), asc(eventPhotos.id));
/** The ones its page shows. */
export const shownPhotos = async (q: Db | Tx, eventId: string) => (await photosOf(q, eventId)).filter((p) => !p.hiddenAt).map(toPhoto);

/** Takes a photo off for good; its row stays. The caller runs tidyPhoto after the commit. `fresh`: it wasn't removed
 * already. Null: no such photo on that event. */
export async function removePhoto(tx: Tx, eventId: string, id: string, by: string, at: Date) {
  const [p] = await tx.select().from(eventPhotos).where(and(eq(eventPhotos.id, id), eq(eventPhotos.eventId, eventId))).for("update");
  if (!p) return null;
  if (!p.removedAt) await tx.update(eventPhotos).set({ removedAt: at, removedBy: by, moveTo: null, trash: [...p.trash, p.link, ...(p.moveTo ? [p.moveTo] : [])] }).where(eq(eventPhotos.id, id));
  return { fresh: !p.removedAt };
}
/** Puts a hidden photo back on the page, by a staff decision; nothing on a removed one. The caller holds its row, and runs
 * tidyPhoto after the commit. */
export const keepPhoto = (tx: Tx, id: string) =>
  tx.update(eventPhotos).set({ hiddenAt: null, moveTo: null, trash: sql`array_remove(array_append(${eventPhotos.trash}, ${eventPhotos.moveTo}), null)` }).where(and(eq(eventPhotos.id, id), isNull(eventPhotos.removedAt)));

/** Takes a reported photo off the page until staff decide, and moves its file so the public link stops working. Nothing on
 * one hidden or removed by then, once staff have dismissed a report on it with this reason, or with none open for them to decide. */
export async function hidePhoto(db: Db, media: Media | undefined, id: string, reason: ReportReason, at: Date) {
  const hid = await db.transaction(async (tx) => {
    // Held before the check: a statement that waits here for a staff decision still wouldn't see the reports it closed.
    const [p] = await tx.select().from(eventPhotos).where(eq(eventPhotos.id, id)).for("update");
    if (!p) return false;
    const on = (status: "open" | "dismissed") => tx.select({ id: reports.id }).from(reports).where(and(eq(reports.photoId, id), eq(reports.status, status), eq(reports.reason, reason)));
    const moveTo = media ? linkOf(media, newKey("photos", p.eventId)) : null;
    const rows = await tx.update(eventPhotos).set({ hiddenAt: at, moveTo }).where(and(eq(eventPhotos.id, id), isNull(eventPhotos.hiddenAt), isNull(eventPhotos.removedAt), exists(on("open")), notExists(on("dismissed")))).returning({ id: eventPhotos.id });
    return rows.length > 0;
  });
  if (hid) await tidyPhoto(db, media, id);
}

// ---------- Its files ----------

const late = (id: string, what: string, e: unknown) => console.error(`[photos] ${id}: ${what}, to be tried again (${pgCode(e) ?? (e as Error)?.name ?? "error"})`); // never the link

// Moves a hidden photo's file to moveTo: copied, then swapped only while it's still to go there. Two movers copy the same
// file to the same place and one swaps. One a removal or a keep got ahead of deletes what it copied.
async function move(db: Db, media: Media, p: Photo, to: string) {
  const still = and(eq(eventPhotos.id, p.id), eq(eventPhotos.moveTo, to));
  if (!(await copyTo(media, p.link, to, "photos", p.eventId))) return void (await db.update(eventPhotos).set({ moveTo: null }).where(still)); // no file to move
  const swapped = await db.update(eventPhotos).set({ link: to, moveTo: null, trash: sql`array_append(${eventPhotos.trash}, ${eventPhotos.link})` }).where(and(still, isNotNull(eventPhotos.hiddenAt), isNull(eventPhotos.removedAt))).returning({ id: eventPhotos.id });
  if (!swapped.length) await db.update(eventPhotos).set({ trash: sql`array_append(${eventPhotos.trash}, ${to}::text)` }).where(and(eq(eventPhotos.id, p.id), ne(eventPhotos.link, to), sql`${eventPhotos.moveTo} is distinct from ${to}`));
}

/** Does what a photo's row says is still to do with its files. Run after the commit that wrote it, and by the sweep; any
 * number at once is safe. Never throws: what fails stays on the row. */
export async function tidyPhoto(db: Db, media: Media | undefined, id: string) {
  if (!media) return;
  const read = async () => (await db.select().from(eventPhotos).where(eq(eventPhotos.id, id)))[0];
  try {
    const p = await read();
    if (p?.moveTo) await move(db, media, p, p.moveTo);
  } catch (e) {
    late(id, "file not moved", e);
  }
  try {
    const p = await read();
    for (const link of new Set(p?.trash))
      try {
        await erase(media, link, "photos", p!.eventId);
        await db.update(eventPhotos).set({ trash: sql`array_remove(${eventPhotos.trash}, ${link}::text)` }).where(eq(eventPhotos.id, id));
      } catch (e) {
        late(id, "file not deleted", e);
      }
  } catch (e) {
    late(id, "files not read", e);
  }
}
/** The server's minute tick: what a request couldn't finish, a few at a time, in no order so one that keeps failing holds
 * nobody else up. */
export async function sweepPhotos(db: Db, media: Media | undefined) {
  if (!media) return;
  for (const p of await db.select({ id: eventPhotos.id }).from(eventPhotos).where(sql`${eventPhotos.moveTo} is not null or ${eventPhotos.trash} <> '{}'`).orderBy(sql`random()`).limit(20)) await tidyPhoto(db, media, p.id);
}

/** Staff took something off a host's page: its Admins hear in the inbox alone. After the commit, so it never throws. */
export async function tellTakenOff(db: Db, notify: Notify, hostId: string, data: { eventId: string; title: string; what: "photo" | "winners"; reason: string }) {
  try {
    await tell(notify, await adminsOf(db, hostId), "takenOff", { hostId, ...data });
  } catch (e) {
    console.error(`[notify] takenOff not sent (${pgCode(e) ?? "error"})`);
  }
}

// ---------- The reads ----------

/** What the public page adds once it's over (isOver): only what isn't empty. */
export async function publicAfter(db: Db, e: From & Pick<Event, "category" | "after">, host: HostVisibility, now: number, photosOn = false): Promise<Pick<PublicEvent, "photos" | "setlist" | "winners" | "next">> {
  const { setlist, winners } = typedOf(e);
  const photos = photosOn ? await shownPhotos(db, e.id) : [];
  const { next } = await nextOf(db, e, host, now);
  return { ...(photos.length > 0 && { photos }), ...(setlist.length > 0 && { setlist }), ...(winners.length > 0 && { winners }), ...(next && { next }) };
}

/** The host's own view, of an event that's over. */
export async function hostAfter(db: Db, e: Event, host: HostVisibility, now: number, lead: boolean, photosOn = false): Promise<EventAfter> {
  const { next, auto } = await nextOf(db, e, host, now);
  return {
    photos: (await photosOf(db, e.id)).map(toHostPhoto), ...typedOf(e), next, nextAuto: auto,
    picks: (await following(db, e, host, now, undefined, lead)).map(toNext), openUntil: new Date(openUntil(e)).toISOString(), photosOn, takes: takesOf(e.category),
  };
}
