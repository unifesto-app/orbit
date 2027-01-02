// How Home says when and where (APP54), India time and as its drawings have it: "Tonight 8 PM" then "to 1 AM", "Sun 3 Jan,
// 5 PM", "Lakeside Dome, Gachibowli," then "1.9 km". A night runs on to 5 in the morning, as a pass's colours do
// (src/look/sizes.ts). Pure, so words.test.ts runs it on Node.
import { indiaDay } from '../status.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const IST = 330 * MIN;
const hourAt = (at: number) => new Date(at + IST).getUTCHours();
const dayAt = (at: number) => Math.floor((at + IST) / DAY);

/** The day a moment belongs to, numbered: 1 AM is still the night before. */
export const nightOf = (at: number) => dayAt(at - 5 * HOUR);

/** "8 PM", "8:30 PM". */
export function clock(at: number): string {
  const d = new Date(at + IST);
  const [h, m] = [d.getUTCHours(), d.getUTCMinutes()];
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "Tonight" from 5 PM and till 5 in the morning, "Today", "Tomorrow", else the date: "Sun 3 Jan". */
export function dayWord(at: number, now: number): string {
  const late = hourAt(at) >= 17 || hourAt(at) < 5;
  if (nightOf(at) === nightOf(now) && late) return 'Tonight';
  const days = dayAt(at) - dayAt(now);
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : indiaDay(new Date(at).toISOString());
}

/** A day and a time together: "Tonight 8 PM", "Sun 3 Jan, 5 PM". */
export function startWords(at: number, now: number): string {
  const day = dayWord(at, now);
  return `${day}${/\d/.test(day) ? ',' : ''} ${clock(at)}`;
}

/** When something starts and until when: a time, or a day for what goes on past its first night ("to Mon 25 Jan"). */
export function whenWords(start: number, end: number | undefined, now: number): { start: string; until?: string } {
  const until = end === undefined || end <= start ? undefined : nightOf(end - 1) > nightOf(start) ? indiaDay(new Date(end - 1).toISOString()) : clock(end);
  return { start: startWords(start, now), ...(until && { until: `to ${until}` }) };
}

/** How far it is: "1.9 km". Nothing for one that isn't known. */
export const kmWords = (km: number | undefined) => (km === undefined ? undefined : `${Math.max(0.1, km).toFixed(1).replace(/\.0$/, '')} km`);

/** Where it is, each name once: the venue, its area, and its city too when that isn't where they are. */
export const placeWords = (e: { venue: string; area: string; city?: string }, city: boolean) =>
  [...new Set([e.venue, e.area, ...(city && e.city ? [e.city] : [])].filter(Boolean))].join(', ');

/** Signed out, Sign in and Account both stand beside the place in Home's header. `grown` is how large the text is, 0 to 1. On
 * a narrow phone its second line is the shorter 'Everywhere' ('short'); narrower still its words stand alone ('words'). */
export const placeRoom = (width: number, grown: number): 'all' | 'short' | 'words' => (width < 345 + 55 * grown ? 'words' : width < 380 + 80 * grown ? 'short' : 'all');

/** How long till something starts: "In 25 min", "In 2 h 30 min", and from a day away "In 2 days". Nothing once it has. */
export function inWords(at: number, now: number): string | undefined {
  const mins = Math.ceil((at - now) / MIN);
  if (mins <= 0) return undefined;
  if (mins >= 24 * 60) {
    const days = dayAt(at) - dayAt(now);
    return `In ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const [h, m] = [Math.floor(mins / 60), mins % 60];
  return `In ${[h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ')}`;
}
