// What only the Console's Week needs (WEB47, UI pattern 27): its address, its lines in px and where the popover sits, worked
// out here so they're tested without a browser. The days, lanes and words are the contract's (contract/src/week.ts), which
// Play Partner's Week reads too.

// ---------- Days in the address ----------
/** A day from the address, or undefined for anything that isn't a real one the API takes. */
export function dayParam(x: unknown) {
  if (typeof x !== "string" || !/^2[01]\d\d-\d\d-\d\d$/.test(x) || x > "2100-01-01") return undefined;
  const t = Date.parse(`${x}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === x ? x : undefined;
}
/** Noon that day: always in the day's own opening, as the one before closes by 6 AM. What GET …/day takes. */
export const noonOf = (key: string) => `${key}T12:00:00+05:30`;

/** An hour's height on the page, in px; the stylesheet's --hour is set from it. */
export const HOUR_PX = 56;
/** How many of a block's 16px lines go to who and to the rest: half an hour has one line, for both. */
export function linesIn(height: number) {
  const all = Math.floor((height * HOUR_PX - 8) / 16);
  const who = all > 3 ? 2 : 1;
  return { who, rest: all - who };
}

// ---------- The popover ----------
type Rect = { left: number; top: number; width: number; height: number };
const GAP = 10;
/**
 * The popover's corner beside its block, on screen: to the right, else the left, else under it, else over it. All in the
 * window's own coordinates.
 */
export function place(at: Rect, pop: { width: number; height: number }, win: { width: number; height: number }) {
  const inX = (x: number) => Math.max(GAP, Math.min(x, win.width - GAP - pop.width));
  const inY = (y: number) => Math.max(GAP, Math.min(y, win.height - GAP - pop.height));
  const right = at.left + at.width + GAP;
  const left = at.left - GAP - pop.width;
  if (right + pop.width <= win.width - GAP) return { left: right, top: inY(at.top) };
  if (left >= GAP) return { left, top: inY(at.top) };
  const under = at.top + at.height + GAP;
  return { left: inX(at.left), top: under + pop.height <= win.height - GAP ? under : inY(at.top - GAP - pop.height) };
}
