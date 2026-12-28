import { formatPrice, indiaDay, type OffPeak, type PublicSlots, type StationRow, type Week } from "@orbit/contract";
import { timeUp } from "../../../format.ts";
import { fromPrice, indiaDate, startsFor } from "../../slots.ts";

// The venue page's words and rules (WEB51), pure so venue.test.ts runs them on Node. Hours are the week's: whole, India
// time, past 24 into the next morning. Weekdays are the week's too: Sunday is 0.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const IST = 330 * 60_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const hour = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? "AM" : "PM"}`;
const midnight = (day: string) => Date.parse(`${day}T00:00:00+05:30`);
const dayNo = (now: number) => Math.floor((now + IST) / DAY); // India's days since 1 Jan 1970, a Thursday
const weekday = (d: number) => (d + 4) % 7;

/** "Open till 12 AM", "Opens at 6 AM", "Opens tomorrow at 6 AM", "Opens Sat at 6 AM", "Open 24 hours" or "Closed".
 * Openings that touch are one: a day open to midnight, then from midnight, is open past it. */
export function openLine(week: Week, now: number): string {
  const at = (now + IST) / HOUR;
  const today = dayNo(now);
  const spans: [number, number][] = [];
  for (let d = today - 1; d <= today + 8; d++) {
    const h = week[weekday(d)];
    if (!h) continue;
    const [opens, closes] = [d * 24 + h[0], d * 24 + h[1]];
    const last = spans.at(-1);
    if (last && opens <= last[1]) last[1] = closes;
    else spans.push([opens, closes]);
  }
  const next = spans.find(([, closes]) => closes > at);
  if (!next) return "Closed";
  const [opens, closes] = next;
  if (opens <= at) {
    if (closes >= at + 7 * 24) return "Open 24 hours";
    // More than a day off, the hour alone would read as today's
    return closes > at + 24 ? `Open till ${hour(closes % 24)} ${WEEKDAYS[weekday(Math.floor(closes / 24))]}` : `Open till ${hour(closes % 24)}`;
  }
  const d = Math.floor(opens / 24) - today;
  const when = d === 0 ? "" : d === 1 ? "tomorrow " : `${d >= 7 ? "next " : ""}${WEEKDAYS[weekday(today + d)]} `;
  return `Opens ${when}at ${hour(opens % 24)}`;
}

type Said = { value: string; label?: string };

/** The hours fact: every day's when all seven match, else today's (last night's while it still runs after midnight). */
export function hoursFact(week: Week, now: number): Said {
  const today = dayNo(now);
  const last = week[weekday(today - 1)];
  const h = week[weekday(last && (now + IST) / HOUR < (today - 1) * 24 + last[1] ? today - 1 : today)];
  const which = h && week.every((x) => x && x[0] === h[0] && x[1] === h[1]) ? "every day" : "today";
  if (!h) return { value: "Closed", label: which };
  return h[1] - h[0] === 24 ? { value: "24 hours", label: which } : { value: hour(h[0]), label: `to ${hour(h[1])}, ${which}` };
}

/** The price fact: "₹900" over "to ₹1,200 an hour", off-peak counted; null with no stations. */
export function priceFact(stations: StationRow[]): Said | null {
  const lo = fromPrice(stations);
  if (lo === null) return null;
  const hi = Math.max(...stations.map((s) => s.pricePaise));
  return { value: formatPrice(lo), label: hi > lo ? `to ${formatPrice(hi)} an hour` : lo ? "an hour" : undefined };
}

/** A unit's plural: "pitches", "boxes", "PCs", "bays"; null when it isn't an English-looking word to add an s to. */
export function plural(unit: string): string | null {
  if (!/^[\p{Script=Latin}\p{N}\p{P}\p{Zs}]*[\p{Script=Latin}\p{N}]$/u.test(unit)) return null;
  if (/(?:ss|x|z|ch|sh)$/i.test(unit)) return `${unit}es`;
  if (/s$/i.test(unit)) return unit;
  return /[^aeiou\W\d]y$/i.test(unit) ? `${unit.slice(0, -1)}ies` : `${unit}s`;
}

/** "1 pitch", "2 pitches", or "2 × unit" where there's no plural. */
export function units(unit: string, n: number): string {
  if (n === 1) return `1 ${unit}`;
  const many = plural(unit);
  return many ? `${n} ${many}` : `${n} × ${unit}`;
}

/** "₹900 before 4 PM on weekdays"; "₹900 from 10 AM to 4 PM" when it starts after opening on a day it runs, or the hours
 * aren't known. */
export function offPeakLine(o: OffPeak, week?: Week): string {
  const days = (week ?? []).filter((h, i) => h && (!o.weekdays || (i > 0 && i < 6)));
  const early = o.from === 0 || (!!week && days.every((h) => o.from <= h![0]));
  const on = o.weekdays ? " on weekdays" : "";
  if (early && o.to === 24 && on) return `${formatPrice(o.pricePaise)}${on}`;
  return `${formatPrice(o.pricePaise)} ${early ? "before" : `from ${hour(o.from)} to`} ${hour(o.to)}${on}`;
}

const date = (day: string) => indiaDay(`${day}T00:00:00+05:30`);

/** The 14 days that can be booked, from the API's first. Today is India's date, not the first place: after midnight a café
 * still open from yesterday has yesterday first. */
export function railDays(first: string, now: number) {
  return Array.from({ length: 14 }, (_, i) => {
    const day = new Date(Date.parse(`${first}T00:00:00Z`) + i * DAY).toISOString().slice(0, 10);
    const [wd, n] = date(day).split(" ");
    const today = day === indiaDate(now);
    return { day, n: n!, label: today ? "Today" : wd!, name: today ? `Today, ${date(day)}` : date(day) };
  });
}

type Station = PublicSlots["stations"][number];

/** startsFor, without what the clock has passed since the API answered. */
export const ahead = (st: Station, hours: number, now: number) => startsFor(st, hours).filter((s) => s.at >= now);

/** Why a start is off for `count`: "Full", "2 free", or null when it can be picked. */
export const offWhy = (free: number, count: number) => (free >= count ? null : free === 0 ? "Full" : `${free} free`);

/** What's picked. `start` is ms into its day, so a new day keeps the same time. */
export type Picks = { station: string; hours: number; count: number; start: number | null };

/** The start picked, on this day; null when none is, or it can't be booked any more. */
export function pickedStart(p: Picks, slots: PublicSlots, now: number) {
  const st = slots.stations.find((s) => s.id === p.station);
  if (!st || p.start === null) return null;
  return ahead(st, p.hours, now).find((s) => s.at === midnight(slots.day) + p.start! && s.free >= p.count) ?? null;
}
export const startOf = (slots: PublicSlots, at: number) => at - midnight(slots.day);

/** The picks as this day allows them: a station it has, no more than there are, and the start only while it can still be
 * booked. */
export function settle(p: Picks, slots: PublicSlots, now: number): Picks {
  const st = slots.stations.find((s) => s.id === p.station) ?? slots.stations[0]!;
  const next = { ...p, station: st.id, count: st.whole ? 1 : Math.min(p.count, st.count) };
  return pickedStart(next, slots, now) ? next : { ...next, start: null };
}

const hoursOf = (n: number) => `${n} hour${n === 1 ? "" : "s"}`;

/** What stands where the starts were, when there's none to pick for these hours that day; null when there is, or only the
 * count is too high. */
export function noStarts(slots: PublicSlots, st: Station, hours: number, now: number): { title: string; line: string } | null {
  const on = slots.day === indiaDate(now) ? "today" : `on ${date(slots.day)}`;
  const another = "Pick another day.";
  if (!slots.opening) return { title: `Closed ${on}`, line: another };
  const one = ahead(st, 1, now);
  if (!one.length) return { title: `Nothing left to book ${on}.`, line: another };
  const starts = ahead(st, hours, now);
  if (starts.some((s) => s.free > 0)) return null;
  const line = hours > 1 && one.some((s) => s.free > 0) ? "Try 1 hour or another day." : another;
  return { title: `${starts.length ? "Full" : "Nothing left"} for ${hoursOf(hours)} ${on}`, line };
}

/** "Sat 19 Dec · 8 to 10 PM", "Today · 9 to 11 PM · 3 PCs". The day is the start's own, so 1 AM in Saturday's opening is
 * Sunday's. */
export function whenLine(at: number, hours: number, now: number, counted?: string): string {
  const [from, to] = [at, at + hours * HOUR].map((t) => timeUp(new Date(t).toISOString()));
  const start = from!.slice(-2) === to!.slice(-2) ? from!.slice(0, -3) : from;
  const d = indiaDate(at);
  return [d === indiaDate(now) ? "Today" : date(d), `${start} to ${to}`, counted].filter(Boolean).join(" · ");
}
