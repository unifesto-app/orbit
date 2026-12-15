import { span, type WhenChip } from "@orbit/contract";

const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;

/** India's day of the month at a moment. */
const date = (t: number) => new Date(t + IST).getUTCDate();

/** The When row's dates in India time (plan F48 W15): Today "10", This weekend "12–13" (on a Sunday "13"), Next 7 days
 * "10–16", an en dash between, one day when start and end are the same. Pure, so explore-dates.test.ts runs it on Node. */
export function whenDates(now: number): Record<WhenChip, string> {
  const range = (from: number, to: number) => (date(from) === date(to) ? `${date(from)}` : `${date(from)}–${date(to)}`);
  const [from, to] = span("weekend", now);
  return { today: `${date(now)}`, weekend: range(from, to - 1), week: range(now, now + 6 * DAY) };
}
