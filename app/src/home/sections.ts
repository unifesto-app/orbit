// What's in each of Home's sections under the stack (APP54 S19), and what they say. Nothing shows twice: an event that's in
// the stack, or in a section further up, is left out of the ones below it. Pure, so sections.test.ts runs it on Node.
import { formatPrice, type PlaceCard } from '@orbit/contract';

import { indiaDay } from '../status.ts';
import { toCome } from './passes.ts';
import { clock, dayWord, kmWords, nightOf, startWords } from './words.ts';

type Ev = { id: string; hostId: string; startsAt: string; endsAt?: string; category?: string };
const startOf = (e: Pick<Ev, 'startsAt'>) => Date.parse(e.startsAt);
const soonest = <E extends Ev>(list: readonly E[], now: number) => list.filter((e) => toCome(e, now)).sort((a, b) => startOf(a) - startOf(b));

/** Hosts to follow before Home is filled by them: until then the section that offers them leads. */
export const ENOUGH = 3;
/** With fewer than this many near them in the next 7 days, it's a quiet week. */
const FEW = 4;
const WEEK = 7 * 86_400_000;
export const isQuiet = (events: readonly Ev[], now: number) => events.filter((e) => toCome(e, now) && startOf(e) < now + WEEK).length < FEW;

/** Next from your hosts: each one's next event, the soonest first. */
export function nightsOf<E extends Ev>(events: readonly E[], follows: readonly string[], shown: ReadonlySet<string>, now: number, most: number): E[] {
  const seen = new Set<string>();
  return soonest(events, now).filter((e) => follows.includes(e.hostId) && !shown.has(e.id) && !seen.has(e.hostId) && !!seen.add(e.hostId)).slice(0, most);
}

/** The hosts there are to follow, the ones with the most coming up first, each with its next event that isn't `shown` further
 * up; one with no other is left out. `not`: places to play. */
export function hostsToMeet<E extends Ev>(events: readonly E[], follows: readonly string[], not: ReadonlySet<string>, shown: ReadonlySet<string>, now: number): { id: string; next: E }[] {
  const by = new Map<string, E[]>();
  for (const e of soonest(events, now)) if (!follows.includes(e.hostId) && !not.has(e.hostId) && !shown.has(e.id)) by.set(e.hostId, [...(by.get(e.hostId) ?? []), e]);
  return [...by].map(([id, all]) => ({ id, next: all[0]!, n: all.length })).sort((a, b) => b.n - a.n || startOf(a.next) - startOf(b.next)).map(({ id, next }) => ({ id, next }));
}

/** What was hidden just now, back in its place in a list that's come since without it. */
export function holdPlaces<P extends { event: Ev }>(ranked: readonly P[], gone: readonly { pick: P; at: number }[]): P[] {
  const out = [...ranked];
  for (const g of [...gone].sort((a, b) => a.at - b.at)) if (!out.some((p) => p.event.id === g.pick.event.id)) out.splice(Math.min(g.at, out.length), 0, g.pick);
  return out;
}

/** For you this week: the API's order, without what's shown further up. It takes enough of them to be a list, counting what
 * was hidden since, so a tap never takes the whole section away. */
export function forYou<P extends { event: Ev }>(ranked: readonly P[], shown: ReadonlySet<string>, least: number, now: number, most = 6): P[] {
  const all = ranked.filter((p) => toCome(p.event, now) && !shown.has(p.event.id));
  return all.length >= least ? all.slice(0, most) : [];
}

/** One event a day after tonight: of that day's, one of a kind they like if there is one, else the soonest. */
export function daysAfter<E extends Ev>(events: readonly E[], shown: ReadonlySet<string>, liked: readonly string[], now: number, most = 9): E[] {
  const days = new Map<number, E>();
  for (const e of soonest(events, now)) {
    const day = nightOf(startOf(e));
    if (day <= nightOf(now) || shown.has(e.id)) continue;
    const had = days.get(day);
    if (!had || (!likes(had, liked) && likes(e, liked))) days.set(day, e);
  }
  return [...days.values()].slice(0, most);
}
const likes = (e: Ev, liked: readonly string[]) => !!e.category && liked.includes(e.category);

/** A day row's date: its number, over its weekday within the week and its month after that. */
export function dateOf(at: number, now: number): { big: string; small: string; whole: string } {
  const whole = indiaDay(new Date(at).toISOString());
  const [day, n, month] = whole.split(' ') as [string, string, string];
  return { big: n, small: at < now + WEEK ? day : month, whole };
}

/** "tonight", or "today" while the day's first event is still a daytime one, for Play's title and what comes after. */
export function partOfDay(first: number | undefined, now: number): 'tonight' | 'today' {
  const word = first === undefined ? undefined : dayWord(first, now);
  if (word === 'Today' || word === 'Tonight') return word.toLowerCase() as 'today' | 'tonight';
  return dayWord(now, now) === 'Tonight' ? 'tonight' : 'today';
}

/** The places near them, or everywhere while the page is about everywhere. */
export const placesNear = (places: readonly PlaceCard[], everywhere: boolean, city?: string) =>
  everywhere ? [...places] : places.filter((p) => (p.distanceKm === null ? !city || p.city?.toLowerCase() === city.toLowerCase() : p.distanceKm <= 25));

/** How long a place's free hours are worth saying: past this they're read again, and aren't said till they are. */
export const FREE_FOR = 5 * 60_000;
/** Whether what was read `at` still says who's booked. Nothing read, as with the phone's own copy, never does. */
export const isFresh = (at: Date | null, now: number) => at !== null && now - at.getTime() < FREE_FOR;

/** What an hour costs at a place: "From", when another hour or station there costs more, the amount, and "an hour". Only a
 * station can be free, never an off-peak hour, so a place with both has some of each. */
export type PlacePrice = { from: boolean; amount: string; hour: boolean };
const priceOf = (paise: number, vary: boolean): PlacePrice => ({ from: vary && paise > 0, amount: vary && paise === 0 ? 'Free and paid' : formatPrice(paise), hour: paise > 0 });
/** The same, said aloud after the rest: "from ₹500 an hour". */
export const priceAloud = (p: PlacePrice) => `${p.from ? 'from ' : ''}${p.hour ? p.amount : p.amount.toLowerCase()}${p.hour ? ' an hour' : ''}`;

/** What a place says of itself: what's there and how far, when it's next free, and what an hour costs. The last two are left
 * out when the API doesn't say (an older one doesn't say whether prices vary, and its price is said alone), and `fresh` is false for the phone's own copy, which can't know who's booked since. */
export function placeSays(p: PlaceCard, part: 'tonight' | 'today', now: number, fresh: boolean, km: (v: number | null) => number | undefined): { what: string; free?: string; bookable: boolean; price?: PlacePrice } {
  const all = p.stations.split(', ').filter(Boolean);
  const what = [all.length > 1 ? `${all[0]} and ${all.length - 1} more` : all[0], kmWords(km(p.distanceKm))].filter(Boolean).join(', ');
  const from = p.freeFrom ? Date.parse(p.freeFrom) : undefined;
  const free = !fresh || p.freeFrom === undefined ? undefined : from === undefined ? `Full ${part}` : from >= now ? `Free from ${clock(from)}` : undefined;
  return { what, ...(free && { free }), bookable: fresh && from !== undefined && from >= now, ...(p.fromPaise !== undefined && { price: priceOf(p.fromPaise, p.pricesVary === true) }) };
}

/** "Next: Founders’ Brunch, tomorrow 11 AM". Its time never breaks across lines. */
export const nextLine = (title: string, at: number, now: number) =>
  `Next: ${title}, ${startWords(at, now).replace(/^(Tonight|Today|Tomorrow)/, (w) => w.toLowerCase()).replace(/ /g, '\u00a0')}`;
