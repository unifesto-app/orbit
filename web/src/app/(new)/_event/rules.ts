import { cutoffAt, type EventCard, formatPrice, indiaDay, type PublicEvent, repeatLabel, seatsLine, statusEvent, type TierCard, untilWords } from "@orbit/contract";
import { statusOf } from "../../(home)/event/[slug]/status.ts";
import { days, initials, languageOf, runtime, timeUp } from "../../format.ts";
import { dayWord, onSale, passPrice } from "../_home/rules.ts";

// The Event page's rules (docs/design/website/event/, README "Rules for the Event page"), pure so event-rules.test.ts
// runs them on Node. Every day and hour is India's, and `now` is always passed in.

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const IST = 330 * MINUTE;
const WEEKDAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long" });

/** India's days, counted. */
export const dayNo = (at: number) => Math.floor((at + IST) / DAY);
const hourOf = (at: number) => new Date(at + IST).getUTCHours();

type Ends = Pick<EventCard, "endsAt">;
// An end at 12 AM is the midnight that closes the day before, not the start of the next.
const atMidnight = (e: Ends) => (Date.parse(e.endsAt) + IST) % DAY === 0;
export const lastMoment = (e: Ends) => new Date(Date.parse(e.endsAt) - (atMidnight(e) ? 1 : 0)).toISOString();
/** "10 PM", or "midnight". */
export const endTime = (e: Ends) => (atMidnight(e) ? "midnight" : timeUp(e.endsAt));
/** Which night a moment is in: one runs to 6 the next morning. */
const nightNo = (at: number) => dayNo(at - 6 * HOUR);
/** Whether it ends on the day of `from`, or in that night's small hours. */
export const sameNight = (e: Ends, from: number) => {
  const last = Date.parse(lastMoment(e));
  return dayNo(last) === dayNo(from) || nightNo(last) === nightNo(from);
};
/** "10 PM", "9 PM on Sunday", "Mon 25 Jan": the end, as seen from the moment `from`. */
export function endWords(e: Ends, from: number): string {
  if (sameNight(e, from)) return endTime(e);
  const last = lastMoment(e);
  return dayNo(Date.parse(last)) - dayNo(from) === 1 ? `${endTime(e)} on ${WEEKDAY.format(Date.parse(last))}` : indiaDay(last);
}

/** "today" or "tonight" (by the event's own hour), "tomorrow", else "Sat 2 Jan". */
export function wordFor(at: string, now: number): { word: string; near: boolean } {
  const start = Date.parse(at);
  const away = dayNo(start) - dayNo(now);
  if (away === 0) return { word: dayWord(start), near: true };
  return away === 1 ? { word: "tomorrow", near: true } : { word: indiaDay(at), near: false };
}

export type Moment = "ahead" | "onNow" | "ended" | "cancelled";

function momentOf(e: EventCard, now: number): Moment {
  const { kind } = statusOf(e, now).status;
  return kind === "cancelled" || kind === "ended" || kind === "onNow" ? kind : "ahead";
}

// The biggest thing on the page. `res`: the word is one of today, tonight, tomorrow, drawn in Resolution and lower case.
export type Day = { moment: Moment; word: string; res: boolean; time: string; note: string };

export function dayOf(e: EventCard, now: number): Day {
  const moment = momentOf(e, now);
  const start = Date.parse(e.startsAt);
  const { word, near } = wordFor(e.startsAt, now);
  switch (moment) {
    case "cancelled":
      return { moment, word: "Cancelled", res: false, time: `It was ${word}`, note: `At ${timeUp(e.startsAt)}` };
    case "ended": {
      const one = sameNight(e, start);
      return { moment, word: "Ended", res: false, time: one ? indiaDay(e.startsAt) : days(e.startsAt, lastMoment(e)), note: one ? `${timeUp(e.startsAt)} to ${endTime(e)}` : "" };
    }
    case "onNow": {
      const ago = dayNo(now) - dayNo(start);
      const since = ago === 0 || (ago === 1 && hourOf(now) < 6) ? timeUp(e.startsAt) : indiaDay(e.startsAt);
      return { moment, word: "On now", res: false, time: `till ${endWords(e, now)}`, note: `Since ${since}` };
    }
    default: {
      const left = start - now;
      const mins = Math.ceil(left / MINUTE);
      const soon = left > HOUR ? "" : `, starts in ${mins === 60 ? "1 hour" : `${mins} ${mins === 1 ? "minute" : "minutes"}`}`;
      return { moment, word, res: near, time: timeUp(e.startsAt), note: `to ${endWords(e, start)}${soon}` };
    }
  }
}

/** A series' other dates to come. The API sends them from the change that added them on; before it, none. */
const datesOf = (e: PublicEvent): EventCard[] => (e as PublicEvent & { dates?: EventCard[] }).dates ?? [];

// A line on the ticket or under About: the fact over its label. `moves`: a phone shows it under About. `age`: the 18+ or
// 21+ line, which the screen can hide from someone too young.
export type Fact = { value: string; label: string; moves: boolean; age?: true };

const teamWords = (t: TierCard) => t.team && `${t.team.min === t.team.max ? t.team.min : `${t.team.min} to ${t.team.max}`} people`;

// The ticket's middle column takes the first two; the page shows the rest under About.
export function factsOf(e: PublicEvent, now: number): { ticket: Fact[]; about: Fact[] } {
  const moment = momentOf(e, now);
  const over = moment === "ended" || moment === "cancelled";
  const d = e.details;
  const all: Fact[] = [];
  const stays = (value: string, label = "") => all.push({ value, label, moves: false });
  const moves = (value: string, label: string) => all.push({ value, label, moves: true });
  // Facts about going: gone from the page's ticket and About once it's over
  const going = new Set<Fact>();
  // A category's own words never stand on the ticket
  const aboutOnly = new Set<Fact>();

  // The only type of ticket, when it says more than "General": nothing to choose, so it's a fact
  const only = e.tiers.length === 1 ? e.tiers[0]! : null;
  if (only && (only.name.includes(",") || only.note || only.team)) {
    stays(only.name, only.note || teamWords(only) || "");
    going.add(all.at(-1)!);
  }
  if (e.series) {
    // Only what its dates to come prove
    const dates = datesOf(e);
    const time = (at: string) => (Date.parse(at) + IST) % DAY;
    const same = [dates.every((x) => x.place?.venue === e.place?.venue) && "same place", dates.every((x) => time(x.startsAt) === time(e.startsAt)) && "same time"].filter(Boolean).join(", ");
    moves(repeatLabel(e.series.every, e.startsAt), dates.length ? same.charAt(0).toUpperCase() + same.slice(1) : "");
    going.add(all.at(-1)!);
  }
  // With types to choose, each has its own limit, and one of each is two; an age limit is one for the whole event
  if (e.minAge !== 18 && e.tiers.length && (e.tiers.length === 1 || e.minAge) && e.tiers.every((t) => t.perPersonLimit === 1)) {
    stays("One ticket a person");
    going.add(all.at(-1)!);
  }
  if (e.minAge) all.push({ value: `${e.minAge}+ only`, label: over ? "" : "Bring a photo ID", moves: false, age: true });
  if (e.category === "hackathons") {
    const hours = (Date.parse(e.endsAt) - Date.parse(e.startsAt)) / HOUR;
    moves(Number.isInteger(hours) ? `${hours} ${hours === 1 ? "hour" : "hours"}` : runtime(e.startsAt, e.endsAt), "Start to finish");
  }
  if (e.category === "fests" && d.festType) {
    moves(d.festType, "Kind of fest");
    aboutOnly.add(all.at(-1)!);
  }
  const language = languageOf(e);
  // A jam with no words says so by what it plays
  if (language && !(e.category === "jams" && e.languages?.includes("none"))) moves(language, "Language");
  if (d.seating) moves(d.seating, "Seating");
  if (e.category === "jams") {
    // "Your own instrument" goes on in lower case, "DJ controller" doesn't
    const bring = d.bring && (/^bring\b/i.test(d.bring) ? d.bring : `Bring ${/^[A-Z](?:[a-z]|\s)/.test(d.bring) ? d.bring[0]!.toLowerCase() + d.bring.slice(1) : d.bring}`);
    for (const [value, label] of [[bring, ""], [d.style, "What we play"], [d.onSite, "There already"]] as const) {
      if (!value) continue;
      moves(value, label);
      aboutOnly.add(all.at(-1)!);
    }
  }
  if (e.category === "hackathons" && e.teams) moves(`${e.teams} ${e.teams === 1 ? "team" : "teams"}`, moment === "ended" ? "Took part" : "In so far");

  if (over) return { ticket: [], about: all.filter((f) => !going.has(f)) };
  const age = all.find((f) => f.age);
  let ticket: Fact[];
  // With types to choose, only the age still stands on the ticket
  if (e.tiers.length > 1) ticket = age ? [age] : [];
  else {
    const can = all.filter((f) => !aboutOnly.has(f));
    ticket = can.slice(0, 2);
    // The age is never pushed off the ticket (README)
    if (age && !ticket.includes(age)) ticket = [can[0]!, age];
  }
  return { ticket, about: all.filter((f) => !ticket.includes(f)) };
}

export type Choice = { id: string; name: string; note: string | null; price: string; off: boolean };
export type Act =
  | { kind: "book"; label: "Book" | "Register" }
  | { kind: "waitlist" }
  | { kind: "opens" } // Save stands in Book's place
  | { kind: "none" }; // See it, when there is a next date
export type Ticket = {
  picks: Choice[]; // the host's order, never sorted; empty when there's nothing to choose
  more: number; // how many of `picks`, from the third on, sit behind "5 more tickets"; 0 when four or fewer
  picked: string | null; // the id of the first type on sale; null when none is
  big: string; // "₹299", "Free", "₹200 a person", "Sold out", "Booking closed", "Opens Mon 4 Jan, 10 AM"
  words: boolean; // `big` is words, not an amount
  note: string; // the small line under it
  lead: string | null; // "Filling fast", "4 left" or "Just announced", in front of the note
  act: Act;
};

const priceOf = (t: TierCard) => (t.team && t.pricePaise ? `${formatPrice(t.pricePaise)} a person` : formatPrice(t.pricePaise));

/** "₹499 a ticket. " or "From ₹299 a ticket. "; nothing when a type is free. */
function fromPrice(tiers: readonly TierCard[]): string {
  const prices = tiers.map((t) => t.pricePaise);
  const low = Math.min(...prices);
  if (!tiers.length || !low) return "";
  const per = tiers.find((t) => t.pricePaise === low)!.team ? "a person" : "a ticket";
  return `${Math.max(...prices) > low ? "From " : ""}${formatPrice(low)} ${per}. `;
}

/** "today at 6 PM", "on Sat 26 Dec at 6 PM": when the last of its types stopped selling; "" when none has. */
export function closedAt(tiers: readonly TierCard[], now: number): string {
  const ends = tiers.flatMap((t) => (t.salesEndAt && Date.parse(t.salesEndAt) <= now ? [Date.parse(t.salesEndAt)] : []));
  if (!ends.length) return "";
  const last = Math.max(...ends);
  const at = new Date(last).toISOString();
  const ago = dayNo(now) - dayNo(last);
  return `${ago === 0 ? "today" : ago === 1 ? "yesterday" : `on ${indiaDay(at)}`} at ${timeUp(at)}`;
}
const closedLine = (tiers: readonly TierCard[], now: number) => {
  const at = closedAt(tiers, now);
  return at && `It closed ${at}.`;
};

// `picked` can be past the second of more than four types, behind "5 more tickets": the screen has to show it.
export function ticketOf(e: PublicEvent, now: number): Ticket | null {
  const moment = momentOf(e, now);
  if (moment === "ended" || moment === "cancelled") return null;
  const { status, waitlist } = statusOf(e, now);
  const paid = e.tiers.some((t) => t.pricePaise > 0);
  // The types decide, not the status: once it's on, that hides sold out and closed
  const on = waitlist ? [] : onSale(e, now);
  const seated = e.tiers.filter((t) => t.left === null || t.left > 0);
  // A type whose sales have ended counts for nothing, as the API has it (salesNow): what's left decides
  const selling = e.tiers.filter((t) => !t.salesEndAt || Date.parse(t.salesEndAt) > now);
  const later = selling.filter((t) => seated.includes(t) && t.salesStartAt && Date.parse(t.salesStartAt) > now);
  const state = waitlist ? "waitlist" : on.length ? "book" : later.length ? "opens" : selling.length ? "soldOut" : "closed";
  // When it's sold out or closed as a whole, each type keeps its own note; otherwise one that's off says why
  const whole = state === "waitlist" || state === "soldOut" || state === "closed";
  const why = (t: TierCard) => (!seated.includes(t) ? "Sold out" : later.includes(t) ? `Opens ${untilWords(new Date(t.salesStartAt!))}` : "Closed");
  const picks =
    e.tiers.length > 1
      ? e.tiers.map((t) => {
          const off = !on.includes(t);
          return { id: t.id, name: t.name, note: off && !whole ? why(t) : t.note || teamWords(t) || null, price: priceOf(t), off };
        })
      : [];
  const base = { picks, more: picks.length > 4 ? picks.length - 2 : 0, picked: on[0]?.id ?? null, lead: null };
  switch (state) {
    case "book": {
      const left = on.every((t) => t.left !== null) ? on.reduce((n, t) => n + t.left!, 0) : undefined;
      const lead = seatsLine({ ...statusEvent(e), left }, status)
        ? `${left} left`
        : status.kind === "fillingFast" || status.kind === "almostFull"
          ? "Filling fast"
          : status.kind === "justAnnounced"
            ? "Just announced"
            : null;
      const note = !paid ? "Just register" : e.feeIncluded ? "Booking fee included" : "Booking fee shown before you pay";
      return { ...base, big: priceOf(on[0]!), words: false, note, lead, act: { kind: "book", label: paid ? "Book" : "Register" } };
    }
    case "waitlist":
      return { ...base, big: "Sold out", words: true, note: `${fromPrice(selling)}Join, and we’ll tell you when a seat frees.`, act: { kind: "waitlist" } };
    case "opens": {
      const first = Math.min(...later.map((t) => Date.parse(t.salesStartAt!)));
      // Nobody is told once it has started (the API's savedEventOpens), so then it isn't promised
      const told = first < Date.parse(e.startsAt) ? `Save it, and we’ll tell you when ${paid ? "booking" : "registration"} opens.` : "";
      const note = `${fromPrice(later)}${told}`.trim();
      return { ...base, big: `Opens ${untilWords(new Date(first))}`, words: true, note, act: { kind: "opens" } };
    }
    case "closed":
      return { ...base, big: paid ? "Booking closed" : "Registration closed", words: true, note: closedLine(e.tiers, now), act: { kind: "none" } };
    default:
      return { ...base, big: "Sold out", words: true, note: "", act: { kind: "none" } };
  }
}

/** Nothing to book, join or save here, so the page points to another date: sold out, closed, cancelled or ended. A full
 * waitlist can't be known from the read. */
export function deadEnd(e: PublicEvent, now: number): boolean {
  const t = ticketOf(e, now);
  return !t || t.act.kind === "none";
}

export type Date3 = { slug: string; title: string; day: string; line: string; price: string | null; minAge: 18 | 21 | null };

/** What of `cards` is still to start, soonest first: never this event, nor a cancelled one. */
const toCome = (e: PublicEvent, cards: readonly EventCard[], now: number) =>
  cards.filter((c) => c.id !== e.id && c.status !== "cancelled" && Date.parse(c.startsAt) > now).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));

// The one date a dead end points to: "The next one is" for its own series, "Their next date is" for the host's.
export function nextDate(e: PublicEvent, host: readonly EventCard[], now: number): { lead: string; day: string; slug: string; at: number; minAge: 18 | 21 | null } | null {
  const own = e.next && e.next.id !== e.id && Date.parse(e.next.startsAt) > now ? e.next : toCome(e, datesOf(e), now)[0];
  const next = own ?? toCome(e, host, now)[0];
  if (!next) return null;
    // The host may have picked one by hand, which isn't another of these
  return { lead: own && e.series ? "The next one is" : "Their next date is", day: wordFor(next.startsAt, now).word, slug: next.slug, at: Date.parse(next.startsAt), minAge: next.minAge ?? null };
}

// A venue that names its area says it once.
export function where(p: PublicEvent["place"]): string {
  if (!p) return "Online";
  return p.venue.toLowerCase().includes(p.area.toLowerCase()) ? p.venue : `${p.venue}, ${p.area}`;
}

/** What a row says at its end: the price its own page opens on, the first type on sale; or that there's none to have. */
function rowPrice(c: EventCard, now: number): string | null {
  const first = onSale(c, now)[0];
  if (first) return priceOf(first);
  if (["soldOut", "waitlist"].includes(statusOf(c, now).status.kind)) return "Sold out";
  return c.tiers.length || c.pricePaise !== null ? formatPrice(passPrice(c, now)) : null;
}

// The rows at the foot, and their heading.
// `full`: as they are once its waitlist has turned someone away, which the read can't know.
export function moreDates(e: PublicEvent, host: readonly EventCard[], now: number, full = false): { title: string; rows: Date3[] } {
  const row = (c: EventCard): Date3 => ({
    slug: c.slug,
    title: c.title,
    day: indiaDay(c.startsAt),
    line: `${timeUp(c.startsAt)}, ${where(c.place)}`,
    price: rowPrice(c, now),
    minAge: c.minAge ?? null,
  });
  const dead = full || deadEnd(e, now);
  const series = toCome(e, datesOf(e), now);
  const all = (series.length ? series : toCome(e, host, now)).map(row);
  const named = dead ? nextDate(e, host, now)?.slug : undefined;
  const moment = momentOf(e, now);
  const { word, near } = wordFor(e.startsAt, now);
  const title = dead ? "More dates" : moment === "onNow" || statusOf(e, now).waitlist ? "Their next dates" : near ? `Can’t make ${word}?` : "Can’t make it?";
  return { title, rows: all.filter((r) => r.slug !== named).slice(0, 3) };
}

/** The next moment (ms) anything above changes, null when nothing will. `next`: when the date it points to starts. */
export function tick(e: PublicEvent, now: number, next?: number): number | null {
  const moment = momentOf(e, now);
  const start = Date.parse(e.startsAt);
  const midnight = (dayNo(now) + 1) * DAY - IST;
  // "Their next date is tomorrow" turns with the days, and points on once that one starts
  const pointed = next !== undefined && next > now ? Math.min(midnight, next) : null;
  if (moment === "ended") return pointed;
  // "It was tomorrow" turns until the day itself has gone
  if (moment === "cancelled") return pointed ?? (dayNo(now) <= dayNo(start) ? midnight : null);
  const left = start - now;
  const minute = left > 0 && left <= HOUR ? start - (Math.ceil(left / MINUTE) - 1) * MINUTE : NaN;
  const sales = e.tiers.flatMap((t) => [t.salesStartAt, t.salesEndAt]).flatMap((at) => (at ? Date.parse(at) : []));
  const sixAM = moment === "onNow" ? (nightNo(now) + 1) * DAY - IST + 6 * HOUR : NaN; // "Since 8 PM" is a date from then on
  const news = Date.parse(e.publishedAt ?? e.startsAt) + 3 * DAY; // "Just announced" goes
  const host = cutoffAt(e).getTime(); // who decides a refund, and until when (refundAnswer)
  const ahead = [midnight, sixAM, news, host - 3 * DAY, host, start - HOUR, minute, start, Date.parse(e.endsAt), ...(next === undefined ? [] : [next]), ...sales].filter((at) => at > now);
  return ahead.length ? Math.min(...ahead) : null;
}

/** Whether the host's hours come round to one that has been. */
function pastADay(e: PublicEvent): boolean {
  const all = e.agenda.map((a) => Date.parse(a.at));
  return Math.max(...all, Date.parse(e.endsAt)) - Math.min(...all, Date.parse(e.startsAt)) >= DAY;
}

/** The host's hours as the page writes them: "9 PM", or "Sat 9 PM" when they run past a day, so none is said twice. */
export function agendaWords(e: PublicEvent): (at: string) => string {
  const long = pastADay(e);
  return (at) => (long ? `${indiaDay(at).split(" ")[0]} ${timeUp(at)}` : timeUp(at));
}

// Each mark's words have the room from `from` to `to`; one at the far end has it on its left, `end`
export type Mark = { at: number; when: string; item: string; from: number; to: number; end: boolean };
export type Ruler = { ticks: ("tall" | "small")[]; marks: Mark[] };
// Minutes from one tick to the next, and how many make a tall one: an hour for an evening, six for a day and a half
const STEPS = [[15, 4], [30, 2], [60, 6]] as const;
const MOST_TICKS = 40;
// What a time and its line need across, of the whole: "11:30 PM", and "Sat 11:30 PM"
const ROOM = 0.11;
const ROOM_WITH_DAY = 0.14;
const APART = 2; // ticks between two marks down a phone's ruler, where a line of words is more than one

/** The host's hours on a ruler from the start to the end, `at` each one's place along it. Null when it can't be read as
 * one: two hours too close for their words, or an event longer than two days. */
export function ruler(e: PublicEvent): Ruler | null {
  const marks = e.agenda.map((a) => ({ ...a, ms: Date.parse(a.at) })).sort((a, b) => a.ms - b.ms);
  if (!marks.length) return null;
  const from = Math.min(Date.parse(e.startsAt), marks[0]!.ms);
  const to = Math.max(Date.parse(e.endsAt), marks.at(-1)!.ms);
  const step = STEPS.find(([m]) => (to - from) / (m * MINUTE) <= MOST_TICKS);
  if (!step || to <= from) return null;
  const [minutes, tall] = step;
  const n = Math.ceil((to - from) / (minutes * MINUTE));
  const at = (ms: number) => (ms - from) / (n * minutes * MINUTE);
  const places = marks.map((m) => at(m.ms));
  const room = pastADay(e) ? ROOM_WITH_DAY : ROOM;
  const last = places.at(-1)!;
  const end = last > 1 - room;
  // Where the last one's words begin: half way from the one before it, when they go to its left
  const half = end && places.length > 1 ? (places.at(-2)! + 1) / 2 : 0;
  const boxes = places.map((p, i) => (i + 1 < places.length ? { from: p, to: end && i + 2 === places.length ? half : places[i + 1]! } : { from: end ? half : p, to: 1 }));
  // The last one's words stand between where they begin and its mark
  if (boxes.some((b, i) => (end && i + 1 === boxes.length ? last : b.to) - b.from < room) || places.some((p, i) => i > 0 && (p - places[i - 1]!) * n < APART - 1e-9)) return null;
  return { ticks: Array.from({ length: n + 1 }, (_, i) => (i % tall ? "small" : "tall")), marks: marks.map((m, i) => ({ at: places[i]!, when: m.at, item: m.item, ...boxes[i]!, end: end && i + 1 === marks.length })) };
}

/** How many someone can wait for: from one, or the smallest team where only teams book, to the largest limit still
 * selling (the API sends 1 on an 18+ or 21+ event, a team's size on a team ticket). */
export function waitFor(e: Pick<PublicEvent, "tiers">, now: number): { least: number; most: number } {
  const selling = e.tiers.filter((t) => !t.salesEndAt || Date.parse(t.salesEndAt) > now);
  return { least: selling.length ? Math.min(...selling.map((t) => t.team?.min ?? 1)) : 1, most: Math.max(1, ...selling.map((t) => t.perPersonLimit)) };
}

/** A name's letters in its circle, past a "The": "MC" for The Monsoon Cartel. */
export const letters = (name: string): string => initials(name.replace(/^the\s+(?=\S)/i, ""));

/** The bar's second line: "Tomorrow, 8 PM", "On now, till 10 PM". */
export const whenLine = (d: Day): string => `${d.word[0]!.toUpperCase()}${d.word.slice(1)}, ${d.time}`;
