import { formatPrice, type PlaceCard, type PublicSlots, type StationRow } from "@orbit/contract";

// Play by the hour's rules (plan F48 W5), pure so slots.test.ts runs them on Node.

const DAY = 86_400_000;
const IST = 330 * 60_000;

/** At most k of the list, a different k each India day (consecutive, wrapping); the whole list when it's that short. */
export function rotate<T>(list: T[], now: number, k = 6): T[] {
  if (list.length <= k) return list;
  const start = (Math.floor((now + IST) / DAY) * k) % list.length;
  return Array.from({ length: k }, (_, i) => list[(start + i) % list.length]!);
}

/** The first 3 starts still ahead where some station takes a 1-hour booking: the step at T and every step inside the
 * hour after it listed free (the API lists every step to the last before closing, so not every listed step is a start). */
export function nextFree(slots: PublicSlots, now: number): string[] {
  const starts = new Map<number, string>();
  for (const st of slots.stations) {
    const free = new Set(st.free.filter((f) => f.free >= 1).map((f) => Date.parse(f.at)));
    for (const f of st.free) {
      const t = Date.parse(f.at);
      if (t <= now || starts.has(t)) continue;
      let ok = true;
      for (let s = t; s < t + 3_600_000; s += st.step * 60_000) if (!free.has(s)) ok = false;
      if (ok) starts.set(t, f.at);
    }
  }
  return [...starts].sort((a, b) => a[0] - b[0]).slice(0, 3).map(([, at]) => at);
}

/** The lowest price an hour, in paise, peak or off-peak; null with no stations. */
export function fromPrice(stations: StationRow[]): number | null {
  const p = stations.flatMap((s) => [s.pricePaise, ...(s.offPeak ? [s.offPeak.pricePaise] : [])]);
  return p.length ? Math.min(...p) : null;
}

/** "2026-12-31" → "2027-01-01". */
export const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);

/** India's date of an instant, "YYYY-MM-DD". */
export const indiaDate = (now: number) => new Date(now + IST).toISOString().slice(0, 10);

const and = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** One venue's row: its next starts today, else on its next day ("Tomorrow" only when that's a later India date than
 * now's, so an opening still running after midnight isn't called tomorrow); null with neither. `read` gets its slots,
 * given "" or "?day=…". */
export async function venueRow(p: PlaceCard, read: (query: string) => Promise<PublicSlots>, now: number) {
  let res = await read("");
  let starts = nextFree(res, now);
  if (!starts.length) {
    res = await read(`?day=${nextDay(res.day)}`);
    starts = nextFree(res, now);
  }
  if (!starts.length) return null;
  const paise = fromPrice(res.stations);
  const names = and.format([...new Set(res.stations.map((s) => s.name))]);
  return {
    id: p.id,
    slug: p.slug,
    name: p.name,
    banner: p.banner,
    line: p.area ? `${names} · ${p.area}` : names,
    price: paise === null ? null : paise === 0 ? "Free" : `From ${formatPrice(paise)} an hour`,
    starts,
    tomorrow: res.day > indiaDate(now),
  };
}
