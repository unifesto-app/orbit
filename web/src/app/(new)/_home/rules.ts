import { type BigEvent, bookAction, type EventCard, formatPrice, indiaDay, isNews, type PublicSlots, SEARCH_EVENTS, seatsLine, slotPrice, statusEvent, type TierCard } from "@orbit/contract";
import { under21 } from "../../(home)/age.ts";
import { byDay } from "../../(home)/byday.ts";
import { statusOf } from "../../(home)/event/[slug]/status.ts";
import { indiaDate, nextDay, startsFor } from "../../(home)/slots.ts";
import { timeUp } from "../../format.ts";

// The new Home's rules (docs/design/website/home-plan.md), pure so home-rules.test.ts runs them on Node. Every day and
// hour is India's, whatever the machine's clock.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 330 * 60_000;
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long" });

/** "today" until 5 PM, then "tonight". */
export const dayWord = (now: number): "today" | "tonight" => (new Date(now + IST).getUTCHours() < 17 ? "today" : "tonight");

export type WeekDay = {
  date: string; // "2027-01-02"
  label: string; // the rail's: "tonight" or "today", "tomorrow", "Sat 2"
  long: string; // in a sentence: "tonight" or "today", "tomorrow", "Saturday"
  weekday: string; // "Saturday", even when it's today or tomorrow
  events: EventCard[]; // all of them, soonest first
  count: number | null; // how many there are that day; null when it can't be known
  whole: boolean; // read to its end, or to the 50 one read holds; false when the week's read stopped before or in it
};

/** Seven days from today. The read stops at the 50 soonest, so when more match, the last day it reached and the days
 * after it have no count to show. `total` is absent from older APIs: a full 50 is then taken as cut. */
export function week(events: readonly EventCard[], total: number | undefined, now: number): WeekDay[] {
  const cut = total === undefined ? events.length >= SEARCH_EVENTS : total > events.length;
  const last = events.length ? indiaDate(Math.max(...events.map((e) => Date.parse(e.startsAt)))) : "";
  return byDay(events, now, Infinity).map((d, i) => {
    const at = Date.parse(d.at);
    const date = indiaDate(at);
    const weekday = WEEKDAY.format(at);
    const near = i === 0 ? dayWord(now) : i === 1 ? "tomorrow" : null;
    return {
      date,
      label: near ?? indiaDay(d.at).split(" ").slice(0, 2).join(" "),
      long: near ?? weekday,
      weekday,
      events: d.events,
      count: cut && date >= last ? null : d.events.length,
      whole: !(cut && date >= last),
    };
  });
}

/** A day past the week's 50, from a read of that day alone. An API from before `day` ignores it and sends whatever is
 * coming up: then the day stays as it was, with no count. */
export function wholeDay(d: WeekDay, events: readonly EventCard[], now: number): WeekDay {
  const on = (e: EventCard) => indiaDate(Date.parse(e.startsAt));
  const today = d.date === indiaDate(now);
  if (events.some((e) => (today ? on(e) > d.date : on(e) !== d.date))) return d;
  const inOrder = [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  return { ...d, events: inOrder, count: events.length < SEARCH_EVENTS ? events.length : null, whole: true };
}

export type WeekRead = { events?: EventCard[]; total?: number };

/** The week in one read while it's 50 events or fewer. Past that, each day the read didn't finish gets its own, so the
 * rail's numbers and Saturday stay right; one that fails leaves its day as it was. */
export async function readWeek(read: (query: string) => Promise<WeekRead>, now: number): Promise<WeekDay[]> {
  const r = await read("when=week");
  const days = week(r.events ?? [], r.total, now);
  return Promise.all(days.map((d) => (d.whole ? d : read(`day=${d.date}`).then((x) => wholeDay(d, x.events ?? [], now)).catch(() => d))));
}

/** The day the rail opens on: the first with anything, else today. */
export const firstDay = (days: readonly WeekDay[]) => Math.max(days.findIndex((d) => d.events.length), 0);

const opens = (t: TierCard, now: number) => !!t.salesStartAt && Date.parse(t.salesStartAt) > now;
const seated = (t: TierCard) => t.left === null || t.left > 0;
/** The ticket types someone can book now, as the book page and the API have it. The event's status alone can't say: once
 * it's on, that hides sold out and closed. */
export const onSale = (e: EventCard, now: number) => e.tiers.filter((t) => seated(t) && !opens(t, now) && !(t.salesEndAt && Date.parse(t.salesEndAt) <= now));

/** What a pass costs: the cheapest ticket still on sale, so its button never names a price nobody can get; with none on
 * sale, the cheapest. */
export function passPrice(e: EventCard, now: number): number {
  const on = onSale(e, now);
  return on.length ? Math.min(...on.map((t) => t.pricePaise)) : (e.pricePaise ?? 0);
}

/** A pass's button, worded as home-hero draws it ("Book ₹999"); null when there's nothing to book or join. */
export function passAction(e: EventCard, now: number): { kind: "book" | "waitlist"; label: string; href: string } | null {
  const { status } = statusOf(e, now);
  const price = passPrice(e, now);
  if (!bookAction(status, !price).can) return null;
  if (status.kind === "waitlist") return { kind: "waitlist", label: "Join waitlist", href: `/event/${e.slug}` };
  if (!onSale(e, now).length) return null;
  return { kind: "book", label: price ? `Book ${formatPrice(price)}` : "Register", href: `/event/${e.slug}/book` };
}

const SELLING: readonly string[] = ["open", "justAnnounced", "fillingFast", "almostFull"];

/** The line under a pass's price or button: "4 left", else the status when it's news; null for neither. */
export function passNote(e: EventCard, now: number): string | null {
  const { status } = statusOf(e, now);
  // The button beside it says Join waitlist, so the note says why
  if (status.kind === "waitlist") return "Sold out";
  const on = onSale(e, now);
  if (e.tiers.length && !on.length && SELLING.includes(status.kind)) {
    // One type sold out or closed and another yet to open reads as open to the status
    const next = e.tiers.filter((t) => seated(t) && opens(t, now)).map((t) => Date.parse(t.salesStartAt!));
    return next.length ? `Opens ${indiaDay(new Date(Math.min(...next)).toISOString())}` : e.pricePaise ? "Booking closed" : "Registration closed";
  }
  const left = on.every((t) => t.left !== null) ? on.reduce((n, t) => n + t.left!, 0) : undefined;
  if (on.length && seatsLine({ ...statusEvent(e), left }, status)) return `${left} left`;
  return isNews(status) ? status.short : null;
}

/** Which of a day's passes (the ones in its stack) starts open: the second, as drawn, when it can be booked; else the
 * first that can; else the first. A waitlist isn't a booking. */
export function openPass(rows: readonly EventCard[], now: number): number {
  const books = (e: EventCard) => passAction(e, now)?.kind === "book";
  if (rows[1] && books(rows[1])) return 1;
  return Math.max(rows.findIndex(books), 0);
}

/** Whether what's listed is in more than one city, so rows have to name it: events, and Play's venues. */
export const mixedCities = (events: readonly Pick<EventCard, "place">[], venues: readonly { city: string | null }[] = []) =>
  new Set([...events.map((e) => e.place?.city), ...venues.map((v) => v.city)].filter(Boolean)).size > 1;

export type PlaceLine = { venue: string; second: { text: string; kind: "area" | "city" } | null } | "Online";

/** "Clay Corner Studio, Banjara Hills": the area while everything is in one city, then the city. Every fact once, so a
 * second part that only repeats the venue is left off. */
export function placeLine(e: Pick<EventCard, "place">, mixed: boolean): PlaceLine {
  // A published event has a place or is online
  if (!e.place) return "Online";
  const kind = mixed ? "city" : "area";
  const { venue } = e.place;
  const text = e.place[kind];
  return { venue, second: text && text.toLowerCase() !== venue.toLowerCase() ? { text, kind } : null };
}

/** The Saturday section's date: the coming Saturday; on a Saturday, Sunday; on a Sunday, six days on. */
export function sunDay(now: number): string {
  const weekday = new Date(now + IST).getUTCDay(); // 0 Sunday … 6 Saturday
  return indiaDate(now + (weekday === 6 ? 1 : 6 - weekday) * DAY);
}

/** k of the day's events, evenly through it by time, the first and last among them; the whole day when it's that short. */
export function spread<T extends Pick<EventCard, "startsAt">>(events: readonly T[], k = 5): T[] {
  const inOrder = [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  if (inOrder.length <= k) return inOrder;
  return Array.from({ length: k }, (_, i) => inOrder[Math.round((i * (inOrder.length - 1)) / (k - 1))]!);
}

/** The Saturday section: its day with the bands picked, five at most. Under three, there's no section (they're still
 * under that date in the rail). `count` stays the whole day's. A day only partly read has none either: its first hours
 * would pass for the whole day. */
export function saturday(days: readonly WeekDay[], now: number): WeekDay | null {
  const date = sunDay(now);
  const day = days.find((d) => d.date === date);
  return day && day.whole && day.events.length >= 3 ? { ...day, events: spread(day.events) } : null;
}

/** The days as someone under 21 sees them: no 21+ events, in the lists or the counts. */
export const daysUnder21 = (days: readonly WeekDay[]): WeekDay[] =>
  days.map((d) => {
    const events = under21(d.events);
    return events.length === d.events.length ? d : { ...d, events, count: d.count === null ? null : events.length };
  });

/** Marks a title in a script that stands taller than Inverter (Hindi, Telugu, Urdu and their like), so its lines get the
 * room (new.css). */
export const tall = (text: string): { "data-tall"?: "" } => (/[\u0600-\u06ff\u0900-\u0dff]/.test(text) ? { "data-tall": "" } : {});

export type Stretch = {
  from: string; // ISO; the block's link opens the venue at this start
  to: string;
  station: string; // the one that takes the first start
  pricePaise: number; // the lowest hour in it
  vary: boolean; // not every hour in it costs that ("from ₹900")
};

/** A venue's free evening on the slots' own day, 5 PM to midnight: every hour still ahead that some station can take,
 * run together into stretches. Where two can take one hour it's the API's first, whose price is the one shown, as it's the
 * one the link opens. */
export function lanes(slots: PublicSlots, now: number): Stretch[] {
  const midnight = Date.parse(`${slots.day}T00:00:00+05:30`);
  const [opens, shuts] = [midnight + 17 * HOUR, midnight + DAY];
  const hours = slots.stations
    .flatMap((s) =>
      startsFor(s, 1)
        .filter((x) => x.free >= 1 && x.at > now && x.at >= opens && x.at + HOUR <= shuts)
        .map((x) => ({ at: x.at, station: s.id, paise: slotPrice(s, x.at, 1) })),
    )
    .sort((a, b) => a.at - b.at) // stable, so the API's first station leads at one time
    .filter((h, i, all) => h.at !== all[i - 1]?.at);
  const out: { from: number; to: number; station: string; pricePaise: number; vary: boolean }[] = [];
  for (const h of hours) {
    const last = out.at(-1);
    if (last && h.at <= last.to) {
      last.to = h.at + HOUR;
      last.vary ||= h.paise !== last.pricePaise;
      last.pricePaise = Math.min(last.pricePaise, h.paise);
    } else out.push({ from: h.at, to: h.at + HOUR, station: h.station, pricePaise: h.paise, vary: false });
  }
  return out.map((s) => ({ ...s, from: new Date(s.from).toISOString(), to: new Date(s.to).toISOString() }));
}

/** Play by the hour's evening: up to four venues with an hour free tonight, in the order read; with none, tomorrow's.
 * `read` gets every venue's for a day, null for one that failed. All failing is a failed read, never a full night. */
export async function evening<V extends { stretches: Stretch[] }>(read: (day: string) => Promise<(V | null)[]>, now: number): Promise<{ tomorrow: boolean; venues: V[] }> {
  const on = async (day: string) => {
    const all = await read(day);
    const got = all.filter((v) => v !== null);
    if (all.length && !got.length) throw new Error(`No venue's slots could be read for ${day}`);
    return got.filter((v) => v.stretches.length).slice(0, 4);
  };
  const today = indiaDate(now);
  const tonight = await on(today);
  if (tonight.length) return { tomorrow: false, venues: tonight };
  const venues = await on(nextDay(today));
  return { tomorrow: venues.length > 0, venues };
}

/** A block's hours: "7 to 9 PM", "10 PM to 12 AM", "5:30 to 7 PM", "6 PM" for one hour. A phone's block is too narrow
 * for the way to midnight, so it says "From 10 PM". */
export function stretchLabel(from: string, to: string, phone = false): string {
  const [a, b] = [timeUp(from), timeUp(to)];
  // An hour's block on a phone has no room for "10:30 PM"; its lane is an evening's
  if (Date.parse(to) - Date.parse(from) <= HOUR) return phone && a.includes(":") ? a.slice(0, -3) : a;
  if (phone && b === "12 AM") return `From ${a}`;
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`;
}

/** Big ones coming up: the three with the most taken, then in date order. */
export const bigOrder = (events: readonly BigEvent[]) =>
  [...events]
    .sort((a, b) => b.taken - a.taken)
    .slice(0, 3)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

/** "Tonight 10 PM" ("Today" before 5 PM), "Tomorrow 8 PM", "Sat 9 PM"; "On now" once started. A week or more off, the
 * weekday alone would read as this week's, so it's the date: "Sat 16 Jan". */
export function whenShort(at: string, now: number): string {
  const start = Date.parse(at);
  if (start <= now) return "On now";
  const days = (Date.parse(indiaDate(start)) - Date.parse(indiaDate(now))) / DAY;
  if (days >= 7) return indiaDay(at);
  const word = days === 0 ? dayWord(now) : days === 1 ? "tomorrow" : indiaDay(at).split(" ")[0]!;
  return `${word[0]!.toUpperCase()}${word.slice(1)} ${timeUp(at)}`;
}
