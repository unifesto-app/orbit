import { categories, categoriesFor, type CategorySlug, type EventCard, type EventLanguage, formatPrice, indiaDay, languagesLine, repeatLabel, SEARCH_EVENTS } from "@orbit/contract";
import { statusOf } from "../../(home)/event/[slug]/status.ts";
import { under21 } from "../../(home)/age.ts";
import { indiaDate } from "../../(home)/slots.ts";
import { runtime, timeUp } from "../../format.ts";
import { dayWord, passNote, passPrice, placeLine, type WeekDay, whenShort } from "../_home/rules.ts";
import { dayName, exploreHref, kindLabel, languageLabel, narrowed, type Params } from "./params.ts";

// What Explore shows for an address and what was read for it (docs/design/website/explore/): its cards, in their places,
// and every word on them. Pure, so explore-view.test.ts runs it on Node.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

// ---------- The day that's picked ----------

/** The India day that's picked; null for the whole week (and, with words, for everything coming up). Old links to This
 * weekend open the week. */
export function pickedDay(p: Params, now: number): string | null {
  if (p.day) return p.day;
  return p.when === "today" || (!p.when && !narrowed(p)) ? indiaDate(now) : null;
}

/** The link that picks a day, or the week with null, and keeps the rest. Tonight is the page's own address; beside a
 * filter it has to be said. */
export function dayHref(p: Params, day: string | null, now: number): string {
  const today = day === indiaDate(now);
  const when = day === null ? (narrowed(p) ? undefined : "week") : today && narrowed(p) ? "today" : undefined;
  return exploreHref(p, { when, day: day && !today ? day : undefined });
}

/** The page's h1, heard and not seen: "Explore", "Comedy", "In Telugu", "Free this week", "Free comedy in Telugu on Saturday
 * 2 January", "Results for com". */
export function heading(p: Params, now: number): string {
  if (p.q) return `Results for ${p.q}`;
  if (!narrowed(p)) return "Explore";
  const day = p.day ? `on ${dayName(p.day)}` : p.when === "today" ? dayWord(now) : p.free && !p.category && !p.language ? "this week" : null;
  return capital([p.free && "free", p.category && kindLabel(p.category).toLowerCase(), p.language && `in ${languageLabel(p.language)}`, day].filter(Boolean).join(" "));
}

// ---------- The kinds ----------

/** Two kinds with as many on as each other stand in this order: the one that fits every drawing. */
const TIES: readonly CategorySlug[] = ["sports", "meetups", "comedy", "jams", "events", "workshops", "gaming", "fests", "hackathons", "run-clubs"];

/** Events holds everything else, and what has no kind of its own. */
export const kindOf = (e: Pick<EventCard, "category">): CategorySlug => categories.find((c) => c.slug === e.category)?.slug ?? "events";

/** The kinds there, the one with most on first. */
export function kindsIn<E extends Pick<EventCard, "category">>(events: readonly E[]): { kind: CategorySlug; events: E[] }[] {
  return TIES.map((kind) => ({ kind, events: events.filter((e) => kindOf(e) === kind) }))
    .filter((k) => k.events.length)
    .sort((a, b) => b.events.length - a.events.length); // stable, so ties keep TIES' order
}

/** The kinds' menu: each with how many are on in the view, those with none last. No number where it can't be known. */
export const kindMenu = (events: readonly EventCard[], known: boolean): { kind: CategorySlug; n: number | null }[] => {
  const on = kindsIn(events);
  return [...on.map((k) => ({ kind: k.kind, n: known ? k.events.length : null })), ...TIES.filter((kind) => !on.some((k) => k.kind === kind)).map((kind) => ({ kind, n: known ? 0 : null }))];
};

/** The one kind typed words name: whose own name a word starts, else one they're also found by; null for none. */
export function kindNamed(q: string): CategorySlug | null {
  const words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
  const named = words.flatMap(categoriesFor);
  return named.find((k) => words.some((w) => kindLabel(k).toLowerCase().startsWith(w))) ?? named[0] ?? null;
}

/** "Comedy at The Courtyard", on a card that has several kinds. */
const AT: Record<CategorySlug, string> = { comedy: "Comedy", jams: "Jam", meetups: "Meetup", hackathons: "Hackathon", fests: "Fest", workshops: "Workshop", gaming: "Gaming", sports: "Sports", "run-clubs": "Run", events: "Event" };

// ---------- An event's words ----------

/** An event on a card: its first in full, or a line. */
export type Line = {
  e: EventCard;
  time: string; // "8 PM" on a day, "Sat 6 AM" in a week
  place: string; // "The Arena, Pune", or with a city picked its area
  fact: string; // the first event's one fact
  price: string; // or why it can't be booked
  notes: string[]; // under the price
  quiet: boolean; // nothing to book: the event's own words step back
};

/** How an event stands: the price with its news under it, or, with nothing to book, why in the price's place. */
export function stands(e: EventCard, now: number): { price: string; note: string | null; quiet: boolean } {
  const { status } = statusOf(e, now);
  // Home's note says "Sold out" beside its Join waitlist button. Here there's no button, so it's the status's own words
  const note = status.kind === "waitlist" ? status.short : passNote(e, now);
  if (["soldOut", "closed", "cancelled", "ended"].includes(status.kind) || (note && /closed$/.test(note))) return { price: note ?? status.short, note: null, quiet: true };
  return { price: formatPrice(passPrice(e, now)), note, quiet: false };
}

/** When an event is, on a day's view or a week's. Begun on an earlier day, its hour would read as today's. */
export function hourOf(e: Pick<EventCard, "startsAt">, now: number, oneDay: boolean, full = false): string {
  const start = Date.parse(e.startsAt);
  if (oneDay) return start < now && indiaDate(start) < indiaDate(now) ? "On now" : timeUp(e.startsAt);
  const short = whenShort(e.startsAt, now);
  // Past the week it's the date alone; the first event has the room for its hour too
  return full && start > now && short === indiaDay(e.startsAt) ? `${short}, ${timeUp(e.startsAt)}` : short;
}

/** The one fact under the place, by the card's kind: its language, its length, its days, how often it repeats, or when it
 * ends. Never its seats. With a language picked, every event is in it, so it isn't said again. */
export function factOf(e: EventCard, kind: CategorySlug | null, language: EventLanguage | undefined): string {
  const days = Math.round((Date.parse(indiaDate(Date.parse(e.endsAt) - 1)) - Date.parse(indiaDate(Date.parse(e.startsAt)))) / DAY);
  const spoken = kind === "comedy" && !language ? languagesLine(e.languages) : "";
  if (spoken) return e.languages![0] === "none" ? spoken : `In ${spoken}`;
  if (kind === "workshops" || kind === "hackathons") return runtime(e.startsAt, e.endsAt);
  // A night that ends at 2 AM is one day, as its people see it
  if (kind === "fests" && Date.parse(e.endsAt) - Date.parse(e.startsAt) > DAY) return `${days + 1} days`;
  if (kind === "run-clubs" && e.series) return repeatLabel(e.series.every, e.startsAt);
  return Date.parse(e.endsAt) - Date.parse(e.startsAt) > DAY ? `Till ${indiaDay(e.endsAt)}` : `Till ${timeUp(e.endsAt)}`;
}

/** "The Arena, Pune", or with a city picked "The Arena, Uppal"; its kind first on a card that mixes them. */
function placeOf(e: EventCard, area: boolean, mixed: boolean): string {
  const at = placeLine(e, !area);
  if (at === "Online") return mixed ? `${AT[kindOf(e)]} online` : at;
  return `${mixed ? `${AT[kindOf(e)]} at ` : ""}${at.venue}${at.second ? `, ${at.second.text}` : ""}`;
}

/** What the lines' column of hours has to hold: "10 PM", "10:30 PM", "Tomorrow 6 AM" or "Tomorrow 6:30 AM". */
export function hoursOf(lines: readonly Pick<Line, "time">[]): "hour" | "half" | "day" | "day half" {
  const [dated, half] = [lines.some((l) => l.time.split(" ").length > 2), lines.some((l) => l.time.includes(":") || l.time === "On now")];
  return dated ? (half ? "day half" : "day") : half ? "half" : "hour";
}

// ---------- The cards ----------

/** A card: a kind, in its colour, or a day; its first event in full, then two more, or every one of them. */
export type Card = {
  key: string;
  kind: CategorySlug | null; // whose colour it has; null for a day with several kinds
  label: string; // "Comedy", "tonight", "Sat 2"
  word: boolean; // tonight, today and tomorrow are words, in Resolution
  says: string; // the card, and after All N: "Comedy tonight"
  href: string | null; // every one of them; null on the card that lists them all already
  all: string | null; // "All 6", or "All" when it can't be counted
  lines: Line[];
  size: "row" | "wide" | "small"; // on a laptop: the whole row, two of its three columns, or one
  tablet: "row" | "small"; // on a tablet's two columns
  order: number; // its place on a tablet and a phone, where the one with most on comes first
  pair: boolean; // a kind with one event: two to a row on a phone
  first: boolean; // the card a phone opens on, whose photo is taller
};

/** How many wide cards fill every row of three: ten cards have two, nine three, eight one, and three none. */
export const wides = (n: number) => (n === 3 ? 0 : Math.min(n, 3 - (n % 3)));
/** And of a tablet's two: one for an odd number; two for an even one, but for a pair, which fills its row. */
const tabletWides = (n: number) => (n % 2 ? 1 : n > 2 ? 2 : 0);
/** Where a laptop's wide ones stand: one left, the next right, then left. */
const SPOTS = [0, 3, 4];

/** The cards in a laptop's order, each with its size and its place at every width. They come with the biggest first, which
 * is how a tablet and a phone show them; days keep their own order instead. */
function seat(cards: Omit<Card, "size" | "tablet" | "order" | "pair" | "first">[], days: boolean, ones: ReadonlySet<string>): Card[] {
  const lead = cards[0] && !cards[0].href && cards[0].lines.length > SHORT ? 1 : 0; // the one that lists them all
  const rest = cards.slice(lead);
  const n = rest.length;
  const spots = SPOTS.slice(0, wides(n));
  const order = rest.map((_, i) => i);
  if (!days) {
    const small = order.slice(spots.length);
    for (let at = 0, w = 0; at < n; at++) order[at] = spots.includes(at) ? w++ : small.shift()!;
  }
  // Kinds with one event are the last ones, as kinds are counted; an odd one keeps its row
  const pairs = days ? [] : rest.filter((c) => ones.has(c.key)).map((c) => c.key);
  if (pairs.length % 2) pairs.pop();
  return [
    ...cards.slice(0, lead).map((c): Card => ({ ...c, size: "row", tablet: "row", order: 0, pair: false, first: true })),
    ...order.map((i, at): Card => ({ ...rest[i]!, size: spots.includes(at) ? "wide" : "small", tablet: i < tabletWides(n) ? "row" : "small", order: i + lead, pair: pairs.includes(rest[i]!.key), first: i + lead === 0 })),
  ];
}

const SHORT = 3; // events on a card before its All N
const number = (n: number, known: boolean) => (known ? `${n}` : `${SEARCH_EVENTS}+`);

export type Shown = { cards: Card[]; count: string | null };

type Look = { p: Params; now: number };

const line = ({ p, now }: Look, e: EventCard, kind: CategorySlug | null, oneDay: boolean, full: boolean): Line => {
  const { price, note, quiet } = stands(e, now);
  const time = hourOf(e, now, oneDay, full);
  return { e, time, place: placeOf(e, !!p.in, !kind), fact: full ? factOf(e, kind, p.language) : "", price, notes: [...(note && note !== time ? [note] : []), ...(e.minAge === 21 ? ["21+"] : [])], quiet };
};

/** `href` null is the card that lists every one of them. */
function card(look: Look, c: Pick<Card, "key" | "kind" | "label" | "word" | "says" | "href">, events: EventCard[], known: boolean, oneDay: boolean) {
  const on = c.href ? events.slice(0, SHORT) : events;
  return { ...c, all: c.href && (events.length > SHORT || !known) ? (known ? `All ${events.length}` : "All") : null, lines: on.map((e, i) => line(look, e, c.kind, oneDay, i === 0)) };
}

const ones = (cards: readonly { key: string; lines: readonly Line[]; all: string | null }[]) => new Set(cards.filter((c) => c.lines.length === 1 && !c.all).map((c) => c.key));

/** A card for each kind. `day`: the one they're all on, for its hours and its links. */
function kindCards(look: Look, events: EventCard[], known: boolean, day: { date: string; long: string } | null): Card[] {
  const { p, now } = look;
  const when = p.q ? `for ${p.q}` : day ? day.long : "this week";
  const cards = kindsIn(events).map(({ kind, events: on }) =>
    card(look, { key: kind, kind, label: kindLabel(kind), word: false, says: `${kindLabel(kind)} ${when}`, href: dayHref({ ...p, category: kind }, day?.date ?? null, now) }, on, known, !!day),
  );
  return seat(cards, false, ones(cards));
}

/** Words, set in Resolution, where a date is a number. */
const isWord = (label: string) => ["tonight", "today", "tomorrow"].includes(label);

/** "on Saturday", and "tonight" as it is. */
export const onDay = (d: Pick<WeekDay, "label" | "long">) => (isWord(d.label) ? d.long : `on ${d.long}`);

/** The page for a day or the week: cards are the kinds while two of them have two events each; otherwise, and with a kind
 * picked, they're the days, the picked one first and with every one of its events. */
export function weekCards(days: readonly WeekDay[], p: Params, now: number): Shown {
  const look = { p, now };
  const date = pickedDay(p, now);
  const picked = days.find((d) => d.date === date) ?? null;
  const shown = picked ? [picked] : days;
  const events = shown.flatMap((d) => d.events);
  const known = shown.every((d) => d.count !== null);
  const allKnown = days.every((d) => d.count !== null);
  const all = days.reduce((n, d) => n + d.events.length, 0);
  if (!all && allKnown) return { cards: [], count: null };
  if (!p.category && kindsIn(events).filter((k) => k.events.length > 1).length > 1) return { cards: kindCards(look, events, known, picked), count: `${number(events.length, known)} on` };
  const inOrder = picked ? [picked, ...days.filter((d) => d !== picked)] : days;
  const cards = inOrder
    .filter((d) => d.events.length || d.count === null)
    .map((d) => {
      const says = p.category ? `${kindLabel(p.category)} ${onDay(d)}` : capital(onDay(d));
      return card(look, { key: d.date, kind: p.category ?? null, label: d.label, word: isWord(d.label), says, href: d === picked && d.events.length ? null : dayHref(p, d.date, now) }, d.events, d.count !== null, true);
    });
  const week = number(all, allKnown);
  const rest = all > events.length || !allKnown;
  const on = picked && `${events.length || !known ? number(events.length, known) : "Nothing"} on ${picked.long}`;
  return { cards: seat(cards, true, new Set()), count: on ? `${on}${rest ? `, ${week} this week` : ""}` : `${week} on` };
}

/** What typed words found, everything coming up: always the kinds; with one of them picked, its card with every one. One
 * kind alone needs no count. `known`: the API sent all that match. */
export function foundCards(events: EventCard[], known: boolean, p: Params, now: number): Shown {
  const look = { p, now };
  const date = pickedDay(p, now);
  if (p.category) {
    const c = events.length ? [card(look, { key: p.category, kind: p.category, label: kindLabel(p.category), word: false, says: `${kindLabel(p.category)} for ${p.q}`, href: null }, events, known, !!date)] : [];
    return { cards: seat(c, false, new Set()), count: known ? null : `${number(events.length, known)} on` }; // it can't list them all
  }
  const cards = kindCards(look, events, known, date ? { date, long: "" } : null);
  return { cards, count: cards.length > 1 ? `${number(events.length, known)} on` : null };
}

/** Whether any of what a page draws is 21+: then it's drawn again for someone under 21 (age.ts). What's under an empty page
 * counts too. */
export const drawnTwice = (...lists: (readonly EventCard[])[]) => lists.some((l) => under21(l).length < l.length);

/** Under a page with nothing to show: the next day with anything on, and its three kinds with most, side by side. `city`:
 * the one they're all in, which their links keep. */
export function elsewhere(days: readonly WeekDay[], now: number, city?: string): { label: string; word: boolean; cards: Card[] } | null {
  const day = days.find((d) => d.events.length);
  if (!day) return null;
  const top = kindCards({ p: { in: city }, now }, day.events, day.count !== null, day).sort((a, b) => a.order - b.order);
  return { label: day.label, word: isWord(day.label), cards: top.slice(0, 3).map((c) => ({ ...c, size: "small", tablet: "small", pair: false })) };
}
