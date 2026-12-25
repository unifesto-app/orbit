/** Where a scroll that ended at `y` goes on to (Stage, live.tsx): between two of `stops` (ascending), the next one the way
 * it was going; on one, or past the last, nowhere (null). "On" is within 2px, since a zoomed page lands on fractions. */
export function settleTo(y: number, stops: number[], down: boolean) {
  const i = stops.findIndex((at, n) => y > at + 2 && y < stops[n + 1] - 2);
  return i < 0 ? null : stops[down ? i + 1 : i];
}
