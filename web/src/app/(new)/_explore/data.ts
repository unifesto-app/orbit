import { type EventCard, type HostCard, indiaDay, type PersonCard, type PlaceCard, type PublicSlots, SEARCH_EVENTS } from "@orbit/contract";
import { cacheLife } from "next/cache";
import { connection } from "next/server";
import { cache } from "react";
import { read } from "../../(home)/data";
import { indiaDate, nextDay, rotate, stationLine } from "../../(home)/slots";
import { readWeek, week, type WeekDay, type WeekRead, wholeDay } from "../_home/rules";
import { anyFree, evening, nextEvening } from "./hours";
import { dayName, narrowed, onDay, type Params, query } from "./params";
import { pickedDay } from "./view";

// Explore's reads, kept and refreshed as Home's are (_home/data.ts): in this server for a minute, the clock read inside, so
// the days and the cards' words agree with the lists. What's kept doesn't know the day that's picked, so another day is
// there at once. A read that failed is null, which the page says differently from nothing on, and is kept for a second, so
// the next visit after the API is back reads again. Typed words are read on each visit.
const MINUTE = { stale: 30, revalidate: 60, expire: 300 };

/** What narrows a read: everything but the words, the day and the venues. */
export const narrowing = ({ free, category, language, in: city }: Params) => query({ free, category, language, in: city });
const and = (qs: string) => (qs ? `&${qs}` : "");

/** The seven days from today, of what `narrow` (above) leaves. */
export async function exploreWeek(narrow: string): Promise<{ now: number; days: WeekDay[] | null }> {
  "use cache";
  const now = Date.now();
  const days = await readWeek((q) => read(`/public/search?${q}${and(narrow)}`, (r: WeekRead) => r), now).catch(() => null);
  if (days) cacheLife(MINUTE);
  else cacheLife("seconds");
  return { now, days };
}

/** One day past the week, which only a link names. */
export async function exploreDay(date: string, narrow: string): Promise<WeekDay | null> {
  "use cache";
  const now = Date.now();
  const at = `${date}T12:00:00+05:30`;
  const long = dayName(date);
  const empty: WeekDay = { date, label: indiaDay(at), long, weekday: long.split(" ")[0]!, events: [], count: null, whole: false };
  const day = await read(`/public/search?day=${date}${and(narrow)}`, (r: WeekRead) => wholeDay(empty, r.events ?? [], now)).catch(() => null);
  if (day?.whole) cacheLife(MINUTE);
  else cacheLife("seconds");
  return day?.whole ? day : null; // an API from before `day` sent other days' events
}

export type Found = { events: EventCard[]; known: boolean; hosts: HostCard[]; people: PersonCard[] };

const searched = cache(async (qs: string) => {
  await connection();
  return read(`/public/search?${qs}`, (r: { events: EventCard[]; total?: number; hosts?: HostCard[]; people?: PersonCard[] }) => r).catch(() => null);
});

/** What the words find: everything coming up, or the day that's picked. Once per request, as the page and its metadata
 * both ask. Null when it couldn't be read. */
export async function found(p: Params): Promise<Found | null> {
  const r = await searched(query({ ...p, when: p.when === "today" ? "today" : undefined, venues: undefined }));
  const on = r && onDay(r, p, Date.now());
  return on && { events: on.events, known: on.total === undefined ? on.events.length < SEARCH_EVENTS : on.total <= on.events.length, hosts: on.hosts ?? [], people: on.people ?? [] };
}

/** The events a kind's, a city's or both's view shows (share/rules.ts exploreView), for its share image; null when they
 * couldn't be read. Also the share image's own (share/[...path]/route.ts). */
export const onView = async (view: Params): Promise<EventCard[] | null> => (view.category || view.in ? ((await exploreWeek(narrowing(view))).days?.flatMap((d) => d.events) ?? null) : []);

/** What a view is made of. `rail`: the days row's seven, there even when nothing could be read. `words`: what typed words
 * found. `days`: else the week, or the one day past it that a link named. `every`: the week whatever kind is picked, for
 * the kinds' menu. Null is a read that failed. */
export type View = { now: number; rail: WeekDay[]; words: Found | null; days: WeekDay[] | null; every: WeekDay[] | null };

export async function readView(p: Params): Promise<View> {
  if (p.q) {
    const words = await found(p);
    const now = Date.now();
    return { now, rail: week([], 0, now), words, days: null, every: null };
  }
  const narrow = narrowing(p);
  const [{ now, days }, any] = await Promise.all([exploreWeek(narrow), p.category ? exploreWeek(narrowing({ ...p, category: undefined })) : null]);
  const rail = days ?? week([], 0, now);
  const date = pickedDay(p, now);
  const every = any ? any.days : days;
  if (!date || rail.some((d) => d.date === date)) return { now, rail, words: null, days, every };
  const day = await exploreDay(date, narrow);
  return { now, rail, words: null, days: day && [day], every };
}

/** What's on under a page with nothing to show: in the picked city, when it's only the words, the filters or the day that
 * found nothing there; else in every city. */
export async function readElsewhere(p: Params): Promise<{ days: WeekDay[] | null; city: string | undefined }> {
  if (p.in && (narrowed(p) || p.day)) {
    const { days } = await exploreWeek(narrowing({ in: p.in }));
    if (days?.some((d) => d.events.length)) return { days, city: p.in };
  }
  return { days: (await exploreWeek("")).days, city: undefined };
}

const FOUR = 4;

/** Play at: four of the city's venues over an evening, or all of them; tonight's, or tomorrow's (hours.ts). Null when there's
 * no venue, no hour free on either, or they couldn't be read. */
export async function explorePlay(city: string | undefined, tomorrow: boolean, all: boolean) {
  "use cache";
  const now = Date.now();
  const today = indiaDate(now);
  try {
    const places = await read(`/public/places${city ? `?in=${encodeURIComponent(city)}` : ""}`, (r: { places?: PlaceCard[] }) => r.places ?? []);
    // ponytail: a read for each venue; one read for an evening when a city has too many for that
    const asked = all ? places : rotate(places, now);
    const play = await nextEvening(
      (next) =>
        Promise.all(
          asked.map(({ id, slug, name, banner, area, city: where }) =>
            read(`/public/venues/${id}/slots?day=${next ? nextDay(today) : today}`, (r: PublicSlots) => ({ id, slug, name, banner, area, city: where, what: stationLine(r.stations, ""), day: r.day, stands: evening(r, now, next ? "tomorrow" : "tonight") })).catch(() => null),
          ),
        ),
      tomorrow,
    );
    cacheLife(MINUTE);
    if (!play) return null;
    // Of the day's six, the ones with something free come first
    const first = [...play.places].sort((a, b) => Number(anyFree(b)) - Number(anyFree(a))).slice(0, FOUR);
    return { now, tomorrow: play.tomorrow, venues: all ? play.places : first, more: places.length > FOUR };
  } catch {
    cacheLife("seconds"); // read() has said why
    return null;
  }
}
