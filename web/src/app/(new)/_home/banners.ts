import { categories, type CategorySlug, type EventCard, formatPrice, type HostCard, repeatLabel } from "@orbit/contract";
import { indiaDate, nextDay } from "../../(home)/slots.ts";
import { timeUp } from "../../format.ts";
import { dayWord, onSale, passAction, type WeekDay } from "./rules.ts";

// What Home's banner says to someone with no ticket today: a host they follow, a kind they picked, or their city, in that
// order (owner, 2 Jan 2027); with none of them the brand line stays. Pure, so banners.test.ts runs it on Node. Every
// number is counted from what's listed, and left out when it can't be known.

/** A banner's words, its one button, and the event's own picture (none for a city, which has the drawn one). */
export type Said = { title: string; line: string; button: string; href: string; pic?: string | null };

const WEEKDAY = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long" });
const NUMBERS = ["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
const inWords = (n: number) => NUMBERS[n] ?? String(n);

/** "tonight" or "today" by the event's own hour, "tomorrow", else "on Friday": within the week, so a weekday is enough. */
function near(at: string, now: number): string {
  const day = indiaDate(Date.parse(at));
  const today = indiaDate(now);
  return day === today ? dayWord(Date.parse(at)) : day === nextDay(today) ? "tomorrow" : `on ${WEEKDAY.format(Date.parse(at))}`;
}

/** "from ₹150", "₹150" when it's all one price, "some free", "free"; "" with nothing on sale. */
function from(events: readonly EventCard[], now: number): string {
  const prices = events.flatMap((e) => onSale(e, now).map((t) => t.pricePaise));
  if (!prices.length) return "";
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  if (!high) return "free";
  return !low ? "some free" : low === high ? formatPrice(low) : `from ${formatPrice(low)}`;
}

const pictureOf = (e: EventCard) => e.wide ?? e.poster;
const ahead = (e: EventCard, now: number) => e.status !== "cancelled" && Date.parse(e.startsAt) > now;
const canBook = (e: EventCard, now: number) => ahead(e, now) && passAction(e, now)?.kind === "book";

/** The days in the city they chose, as Explore lists it: what's there, and what's online. All of it with none chosen. */
export const inCity = (days: readonly WeekDay[], city: string | null): readonly WeekDay[] =>
  city
    ? days.map((d) => {
        const events = d.events.filter((e) => !e.place || e.place.city === city);
        return { ...d, events, count: d.count === null ? null : events.length };
      })
    : days;

/** The followed host who's on soonest this week, with something left to book. */
export const followedNext = (follows: readonly Pick<HostCard, "id">[], week: readonly EventCard[], now: number): EventCard | null =>
  week.find((e) => canBook(e, now) && follows.some((h) => h.id === e.host.id)) ?? null;

/** `dates`: all the host has coming, null when it couldn't be read. Its list has one date of each series, so with a
 * series in it how many are left can't be said. */
export function followSays(e: EventCard, dates: readonly EventCard[] | null, now: number): Said {
  const title = `${e.host.name} is back ${near(e.startsAt, now)}`;
  const left = (dates ?? [e]).filter((d) => canBook(d, now));
  const say = (what: string, price: string) => `You follow them. ${[what, price].filter(Boolean).join(", ")}.`;
  const pic = pictureOf(e);
  const pick = (of: readonly EventCard[]) => (of.every((d) => dayWord(Date.parse(d.startsAt)) === "tonight") ? "Pick a night" : "Pick a day");
  // A series has its own dates on its own page, and its own price
  if (e.series) return { title, line: say(repeatLabel(e.series.every, e.startsAt), from([e], now)), button: pick([e]), href: `/event/${e.slug}`, pic };
  if (left.length > 1) {
    const price = from(left, now);
    const href = `/h/${e.host.slug}`;
    if (left.some((d) => d.series)) return { title, line: `You follow them.${price && ` ${price[0]!.toUpperCase()}${price.slice(1)}.`}`, button: pick(left), href, pic };
    const nights = new Set(left.map((d) => indiaDate(Date.parse(d.startsAt)))).size;
    if (nights > 1) return { title, line: say(`${inWords(nights)} dates left`, price), button: pick(left), href, pic };
    const kind = left.every((d) => d.category === e.category) ? e.category : null;
    const many = NOUNS[kind as CategorySlug]?.[1] ?? "events"; // all on the one day
    return { title, line: say(`${inWords(left.length)} ${many} left`, price), button: "Pick one", href, pic };
  }
  return { title, line: say(e.title, from([e], now)), button: "See it", href: `/event/${e.slug}`, pic };
}

// One and many of each kind, as a sentence has them: "Three jams", "A comedy show"
const NOUNS: Record<CategorySlug, [string, string]> = {
  comedy: ["comedy show", "comedy shows"],
  jams: ["jam", "jams"],
  meetups: ["meetup", "meetups"],
  hackathons: ["hackathon", "hackathons"],
  fests: ["fest", "fests"],
  workshops: ["workshop", "workshops"],
  gaming: ["gaming night", "gaming nights"],
  sports: ["game", "games"],
  "run-clubs": ["run", "runs"],
  events: ["event", "events"],
};

/** The picked kind with most on this week, the soonest first when two are even, in `city` when they chose one (`days` is
 * then inCity's). Before Saturday it's what's on "before
 * Sunday" when there is something, else the seven days. */
export function kindSays(picked: readonly CategorySlug[], days: readonly WeekDay[], now: number, city: string | null = null): Said | null {
  const sunday = days.findIndex((d) => d.weekday === "Sunday");
  const spans = [...(sunday > 1 ? [{ words: "before Sunday", days: days.slice(0, sunday) }] : []), { words: "this week", days }];
  for (const span of spans) {
    const all = span.days.flatMap((d) => d.events).filter((e) => ahead(e, now));
    const best = picked
      .map((slug) => ({ slug, events: all.filter((e) => e.category === slug) }))
      .map((k) => ({ ...k, first: k.events.find((e) => canBook(e, now)) }))
      .filter((k) => k.first)
      .sort((a, b) => b.events.length - a.events.length || Date.parse(a.first!.startsAt) - Date.parse(b.first!.startsAt))[0];
    if (!best) continue;
    const { slug, events, first } = best;
    const label = categories.find((c) => c.slug === slug)!.label;
    const [one, many] = NOUNS[slug];
    const time = timeUp(first!.startsAt);
    const when = near(first!.startsAt, now);
    const at = `${when} at ${when === "tonight" ? time.replace(/ PM$/, "") : time}`; // tonight can only be one 10
    const whole = span.days.every((d) => d.whole);
    const pic = pictureOf(first!);
    if (events.length === 1 && whole)
      return { title: `One ${one} ${span.words}`, line: `You picked ${label}. ${first!.title}, ${at}.`, button: "See it", href: `/event/${first!.slug}`, pic };
    return {
      title: whole ? `${inWords(events.length)} ${many} ${span.words}` : `${many[0]!.toUpperCase()}${many.slice(1)} ${span.words}`,
      line: `You picked ${label}. ${first!.title}${events[0] === first ? " is first" : ""}, ${at}.`, // not when one before it is sold out
      button: `See the ${many}`,
      href: `/explore?when=week&category=${slug}${city ? `&in=${encodeURIComponent(city)}` : ""}`,
      pic,
    };
  }
  return null;
}

/** Each city's banner by its name: what's on today, else tomorrow, else this week. A city with nothing listed has none. */
export function citySays(days: readonly WeekDay[], now: number): Record<string, Said> {
  const said: Record<string, Said> = {};
  const today = dayWord(now);
  const spans = [
    { word: today, days: days.slice(0, 1), button: `See ${today}`, query: "when=today" },
    { word: "tomorrow", days: days.slice(1, 2), button: "See tomorrow", query: `day=${days[1]?.date}` },
    { word: "this week", days, button: "See the week", query: "when=week" },
  ];
  for (const span of spans) {
    const listed = span.days.flatMap((d) => d.events).filter((e) => e.status !== "cancelled" && Date.parse(e.endsAt) > now);
    const whole = span.days.every((d) => d.whole);
    for (const city of new Set(listed.flatMap((e) => e.place?.city ?? []))) {
      if (said[city]) continue;
      const on = listed.filter((e) => e.place?.city === city);
      const price = from(on, now);
      const count = whole ? `${on.length} ${on.length === 1 ? "thing" : "things"} on` : "See what’s on";
      said[city] = { title: `${city} ${span.word}`, line: [count, price].filter(Boolean).join(", "), button: span.button, href: `/explore?${span.query}&in=${encodeURIComponent(city)}` };
    }
  }
  return said;
}

/** The cities whose banner is another for someone under 21 (`days`: without what's 21+), null where nothing's left. */
export function cityYoungSays(all: Record<string, Said>, days: readonly WeekDay[], now: number): Record<string, Said | null> {
  const under = citySays(days, now);
  return Object.fromEntries(
    Object.keys(all)
      .map((city) => [city, under[city] ?? null] as const)
      .filter(([city, x]) => JSON.stringify(x) !== JSON.stringify(all[city])),
  );
}
