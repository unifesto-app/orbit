import { type EventCard, formatPrice, HOST_KINDS, indiaDay, isNews, type PublicHost, repeatLabel } from "@orbit/contract";
import { statusOf } from "../../(home)/event/[slug]/status.ts";
import { timeUp } from "../../format.ts";
import { dayOf } from "../_event/rules.ts";
import { onSale, passNote, passPrice, placeLine } from "../_home/rules.ts";

// The host and performer pages' rules (docs/design/website/hosts/, README "Rules for the host page" and "for the performer
// page"), pure so host-rules.test.ts runs them on Node. Every day and hour is India's, and `now` is always passed in.

const DAY = 86_400_000;
const IST = 330 * 60_000;
const count = (n: number) => n.toLocaleString("en-IN");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What a host is and where: "Comedy group in Hyderabad", "In Hyderabad" for a kind with no name of its own, and "College
 * club of" for one that's part of another, whose name follows as a link. */
export function kindLine(h: Pick<PublicHost, "kind" | "city" | "parent">): string {
  const kind = h.kind === "other" ? null : HOST_KINDS[h.kind];
  if (h.parent) return `${kind ?? "Part"} of`;
  return kind ? `${kind} in ${h.city}` : `In ${h.city}`;
}

/** "3,240 followers, loved by 1,106", "Loved by 962", or null. Both are null under 10 (the API's). */
export function countsLine(followers: number | null, loves: number | null | undefined): string | null {
  const all = [followers !== null && `${count(followers)} followers`, loves && `loved by ${count(loves)}`].filter(Boolean).join(", ");
  return all ? upper(all) : null;
}

/** How big a name is set, 0 the biggest: by its length, and by its longest word, which has to fit a line. */
export function nameSize(name: string): { "data-size": number; "data-phone": number } {
  const all = [...name].length;
  const word = Math.max(...name.split(/[\s-]+/).map((w) => [...w].length));
  const size = (big: number, mid: number) => (all <= 22 && word <= big ? 0 : all <= 44 && word <= mid ? 1 : 2);
  return { "data-size": size(15, 22), "data-phone": size(10, 15) };
}

/** What a night costs, or why there's none to have, in the words of status.ts. `quiet`: said in the softer ink. `note`
 * stands beside a price: how fast it's going, and its age. */
export type Price = { says: string | null; quiet: boolean; note: string | null };

export function priceOf(e: EventCard, now: number): Price {
  const age = e.minAge === 21 ? "21+" : null;
  // Once it's on, its status says only that. What's left to book is what it would say a moment before
  const ahead = { ...e, startsAt: new Date(Math.max(Date.parse(e.startsAt), now + 1)).toISOString() };
  const { status } = statusOf(ahead, now);
  if (e.tiers.length && (status.kind === "waitlist" || !onSale(e, now).length)) {
    const says = status.kind === "waitlist" ? status.short : passNote(ahead, now);
    return { says, quiet: !!says && /^Sold out$|closed$/.test(says), note: age };
  }
  return { says: e.tiers.length ? formatPrice(passPrice(e, now)) : null, quiet: false, note: [isNews(status) && status.short, age].filter(Boolean).join(", ") || null };
}

const every = (e: EventCard) => e.series && repeatLabel(e.series.every, e.startsAt);

/** A night of the host's: when, where and what it costs. `far`: the whole of when in one, "Tue 5 Jan, 6 PM". */
export function nightOf(e: EventCard, now: number, mixed: boolean) {
  const day = dayOf(e, now);
  const on = day.moment === "onNow";
  const place = placeLine(e, mixed);
  const where = place === "Online" ? place : [place.venue, place.second?.text].filter(Boolean).join(", ");
  return { label: day.word, res: day.res, on, time: day.time, far: on || day.res ? null : `${day.word}, ${day.time}`, where: [every(e), where].filter(Boolean).join(", "), price: priceOf(e, now) };
}

/** "Next: tonight, 9 PM", "On now, till 11 PM": the bar's second line. */
export function nextLine(e: EventCard, now: number): string {
  const day = dayOf(e, now);
  return day.moment === "onNow" ? `${day.word}, ${day.time}` : `Next: ${day.word}, ${day.time}`;
}

const MONTH = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", month: "long" });
const yearOf = (at: number) => new Date(at + IST).getUTCFullYear();

/** All the dates, by month in order: "January", or "January 2028" once that could be taken for a nearer one. */
export function byMonth(events: readonly EventCard[], now: number): { month: string; nights: EventCard[] }[] {
  const out: { key: string; month: string; nights: EventCard[] }[] = [];
  for (const e of events) {
    const at = Date.parse(e.startsAt);
    const key = `${MONTH.format(at)} ${yearOf(at)}`;
    if (out.at(-1)?.key !== key) out.push({ key, month: at - now > 300 * DAY ? key : MONTH.format(at), nights: [] });
    out.at(-1)!.nights.push(e);
  }
  return out.map(({ month, nights }) => ({ month, nights }));
}

/** A row of All dates: "Fri 1", "Every Friday, 8 PM, The Courtyard". The month is over it, and the area on its page. */
export function dateRow(e: EventCard, now: number, mixed: boolean) {
  const place = placeLine(e, mixed);
  const where = place === "Online" ? place : [place.venue, mixed && place.second?.text].filter(Boolean).join(", ");
  return { day: indiaDay(e.startsAt).split(" ").slice(0, 2).join(" "), line: [every(e), timeUp(e.startsAt), where].filter(Boolean).join(", "), price: priceOf(e, now) };
}

/** A past event's day: "Sat 12 Dec", or "12 Dec" with `bare`; its year too once it's over six months old. */
export function pastDay(at: string, now: number, bare = false): string {
  const day = bare ? indiaDay(at).split(" ").slice(1).join(" ") : indiaDay(at);
  return now - Date.parse(at) > 183 * DAY ? `${day} ${yearOf(Date.parse(at))}` : day;
}

/** When something here next changes: a start, an end, a ticket going on sale or off it, and the day's words at midnight. */
export function nextChange(events: readonly EventCard[], now: number): number {
  const midnight = (Math.floor((now + IST) / DAY) + 1) * DAY - IST;
  const at = events.flatMap((e) => [e.startsAt, e.endsAt, ...e.tiers.flatMap((t) => [t.salesStartAt, t.salesEndAt])]).flatMap((x) => (x ? Date.parse(x) : []));
  return Math.min(midnight, ...at.filter((x) => x > now));
}

/** Their words, a paragraph each. `long`: too many to stand large, so they're set small and cut. */
export function wordsOf(text: string | null): { all: string[]; long: boolean } {
  const all = text?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  return { all, long: (all[0]?.length ?? 0) > 200 || all.join("").length > 500 };
}

// ---------- The performer's bill ----------

const weekday = (e: EventCard) => indiaDay(e.startsAt).split(" ")[0];

// Which show a date is of. An API from before `series.id` is read by its words: the same host, title, weekday and hour. Not
// the day of the month: a show on the 31st is on the 28th in February.
function showOf(e: EventCard): string {
  if (!e.series) return e.id;
  const day = e.series.every === "week" ? weekday(e) : "";
  return e.series.id ?? [e.host.id, e.title.toLowerCase(), e.series.every, day, timeUp(e.startsAt)].join("|");
}

/** Each show once, at its next date, with how many of its dates they're on, a weekly one's on that weekday only: a date
 * moved to another says nothing of every week. In the order given, soonest first. */
export function billOf(events: readonly EventCard[]): { e: EventCard; dates: number }[] {
  const shows = new Map<string, { e: EventCard; dates: number }>();
  for (const e of events) {
    const show = shows.get(showOf(e));
    if (show) show.dates += e.series!.every === "month" || weekday(e) === weekday(show.e) ? 1 : 0;
    else shows.set(showOf(e), { e, dates: 1 });
  }
  return [...shows.values()];
}

/** The bill's rows. A row leaves out the area and the host the row above has just said, and says "Every Friday" only when
 * they're on two or more of its dates: on one, it would say they play every week (owner, 2 Jan 2027). */
export function rowsOf(bill: readonly { e: EventCard; dates: number }[], now: number, mixed: boolean) {
  return bill.map(({ e, dates }, i) => {
    const day = dayOf(e, now);
    const above = bill[i - 1]?.e;
    const place = placeLine(e, mixed);
    const before = above && placeLine(above, mixed);
    const area = place !== "Online" && place.second?.text;
    const said = before && before !== "Online" && before.second?.text === area;
    const where = place === "Online" ? place : [place.venue, !said && area].filter(Boolean).join(", ");
    const host = above?.host.id === e.host.id ? null : `With ${e.host.name}`;
    const line = [`${upper(day.time)}, ${where}`, host, dates > 1 && every(e)].filter(Boolean).join(". ");
    return { e, label: day.word, res: day.res, line, price: priceOf(e, now) };
  });
}
