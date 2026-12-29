// Numbers as Orbit HQ and the partner apps show them. Pure, so node:test runs it (format.test.ts).

export type Change = { text: string; dir: 'up' | 'down' | 'flat' };

const CAP = 999; // past +999% the number says nothing more

/** This week against last week: "+12%", "−4%" (a real minus sign) or "0%". Null when there is no last week to compare. */
export function changeOf(now: number, last?: number | null): Change | null {
  if (!last) return null;
  const pct = Math.min(Math.round(((now - last) / last) * 100), CAP);
  if (pct > 0) return { text: `+${pct}%`, dir: 'up' };
  if (pct < 0) return { text: `−${-pct}%`, dir: 'down' };
  return { text: '0%', dir: 'flat' }; // also a rounded -0
}

// Indian short form: lakh (1,00,000) and crore (1,00,00,000), with k below a lakh, as Indian apps write them.
const UNITS = [
  { at: 1e7, sign: 'Cr' },
  { at: 1e5, sign: 'L' },
  { at: 1e3, sign: 'k' },
] as const;

/** A count as Home shows it: 950, 12.4k, 1.84L, 2.3Cr. Whole below a thousand, else three figures with the zeros after
 * the point dropped. A real minus sign. */
export function short(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const minus = n < 0 ? '−' : '';
  let v = Math.round(Math.abs(n));
  if (v < 1000) return `${minus}${v}`;
  v = Number(v.toPrecision(3)); // round first, so 99,950 reads 1L and not 100k
  const unit = UNITS.find((u) => v >= u.at)!;
  return `${minus}${Number((v / unit.at).toFixed(2))}${unit.sign}`;
}

/** Paise as rupees in the short form: ₹950, ₹26.3k, ₹1.84L, ₹2.3Cr. */
export function rupees(paise: number): string {
  const s = short(paise / 100);
  return s.startsWith('−') ? `−₹${s.slice(1)}` : `₹${s}`;
}

/** A whole count with Indian grouping, the last three figures then twos: 950, 4,812, 1,84,300, 1,00,00,000. A real minus
 * sign. Written out, not Intl, which Hermes may lack. */
export function whole(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const v = Math.round(Math.abs(n));
  const digits = String(v);
  const head = digits.slice(0, -3);
  const grouped = head ? `${head.replace(/\B(?=(\d{2})+$)/g, ',')},${digits.slice(-3)}` : digits;
  return v && n < 0 ? `−${grouped}` : grouped;
}

/** Paise as whole rupees with Indian grouping: ₹1,84,300, −₹950. */
export function rupeesWhole(paise: number): string {
  const s = whole(paise / 100);
  return s.startsWith('−') ? `−₹${s.slice(1)}` : `₹${s}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A dashboard day ("2026-11-07") as a chart's axis says it: "7 Nov". */
export function dayLabel(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return m && d && m <= 12 ? `${d} ${MONTHS[m - 1]}` : day;
}

/** A time of day in India as a line says it: "6:40 PM" ("No signal · As of 6:40 PM"). */
export function clock(at: Date): string {
  const d = new Date(at.getTime() + 330 * 60_000); // India is UTC+5:30, wherever the phone's clock is set
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** "1 refund", "2 refunds": the word after a count. */
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

// A number in a short UI line: a count, ₹ amount, %, time, phone number or date ("Sun 6 Dec", "7 December 2026"); not
// digits inside a word or an email address. A masked amount (amounts.ts) is one too. Captured, so split keeps it.
const FIGURE =
  /([−+]?₹••,•••|(?<![\w@.])(?<![A-Za-z]-)(?:(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) )?[−+<]?₹?\d(?:[\d,.: ]*\d)?(?:%|k|L|Cr)?(?: (?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b(?: \d{4})?)?(?![\w@]|\.\w))/;

/** A short line cut into words and numbers, the numbers at the odd places, so each can be set in Inverter (parts.tsx's
 * Figures). Joined back, it's the line as it was. */
export const figureParts = (text: string) => text.split(FIGURE);
