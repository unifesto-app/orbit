import { type EventLanguage, formatPrice, indiaDay, languagesLine, type PublicEvent } from "@orbit/contract";

// Dates, times, runtimes, prices and languages as the redesign writes them (heyorbit.in redesign, 7 Dec 2026), in India time
// (UTC+5:30, no summer time) whatever the reader's clock: "Sun 14 Dec, 7 pm", "Sat 13 to Sun 14 Dec". Pure, so
// format.test.ts runs it on Node.

/** "7 pm", "7:30 pm", "12 am". */
export function time(at: string): string {
  const d = new Date(Date.parse(at) + 330 * 60_000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
}

/** "7 PM", "7:30 PM": the Event page's times, as its boards draw them (plan F51, 16 Dec 2026). Home and Explore keep
 * "7 pm". */
export const timeUp = (at: string) => time(at).toUpperCase();

/** "Sun 14 Dec", India's day. */
export const day = indiaDay;

/** Home's date column: "14" over "Sun", India's day. */
export function dateParts(at: string): { date: string; weekday: string } {
  const [weekday = "", date = ""] = day(at).split(" ");
  return { date, weekday };
}

/** "Sun 14 Dec, 7 pm". */
export const when = (at: string) => `${day(at)}, ${time(at)}`;

/** Whether it starts and ends on one India day. */
export const oneDay = (startsAt: string, endsAt: string) => day(startsAt) === day(endsAt);

/** "Sat 13 to Sun 14 Dec", or "Wed 31 Dec to Thu 1 Jan" across a month. */
export function days(startsAt: string, endsAt: string): string {
  const [a, b] = [day(startsAt), day(endsAt)];
  const month = (s: string) => s.slice(s.lastIndexOf(" "));
  return `${month(a) === month(b) ? a.slice(0, a.lastIndexOf(" ")) : a} to ${b}`;
}

/** A fest's days: "One day, 10 am to 11 pm", or "3 days, Fri 27 to Sun 29 Nov" (India's calendar days). */
export function festDays(startsAt: string, endsAt: string): string {
  if (oneDay(startsAt, endsAt)) return `One day, ${time(startsAt)} to ${time(endsAt)}`;
  const n = (at: string) => Math.floor((Date.parse(at) + 330 * 60_000) / 86_400_000);
  return `${n(endsAt) - n(startsAt) + 1} days, ${days(startsAt, endsAt)}`;
}

/** "45 min", "90 min", "2 hours", "2.5 hours": minutes up to two hours unless it's whole hours. */
export function runtime(startsAt: string, endsAt: string): string {
  const mins = Math.round((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000);
  if (mins < 60 || (mins <= 120 && mins % 60)) return `${mins} min`;
  const h = Math.round(mins / 30) / 2;
  return `${h} hour${h === 1 ? "" : "s"}`;
}


/** Its tickets' prices: "Free", "₹199", or "₹199 to ₹299". */
export function priceRange(tiers: readonly { pricePaise: number }[]): string {
  if (!tiers.length) return formatPrice(0);
  const p = tiers.map((t) => t.pricePaise);
  const [lo, hi] = [Math.min(...p), Math.max(...p)];
  return lo === hi ? formatPrice(lo) : `${formatPrice(lo)} to ${formatPrice(hi)}`;
}

/** "Kabir Mehta" → "KM". */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0]!.toUpperCase()) // [...w]: a whole emoji, not half of one
    .join("");

type Place = { venue: string; address: string; lat: number | null; lng: number | null };

/** Google Maps directions to a place: its point when it has one, else its name and address. */
export const directions = (p: Place) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.lat !== null ? `${p.lat},${p.lng}` : `${p.venue}, ${p.address}`)}`;

/** A Google Calendar entry for an event, start to end: the browser's or the phone's calendar, nothing to install. */
export function calendarLink(e: { title: string; startsAt: string; endsAt: string; place: Place | null }): string {
  const stamp = (at: string) => new Date(at).toISOString().replace(/[-:]|\.\d{3}/g, "");
  const where = e.place ? `&location=${encodeURIComponent(`${e.place.venue}, ${e.place.address}`)}` : "";
  return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${stamp(e.startsAt)}/${stamp(e.endsAt)}${where}`;
}

/** What's spoken or sung, on any event: "Telugu and English", "No words", or what an older app typed for comedy; "" for none. */
export const languageOf = (e: { languages?: readonly EventLanguage[]; details: PublicEvent["details"] }) => languagesLine(e.languages) || (e.details.language ?? "");

const CODES = { telugu: "te", hindi: "hi", english: "en", urdu: "ur" } as const;
/** The languages for schema.org's inLanguage, ["te", "en"]; undefined for none said or No words. */
export function inLanguage(l: readonly EventLanguage[] | undefined) {
  const codes = (l ?? []).flatMap((x) => (x === "none" ? [] : CODES[x]));
  return codes.length ? codes : undefined;
}
