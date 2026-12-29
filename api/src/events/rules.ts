import { type CategorySlug, DETAIL_KEYS, detailsFor, type EditEvent, type EventDetails, type EventLanguage, type EventStatus, type EventVisibility, type Place, readLanguages } from "@orbit/contract";

// The Hosts and Discover flows' rules for events as pure functions: routes load the rows and apply the answer.

type Timed = { status: EventStatus; endsAt: Date | null };
// The columns an edit may be compared with.
type Stored = Timed & {
  category?: string | null; inRoom?: boolean;
  startsAt: Date | null; timezone: string; online: boolean; onlineLink: string | null;
  venue: string | null; address: string | null; area: string | null; city: string | null; lat: number | null; lng: number | null; placeId: string | null;
};

// EVENT17 (Money flow, Refunds): a start moved by more than MOVE, or a new place, gives holders CHANGE_REFUND_FOR, or
// until the new start if that comes first, to take everything back.
export const MOVE = 2 * 3600_000;
export const CHANGE_REFUND_FOR = 7 * 24 * 3600_000;

type Spot = { venue: string | null; address: string | null; area: string | null; city: string | null; placeId: string | null };
type When = Spot & { status: EventStatus; startsAt: Date | null; endsAt: Date | null; movedFrom: Date | null };
const same = (x: string | null, y: string | null) => (x ?? "").trim().replace(/\s+/g, " ").toLowerCase() === (y ?? "").trim().replace(/\s+/g, " ").toLowerCase();
// What an edit's columns (`set`, only what it writes) do to a published event's holders: `told` when its start, end or
// place text changes, `refund` when the start moves more than MOVE from where it was or from where the window counts
// from (movedFrom: small moves add up), or the place is another. A place added or removed is another; else it's another
// when its area or city differs, when its venue's name differs without the same placeId, or when both placeIds are set
// and differ and so does the address (two branches of one name). Case and spaces aside: an address made fuller, or a
// venue renamed under its own placeId, is told, not refunded. Coordinates alone are the same place, found better.
// ponytail: a buyer between two small moves can drift up to 2 × MOVE with no refund; a per-order start would close it.
export function changeOf(cur: When, set: Partial<Omit<When, "status" | "movedFrom">>): { told: boolean; refund: boolean } {
  if (cur.status !== "published") return { told: false, refund: false };
  const ms = (d: Date | null | undefined) => d?.getTime() ?? null;
  const start = "startsAt" in set && ms(set.startsAt) !== ms(cur.startsAt);
  const end = "endsAt" in set && ms(set.endsAt) !== ms(cur.endsAt);
  const to: Spot = "venue" in set ? (set as Spot) : cur;
  const text = (["venue", "address", "area", "city"] as const).some((k) => to[k] !== cur[k]);
  const sameId = !!to.placeId && to.placeId === cur.placeId;
  const otherId = !!to.placeId && !!cur.placeId && to.placeId !== cur.placeId;
  const other =
    (to.venue === null) !== (cur.venue === null) ||
    (to.venue !== null &&
      (!same(to.area, cur.area) || !same(to.city, cur.city) || (!sameId && !same(to.venue, cur.venue)) || (otherId && !same(to.address, cur.address))));
  const away = (from: Date | null) => !from || !set.startsAt || Math.abs(set.startsAt.getTime() - from.getTime()) > MOVE;
  const far = start && (away(cur.startsAt) || away(cur.movedFrom ?? cur.startsAt));
  return { told: start || end || text, refund: far || other };
}

const PLACE = ["venue", "address", "area", "city", "lat", "lng", "placeId"] as const;
const instant = (s: string | null | undefined) => (s ? new Date(s).getTime() : null);

// Which of the date and place fields the patch would change from what's stored (a value sent unchanged isn't a change).
const moved = (e: Stored, p: EditEvent) =>
  ("startsAt" in p && instant(p.startsAt) !== (e.startsAt?.getTime() ?? null)) ||
  ("endsAt" in p && instant(p.endsAt) !== (e.endsAt?.getTime() ?? null)) ||
  ("timezone" in p && p.timezone !== e.timezone) ||
  ("online" in p && p.online !== e.online) ||
  ("onlineLink" in p && p.onlineLink !== e.onlineLink) ||
  ("place" in p && PLACE.some((k) => placeColumns(p.place ?? null)[k] !== e[k]));

// Everything stays editable until the event is cancelled (Hosts flow). Once a published event has ended, its date, place
// and online details can't change; its text can. A draft never locks. A published event's end can't be moved into the
// past by an edit (that would lock it by mistake): "End now" is the way to finish early. Once it has started, the host
// can't turn inRoom on or off (guests may already be meeting); staff can, in Galaxy.
export function editRule(event: Stored, patch: EditEvent, now: number): { ok: true } | { ok: false; error: "cancelled" | "ended" | "endInPast" | "needed" | "started" } {
  if (event.status === "cancelled") return { ok: false, error: "cancelled" };
  if (event.status === "draft") return { ok: true };
  // ponytail: moving startsAt later in the same patch (or an earlier one) reopens the switch; rescheduling means it hasn't started.
  const room = event.category === "meetups" && !!event.inRoom;
  if (roomAfter(event, patch) !== room && event.startsAt !== null && event.startsAt.getTime() <= now) return { ok: false, error: "started" };
  const ended = event.endsAt !== null && event.endsAt.getTime() <= now;
  if (ended && moved(event, patch)) return { ok: false, error: "ended" };
  const end = "endsAt" in patch ? instant(patch.endsAt) : null;
  if (!ended && end !== null && end <= now) return { ok: false, error: "endInPast" };
  // What publishing needed stays: no clearing the dates or category, and a place or an online link must remain (H5.3).
  if (patch.startsAt === null || patch.endsAt === null || patch.category === null) return { ok: false, error: "needed" };
  const hasPlace = "place" in patch ? patch.place !== null : event.venue !== null;
  const online = "online" in patch ? patch.online : event.online;
  const link = "onlineLink" in patch ? patch.onlineLink : event.onlineLink;
  if (!hasPlace && !(online && link)) return { ok: false, error: "needed" };
  return { ok: true };
}

type Kind = { category?: string | null; inRoom?: boolean };
// The category an edit leaves the event in: the patch's (null included), else the stored one.
const categoryAfter = (e: Kind, p: Kind) => (p.category !== undefined ? p.category : (e.category ?? null));
// Whether guests can meet in the app after the edit: only ever on a meetup.
const roomAfter = (e: Kind, p: Kind) => categoryAfter(e, p) === "meetups" && (p.inRoom ?? e.inRoom ?? false);

// The details and inRoom an edit writes (PATCH /events/:id and Galaxy's alike), from the category the event ends up in,
// never one a form sent: that category's keys are replaced by the sent ones, every other category's are kept; with no
// category yet nothing changes. inRoom is stored true only on a meetup.
// `languages` (APP22), when they change: the ones sent, [] too, which drop the typed `details.language`, stored or sent, so
// "Tamil" never outlives a choice; else what a comedy event's typed line names, from an app from before them. That line is
// stored too, for those apps. They send it back with every other edit, so only a new one is read. Left out, it stays.
export function kindColumns(e: Kind & { details: EventDetails; inRoom: boolean }, p: Kind & { details?: EventDetails; languages?: EventLanguage[] }) {
  const category = categoryAfter(e, p);
  const keys: readonly string[] = DETAIL_KEYS[category as CategorySlug] ?? [];
  const typed = category === "comedy" && !p.languages ? p.details?.language : undefined;
  const details =
    p.details === undefined || !category
      ? e.details
      : { ...Object.fromEntries(Object.entries(e.details).filter(([k]) => !keys.includes(k))), ...detailsFor(category, p.details), ...(typed !== undefined && { language: typed }) };
  const languages = p.languages ?? (typed !== undefined && typed !== e.details.language ? readLanguages(typed) : undefined);
  const { language: _typed, ...rest } = details;
  return { details: p.languages ? rest : details, inRoom: roomAfter(e, p), ...(languages && { languages }) };
}

// The contract checks start and end only when both come in one request; this checks them as they'd be stored.
export function timesRule(stored: { startsAt: Date | null; endsAt: Date | null }, patch: EditEvent): { ok: true } | { ok: false; error: "endsBeforeStart" } {
  const startsAt = "startsAt" in patch ? (patch.startsAt ? new Date(patch.startsAt) : null) : stored.startsAt;
  const endsAt = "endsAt" in patch ? (patch.endsAt ? new Date(patch.endsAt) : null) : stored.endsAt;
  return startsAt && endsAt && endsAt.getTime() <= startsAt.getTime() ? { ok: false, error: "endsBeforeStart" } : { ok: true };
}

// Private: no public page, and every event link-only (Hosts flow).
export function visibilityRule(hostVisibility: "public" | "private", patch: EditEvent): { ok: true } | { ok: false; error: "linkOnly" } {
  const want: EventVisibility | undefined = patch.visibility;
  return hostVisibility === "private" && want === "public" ? { ok: false, error: "linkOnly" } : { ok: true };
}

// What an event shows as: a private host's events are all link-only, whatever the event stored.
export const effectiveVisibility = (host: "public" | "private", stored: EventVisibility): EventVisibility => (host === "private" ? "link" : stored);

// Drafts, then upcoming and past by the clock: upcoming means endsAt is in the future (Discover flow). A cancelled event
// goes by its time like the rest. GET /hosts/:id/events asks the same in SQL; keep the two alike.
export function stageOf(event: Timed, now: number): "draft" | "upcoming" | "past" {
  if (event.status === "draft") return "draft";
  return event.endsAt && event.endsAt.getTime() <= now ? "past" : "upcoming";
}

// A place is written or cleared whole: writing only some of its columns trips the database's place checks.
export const placeColumns = (place: Place | null) => ({
  venue: place?.venue ?? null,
  address: place?.address ?? null,
  area: place?.area ?? null,
  city: place?.city ?? null,
  lat: place?.lat ?? null,
  lng: place?.lng ?? null,
  placeId: place?.placeId ?? null,
});

const nameKey = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
// Whether a place is the Orbit venue an event asked (API25), whatever the address says: by placeId when both have one,
// else by name. `was`: the event's own place while it's bound there, as the venue may have changed its name or placeId
// since. Another city is another place whatever else matches: our own apps send no placeId, and two branches share a name.
// No distance rule: a neighbour in the same building is another place.
type At = Pick<Spot, "venue" | "city" | "placeId">;
export function stillAt(to: Place | null, venue: At, was: At | null) {
  if (!to || !(same(to.city, venue.city) || (was && same(to.city, was.city)))) return false;
  if (to.placeId && to.placeId === was?.placeId) return true;
  if (to.placeId && venue.placeId) return to.placeId === venue.placeId;
  return [venue.venue, was?.venue].some((n) => !!n && nameKey(n) === nameKey(to.venue));
}

// What taking a published event back to draft writes: Galaxy's unpublish, and a host's restore (hosts/routes.ts). Nobody
// holds a ticket, so a later publish starts afresh (EVENT17); publishedAt stays, as a republish keeps it.
export const UNPUBLISHED = { status: "draft", movedAt: null, movedFrom: null } as const;

type OnSale = { left: number | null; salesStartAt: string | null; salesEndAt: string | null };
// Whether an event's ticket types (as TierCard) can be bought now: "free", one on sale has a seat; "later", the only
// seats left aren't on sale yet; "full", every type still to sell is sold out; "closed", sales are over for all of them.
export function salesNow(tiers: readonly OnSale[], now: number): "free" | "later" | "full" | "closed" {
  const live = tiers.filter((t) => !t.salesEndAt || Date.parse(t.salesEndAt) > now);
  if (!live.length) return "closed";
  const seats = live.filter((t) => t.left === null || t.left > 0);
  if (!seats.length) return "full";
  return seats.some((t) => !t.salesStartAt || Date.parse(t.salesStartAt) <= now) ? "free" : "later";
}
