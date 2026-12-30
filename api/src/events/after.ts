import { and, asc, eq, gt, isNull, ne, or } from "drizzle-orm";
import { AFTER_DAYS, AFTER_KEYS, type CategorySlug, type EventAfter, type EventPhoto, type HostPhoto, type NextDate, type PublicEvent, type StaffPhoto } from "@orbit/contract";
import type { Db } from "../db/index.ts";
import { eventPhotos, events, eventSeries } from "../db/schema.ts";
import type { Tx } from "../http.ts";
import { copyFile, drop, type Media } from "../media.ts";
import { effectiveVisibility } from "./rules.ts";

// After the show (EVENT26): what a host adds to its event's page once it has ended: photos, a setlist or winners, and the
// next date. The host's routes are in routes.ts, staff's in galaxy.ts and reports.ts, the page's read in public.ts.
// A photo's row is locked last, after its event and before the reports on it, by whoever hides, keeps or removes it. Its
// file is only ever deleted after the commit that stopped the row pointing at it.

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
// is link-only too, so a private link never shows in public.
const canFollow = (e: From, host: HostVisibility, now: number) =>
  and(
    eq(events.hostId, e.hostId), ne(events.id, e.id), eq(events.status, "published"), gt(events.startsAt, new Date(now)),
    effectiveVisibility(host, e.visibility) === "link" ? undefined : eq(events.visibility, "public"),
  );
export const mayFollow = async (q: Db | Tx, e: From, host: HostVisibility, id: string, now: number) => (await q.$count(events, and(canFollow(e, host, now), eq(events.id, id)))) > 0;
const following = (q: Db | Tx, e: From, host: HostVisibility, now: number, only?: ReturnType<typeof or>) =>
  q.select(nextColumns).from(events).leftJoin(eventSeries, eq(eventSeries.id, events.seriesId)).where(and(canFollow(e, host, now), only)).orderBy(asc(events.startsAt), asc(events.id)).limit(100);
const toNext = ({ seriesId: _series, startsAt, endsAt, ...e }: Awaited<ReturnType<typeof following>>[number]): NextDate => ({ ...e, startsAt: startsAt!.toISOString(), endsAt: endsAt!.toISOString() });

// The series' soonest date still to start, else the one the host picked, while it can still be followed.
async function nextOf(q: Db | Tx, e: From, host: HostVisibility, now: number): Promise<{ next: NextDate | null; auto: boolean }> {
  if (!e.seriesId && !e.nextEventId) return { next: null, auto: false };
  const rows = await following(q, e, host, now, or(e.seriesId ? eq(events.seriesId, e.seriesId) : undefined, e.nextEventId ? eq(events.id, e.nextEventId) : undefined));
  const own = rows.find((r) => e.seriesId && r.seriesId === e.seriesId);
  const row = own ?? rows[0];
  return { next: row ? toNext(row) : null, auto: !!own };
}

// ---------- Photos ----------

const toPhoto = (p: Photo): EventPhoto => ({ id: p.id, url: p.link, ratio: p.ratio, tone: p.tone });
export const toHostPhoto = (p: Photo): HostPhoto => ({ ...toPhoto(p), state: p.hiddenAt ? "reported" : "shown" });
export const toStaffPhoto = (p: Photo): StaffPhoto => ({ id: p.id, url: p.removedAt ? null : p.link, ratio: p.ratio, state: p.removedAt ? "removed" : p.hiddenAt ? "hidden" : "shown" });
/** An event's photos that aren't removed, in the order added. */
export const photosOf = (q: Db | Tx, eventId: string) =>
  q.select().from(eventPhotos).where(and(eq(eventPhotos.eventId, eventId), isNull(eventPhotos.removedAt))).orderBy(asc(eventPhotos.addedAt), asc(eventPhotos.id));
/** The ones its page shows. */
export const shownPhotos = async (q: Db | Tx, eventId: string) => (await photosOf(q, eventId)).filter((p) => !p.hiddenAt).map(toPhoto);

/** Takes a photo off for good; its row stays. The caller deletes the file (`link`) after the commit. `fresh`: it wasn't
 * removed already. Null: no such photo on that event. */
export async function removePhoto(tx: Tx, eventId: string, id: string, by: string, at: Date) {
  const [p] = await tx.select().from(eventPhotos).where(and(eq(eventPhotos.id, id), eq(eventPhotos.eventId, eventId))).for("update");
  if (!p) return null;
  if (!p.removedAt) await tx.update(eventPhotos).set({ removedAt: at, removedBy: by }).where(eq(eventPhotos.id, id));
  return { link: p.link, fresh: !p.removedAt };
}
export const dropPhoto = async (media: Media | undefined, eventId: string, link: string) => {
  if (media) await drop(media, link, "photos", eventId); // again on a repeat, in case the first try failed
};

/** Takes a reported photo off the page until staff decide: its file moves to a new link first, so the public one stops
 * working. Nothing on one that's hidden, kept or removed by then: whoever gets there second deletes its own copy. A copy
 * that can't be made still hides it, under the old link. */
export async function hidePhoto(db: Db, media: Media | undefined, id: string, at: Date) {
  const open = and(eq(eventPhotos.id, id), isNull(eventPhotos.hiddenAt), isNull(eventPhotos.keptAt), isNull(eventPhotos.removedAt));
  const [p] = await db.select().from(eventPhotos).where(open);
  if (!p) return;
  const moved = media
    ? await copyFile(media, p.link, "photos", p.eventId, p.eventId).catch((e) => {
        console.error(`[photos] couldn't move ${id}, hidden under its old link`, e);
        return null;
      })
    : null;
  let hid = false;
  try {
    hid = (await db.update(eventPhotos).set({ hiddenAt: at, ...(moved && { link: moved }) }).where(open).returning({ id: eventPhotos.id })).length > 0;
  } finally {
    if (moved) await dropPhoto(media, p.eventId, hid ? p.link : moved);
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
export async function hostAfter(db: Db, e: Event, host: HostVisibility, now: number, photosOn = false): Promise<EventAfter> {
  const { next, auto } = await nextOf(db, e, host, now);
  return {
    photos: (await photosOf(db, e.id)).map(toHostPhoto), ...typedOf(e), next, nextAuto: auto,
    picks: (await following(db, e, host, now)).map(toNext), openUntil: new Date(openUntil(e)).toISOString(), photosOn, takes: takesOf(e.category),
  };
}
