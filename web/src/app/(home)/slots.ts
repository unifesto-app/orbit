import { formatPrice, type PlaceCard, type StationRow } from "@orbit/contract";

// Play by the hour's rules (plan F48 W5), pure so slots.test.ts runs them on Node.

const DAY = 86_400_000;
const IST = 330 * 60_000;

/** At most k of the list, a different k each India day (consecutive, wrapping); the whole list when it's that short. */
export function rotate<T>(list: T[], now: number, k = 6): T[] {
  if (list.length <= k) return list;
  const start = (Math.floor((now + IST) / DAY) * k) % list.length;
  return Array.from({ length: k }, (_, i) => list[(start + i) % list.length]!);
}

/** The lowest price an hour, in paise, peak or off-peak; null with no stations. */
export function fromPrice(stations: StationRow[]): number | null {
  const p = stations.flatMap((s) => [s.pricePaise, ...(s.offPeak ? [s.offPeak.pricePaise] : [])]);
  return p.length ? Math.min(...p) : null;
}

/** The starts a booking of `hours` can take on one station: every start whose steps (30 or 60 minutes) are all still on
 * the API's list, so it ends by closing, with the fewest free across them. As app/src/slots.ts; keep the two in step. */
export function startsFor(s: { step: number; free: readonly { at: string; free: number }[] }, hours: number): { at: number; free: number }[] {
  const by = new Map(s.free.map((f) => [Date.parse(f.at), f.free]));
  const steps = (hours * 60) / s.step;
  return s.free.flatMap((f) => {
    const at = Date.parse(f.at);
    let free = Infinity;
    for (let i = 0; i < steps; i++) {
      const n = by.get(at + i * s.step * 60_000);
      if (n === undefined) return [];
      free = Math.min(free, n);
    }
    return [{ at, free }];
  });
}

/** "2026-12-31" → "2027-01-01". */
export const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

/** India's date of an instant, "YYYY-MM-DD". */
export const indiaDate = (now: number) => new Date(now + IST).toISOString().slice(0, 10);

const and = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** "5-a-side football and Box cricket · Gachibowli"; what's missing is left out. */
export const stationLine = (stations: { name: string }[], area: string) => [and.format([...new Set(stations.map((s) => s.name))]), area].filter(Boolean).join(" · ");

/** A place's card: what it has and where, and its lowest price. */
export function placeCard(p: PlaceCard, stations: StationRow[]) {
  const paise = fromPrice(stations);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    banner: p.banner,
    line: stationLine(stations, p.area),
    price: paise === null ? null : paise === 0 ? "Free" : `From ${formatPrice(paise)} an hour`,
  };
}
