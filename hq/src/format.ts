// Numbers as Orbit HQ shows them. Pure, so node:test runs it (format.test.ts).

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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A dashboard day ("2026-11-07") as a chart's axis says it: "7 Nov". */
export function dayLabel(day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return m && d && m <= 12 ? `${d} ${MONTHS[m - 1]}` : day;
}

/** "1 refund", "2 refunds": the word after a count. */
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
