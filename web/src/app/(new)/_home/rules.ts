import { type BigEvent, bookAction, type EventCard, formatPrice, indiaDay, isNews, type PublicSlots, SEARCH_EVENTS, seatsLine, slotPrice, statusEvent } from "@orbit/contract";
import { byDay } from "../../(home)/byday.ts";
import { statusOf } from "../../(home)/event/[slug]/status.ts";
import { indiaDate, startsFor } from "../../(home)/slots.ts";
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
  count: number | null; // how many there are that day; null when the read didn't reach them all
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
    };
  });
}

/** The day the rail opens on: the first with anything, else today. */
export const firstDay = (days: readonly WeekDay[]) => Math.max(days.findIndex((d) => d.events.length), 0);

/** A pass's button, worded as home-hero draws it ("Book ₹999"); null when there's nothing to book or join. */
export function passAction(e: EventCard, now: number): { label: string; href: string } | null {
  const { status } = statusOf(e, now);
  // No ticket types, nothing to book (as the event page)
  if (!bookAction(status, !e.pricePaise).can || !e.tiers.length) return null;
  if (status.kind === "waitlist") return { label: "Join waitlist", href: `/event/${e.slug}` };
  return { label: e.pricePaise ? `Book ${formatPrice(e.pricePaise)}` : "Register", href: `/event/${e.slug}/book` };
}

/** The line under a pass's price or button: "4 left", else the status when it's news; null for neither. */
export function passNote(e: EventCard, now: number): string | null {
  const { status } = statusOf(e, now);
  const seats = statusEvent(e);
  if (seatsLine(seats, status)) return `${seats.left} left`;
  // The button beside it says Join waitlist, so the note says why
  if (status.kind === "waitlist") return "Sold out";
  return isNews(status) ? status.short : null;
}

/** Which of a day's passes (the ones in its stack) starts open: the second, as drawn, when it can be booked; else the
 * first that can; else the first. A waitlist isn't a booking. */
export function openPass(rows: readonly EventCard[], now: number): number {
  const books = (e: EventCard) => !!passAction(e, now)?.href.endsWith("/book");
  if (rows[1] && books(rows[1])) return 1;
  return Math.max(rows.findIndex(books), 0);
}

/** Whether the events listed are in more than one city, so rows have to name it. */
export const mixedCities = (events: readonly EventCard[]) => new Set(events.flatMap((e) => e.place?.city || [])).size > 1;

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
 * under that date in the rail). `count` stays the whole day's. */
export function saturday(days: readonly WeekDay[], now: number): WeekDay | null {
  const date = sunDay(now);
  const day = days.find((d) => d.date === date);
  return day && day.events.length >= 3 ? { ...day, events: spread(day.events) } : null;
}

export type Stretch = {
  from: string; // ISO; the block's link opens the venue at this start
  to: string;
  station: string; // the one that takes the first start
  pricePaise: number; // the lowest hour in it
  vary: boolean; // not every hour in it costs that ("from ₹900")
};

/** A venue's free evening on the slots' own day, 5 PM to midnight: every hour still ahead that some station can take,
 * run together into stretches. */
export function lanes(slots: PublicSlots, now: number): Stretch[] {
  const midnight = Date.parse(`${slots.day}T00:00:00+05:30`);
  const [opens, shuts] = [midnight + 17 * HOUR, midnight + DAY];
  const hours = slots.stations
    .flatMap((s) =>
      startsFor(s, 1)
        .filter((x) => x.free >= 1 && x.at > now && x.at >= opens && x.at + HOUR <= shuts)
        .map((x) => ({ at: x.at, station: s.id, paise: slotPrice(s, x.at, 1) })),
    )
    .sort((a, b) => a.at - b.at); // stable, so the API's first station leads at one time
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

/** A block's hours: "7 to 9 PM", "10 PM to 12 AM", "5:30 to 7 PM", "6 PM" for one hour. A phone's block is too narrow
 * for the way to midnight, so it says "From 10 PM". */
export function stretchLabel(from: string, to: string, phone = false): string {
  const [a, b] = [timeUp(from), timeUp(to)];
  if (Date.parse(to) - Date.parse(from) <= HOUR) return a;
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
