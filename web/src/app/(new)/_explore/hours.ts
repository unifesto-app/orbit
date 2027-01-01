import { formatPrice, type PublicSlots, slotPrice } from "@orbit/contract";
import { startsFor } from "../../(home)/slots.ts";
import { timeUp } from "../../format.ts";

// Play at's rules (docs/design/website/explore/explore-play-hours.html), pure so explore-hours.test.ts runs them on Node:
// an evening's seven hours, and how each place stands at each of them.

const HOUR = 3_600_000;

/** 5 PM to 11 PM, by the clock's own hour. Every one keeps its place, whatever is free. */
export const HOURS = [17, 18, 19, 20, 21, 22, 23] as const;

/** A place at one hour. `at` and `station`: the hour its link picks on its own page, none when there's nothing to pick. */
export type Stand = { free: boolean; says: string; price: string | null; at?: string; station?: string };

/** When an hour of the slots' own day starts. */
const starts = (day: string, hour: number) => Date.parse(`${day}T00:00:00+05:30`) + hour * HOUR;
const clock = (t: number) => timeUp(new Date(t).toISOString());

/** How a place stands at each of the seven hours: "Free till 11 PM", "Taken, free from 10 PM", "Full tonight", with the
 * price of the hour it names. Where two stations can take an hour it's the API's first, as its link opens that one. */
export function evening(slots: PublicSlots, now: number, tonight: string): Stand[] {
  const open = HOURS.map((h) => {
    const t = starts(slots.day, h);
    const station = t > now ? slots.stations.find((s) => startsFor(s, 1).some((x) => x.at === t && x.free >= 1)) : undefined;
    return station ? { t, station: station.id, price: formatPrice(slotPrice(station, t, 1)) } : null;
  });
  const pick = (o: NonNullable<(typeof open)[number]>) => ({ price: o.price, at: new Date(o.t).toISOString(), station: o.station });
  return open.map((o, i) => {
    if (o) {
      const shut = open.findIndex((x, k) => k > i && !x);
      return { free: true, says: `Free till ${clock(shut < 0 ? starts(slots.day, 24) : starts(slots.day, HOURS[shut]!))}`, ...pick(o) };
    }
    const next = open.find((x, k) => k > i && x);
    if (next) return { free: false, says: `Taken, free from ${clock(next.t)}`, ...pick(next) };
    // Nothing later, but something before it
    const last = open.findLast((x, k) => k < i && x);
    if (last) return { free: false, says: `Taken, free till ${clock(last.t + HOUR)}`, ...pick(last) };
    return { free: false, says: slots.opening ? `Full ${tonight}` : `Closed ${tonight}`, price: null };
  });
}

/** The evening Play at shows: tonight's while any place has an hour free, else tomorrow's; null with none on either.
 * `read` gets every place for a day, null for one that failed. All failing is a failed read, never a full night. */
export async function nextEvening<V extends { stands: readonly Stand[] }>(read: (tomorrow: boolean) => Promise<(V | null)[]>, tomorrow: boolean): Promise<{ tomorrow: boolean; places: V[] } | null> {
  for (const next of tomorrow ? [true] : [false, true]) {
    const all = await read(next);
    const places = all.filter((v) => v !== null);
    if (all.length && !places.length) throw new Error("No place's hours could be read");
    if (places.some(anyFree)) return { tomorrow: next, places };
  }
  return null;
}

export const anyFree = (v: { stands: readonly Stand[] }) => v.stands.some((s) => s.free);

/** How many places are free at each hour. */
export const freeAt = (places: readonly { stands: readonly Stand[] }[]) => HOURS.map((_, i) => places.filter((v) => v.stands[i]!.free).length);

/** The hour it opens on: the next with something free, or the first when nothing is. */
export const opensOn = (free: readonly number[]) => Math.max(free.findIndex((n) => n > 0), 0);
