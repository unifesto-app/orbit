import { type ApiError, formatPrice, indiaDay, type OffPeak, type PublicSlots, type StationRow, type Week } from "@orbit/contract";
import { curly, twoLines } from "../../../(flow)/login/words.ts";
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
export const startOf = (slots: Pick<PublicSlots, "day">, at: number) => at - midnight(slots.day);

// The pick in the page's address, so signing in, a reload and Home's times (WEB55) open it picked:
// ?s=<station>&d=<the opening's day>&t=<minutes past that day's India midnight, past 1440 after it>&h=<hours>&n=<how many>.
export const MAX_HOURS = 4;
const KEYS = ["s", "d", "t", "h", "n"] as const;

/** A pick as its query, "?s=…"; "" with no start picked. */
export const pickQuery = (p: Picks, day: string) =>
  p.start === null ? "" : `?${new URLSearchParams({ s: p.station, d: day, t: String(p.start / 60_000), h: String(p.hours), n: String(p.count) })}`;

/** A venue's page with this start picked, for one hour and one: Home's times. `day` is the opening it's in. */
export const startHref = (slug: string, day: string, { at, station }: { at: string; station: string }) =>
  `/h/${slug}${pickQuery({ station, hours: 1, count: 1, start: startOf({ day }, Date.parse(at)) }, day)}`;

/** The pick an address carries, or null when any of it is missing or not as pickQuery writes it. */
export function pickOf(q: { get(key: string): string | null }): { day: string; picks: Picks } | null {
  const [s, day, ...rest] = KEYS.map((k) => q.get(k) ?? "") as [string, string, ...string[]];
  const [t, h, n] = rest.map((x) => (/^\d{1,4}$/.test(x) ? Number(x) : NaN)) as [number, number, number];
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day) return null; // 31 Feb
  if (!(t >= 0 && t <= 2880 && h >= 1 && h <= MAX_HOURS && n >= 1 && n <= 100)) return null;
  return { day, picks: { station: s, hours: h, count: n, start: t * 60_000 } };
}

/** An address's query with this pick in place of its own, and anything else in it (a link's utm_ tags) kept. */
export function withPick(search: string, pick: string): string {
  const q = new URLSearchParams(search);
  for (const k of KEYS) q.delete(k);
  for (const [k, v] of new URLSearchParams(pick)) q.append(k, v);
  return q.size ? `?${q}` : "";
}

/** Why a slot wasn't held (or booked): `full`, pick another start; `closed`, the venue takes none now; `again`, the page
 * was out of date; `kept`, nothing's wrong with the pick. */
export type Refusal = { no: "full" | "closed" | "again" | "kept"; title: string; line?: string };
export const UNREACHED: Refusal = { no: "kept", title: "Can’t reach Orbit right now", line: "Try again in a minute." };
export const GONE: Refusal = { no: "full", title: "That time is no longer free", line: "Pick another start." }; // an address's pick

/** What the API's refusal means here, in its own words but for the ones the boards write. "tooMany" is two things: 409,
 * more than the venue has; 429, too many holds this hour. So the status decides. "payOpen" (API38) is about their last
 * payment here, not this pick, so the pick stays to try again. */
export function refusal(status: number, e: ApiError): Refusal {
  if (status === 0) return UNREACHED;
  if (status === 409 && e.error === "full") return { no: "full", title: "That time just filled up" };
  if (status === 409 && e.error === "hostClosed") return { no: "closed", title: "Not taking bookings right now" };
  const [title, line] = twoLines(curly(e.message));
  return { no: status === 400 || status === 404 || (status === 409 && e.error !== "payOpen") ? "again" : "kept", title, line };
}

/** The picks as this day allows them: a station it has, no more than there are, and the start only while it can still be
 * booked, never on a station they didn't pick. */
export function settle(p: Picks, slots: PublicSlots, now: number): Picks {
  const st = slots.stations.find((s) => s.id === p.station) ?? slots.stations[0]!;
  const next = { ...p, station: st.id, count: st.whole ? 1 : Math.min(p.count, st.count) };
  return st.id === p.station && pickedStart(next, slots, now) ? next : { ...next, start: null };
}

/** Whether an address's pick can't be booked any more, by a fresh read: of its day, or of another when its own isn't one
 * that can be booked. */
export const isGone = (p: { day: string; picks: Picks }, slots: PublicSlots, now: number) => slots.day !== p.day || settle(p.picks, slots, now).start === null;

/** Whether two picks want the same station over some of the same hours. */
export const overlap = (a: { day: string; picks: Picks }, b: { day: string; picks: Picks }) => {
  const [x, y] = [a, b].map(({ day, picks: p }) => ({ s: p.station, from: midnight(day) + p.start!, to: midnight(day) + p.start! + p.hours * HOUR }));
  return x!.s === y!.s && x!.from < y!.to && y!.from < x!.to;
};

export const hoursOf = (n: number) => `${n} hour${n === 1 ? "" : "s"}`;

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
