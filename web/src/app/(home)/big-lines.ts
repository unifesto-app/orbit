import { type BigEvent, type EventCard, formatPrice, indiaDay as day } from "@orbit/contract";

// Big ones coming up's lines (plan F48 W8, 10 Dec 2026), in India time. Pure, so big.test.ts runs it on Node; big.tsx draws them.

/** "312 of 400 taken" (its two counts) and its bar, only when every tier is capped and a quarter or more is taken (open
 * question 7). */
export function seats(e: Pick<BigEvent, "tiers" | "taken">): { taken: string; total: string; pct: number } | null {
  if (!e.tiers.length || e.tiers.some((t) => t.quantity === null)) return null;
  const total = e.tiers.reduce((n, t) => n + (t.quantity ?? 0), 0);
  if (total <= 0 || e.taken / total < 0.25) return null;
  const n = (x: number) => x.toLocaleString("en-IN");
  return { taken: n(e.taken), total: n(total), pct: Math.min(100, Math.floor((e.taken / total) * 100)) }; // floor: the bar is full only when it's full
}

const weekday = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long" });
const index = (at: string) => Math.floor((Date.parse(at) + 330 * 60_000) / 86_400_000); // festDays' India day

/** Under the big date: "Dec · Thursday", "Jan · Sat and Sun", "Jan · Fri to Sun" (the start's month). */
export function bigWhen(startsAt: string, endsAt: string): string {
  const [a, b] = [day(startsAt), day(endsAt)]; // "Fri 2 Jan"
  const n = index(endsAt) - index(startsAt) + 1;
  const short = (d: string) => d.slice(0, d.indexOf(" "));
  const month = a.slice(a.lastIndexOf(" ") + 1);
  if (n <= 1) return `${month} · ${weekday.format(new Date(startsAt))}`;
  return `${month} · ${short(a)} ${n === 2 ? "and" : "to"} ${short(b)}`;
}

/** "₹499", "Free", or "From ₹1,499" when some tier costs more (never "From Free"). */
export function bigPrice(e: Pick<EventCard, "pricePaise" | "tiers">): string {
  const lo = e.pricePaise ?? 0;
  return `${lo > 0 && e.tiers.some((t) => t.pricePaise > lo) ? "From " : ""}${formatPrice(lo)}`;
}
