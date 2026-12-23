// Money and time as the HQ app takes and shows them, pure for Node's tests (format.test.ts).
import { whole } from '@orbit/mobile/format';

/** India's date and time, whatever the phone's zone: "Sat 21 Nov · 6:00 PM". */
export { indiaWhen as when } from '@orbit/contract';

/**
 * Typed rupees as whole paise, read off the text, never through a float: "610.00" and "610" are 61000, "0.1" is 10,
 * "1,234.5" and "12,34,567" group with commas. A comma is only ever grouping, ending in three digits: a phone set to a
 * comma decimal sends "610,50", which is refused rather than read as ₹61,050. Null when refused: empty, a minus,
 * letters, more than two decimals, a stray comma, or more than `max` paise (what's left to refund, say). Zero passes; a
 * caller that needs more says so.
 */
export function paise(text: string, max = Number.MAX_SAFE_INTEGER): number | null {
  const m = /^(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{0,2}))?$/.exec(text.trim());
  if (!m) return null;
  const n = Number(m[1]!.replaceAll(',', '')) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(n) && n <= max ? n : null;
}

/** Paise as rupees with Indian grouping, paise only when there are some: ₹12,34,567, ₹1,234.50, −₹950. */
export function inr(p: number): string {
  const a = Math.abs(p);
  const rest = a % 100;
  const s = `₹${whole(Math.floor(a / 100))}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
  return p < 0 ? `−${s}` : s;
}
