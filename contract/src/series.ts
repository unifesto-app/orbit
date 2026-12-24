// A series' dates and its label (EVENT16, plan F42 B14), pure so the API and the apps agree. Times are India's: one zone,
// no daylight saving, so every date keeps the first one's time of day and length.

const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;

// At most this many of a series' dates are upcoming at once: publish makes up to 12, "Add dates" tops it back up.
export const SERIES_AHEAD = 12;

type Rule = { every: "week" | "month"; until?: string | Date | null; count?: number | null };

// Date k of a series starting at `start`: k weeks on, or k months on the same India day, the month's last day when it
// has fewer days (31 Jan, 28 or 29 Feb, 31 Mar).
const nth = (start: Date, every: Rule["every"], k: number) => {
  if (every === "week") return new Date(start.getTime() + k * 7 * DAY);
  const d = new Date(start.getTime() + IST);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + k;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d.getUTCDate(), last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds()) - IST);
};

/** Dates `from` to `from + n - 1` of the rule (0 is the first, on `start`), within its end: its count, or a start on or before `until`. */
export function datesOf(start: Date, end: Date, rule: Rule, from: number, n: number) {
  const out: { index: number; startsAt: Date; endsAt: Date }[] = [];
  const until = rule.until ? new Date(rule.until).getTime() : null;
  for (let k = from; k < from + n; k++) {
    if (rule.count != null && k >= rule.count) break;
    const s = nth(start, rule.every, k);
    if (until !== null && s.getTime() > until) break;
    out.push({ index: k, startsAt: s, endsAt: new Date(s.getTime() + end.getTime() - start.getTime()) });
  }
  return out;
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Every Friday", "Every month on the 5th"; a series on the 31st falls on every month's last day. */
export function repeatLabel(every: Rule["every"], startsAt: string | Date) {
  const d = new Date(new Date(startsAt).getTime() + IST);
  if (every === "week") return `Every ${WEEKDAYS[d.getUTCDay()]}`;
  return d.getUTCDate() === 31 ? "Every month on the last day" : `Every month on the ${ordinal(d.getUTCDate())}`;
}
