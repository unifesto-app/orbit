// When a plan is the day's own, and when it's time for the door: one rule for the widgets, the Live Activity (plan.ts) and
// Home's pocket (src/home/plans.ts).
import { indiaMidnight } from '../booking.ts';

const HOUR = 3_600_000;
/** From the midnight its day begins, and for as long as it's on. */
export const isTheDay = (start: number, now: number) => start <= now || indiaMidnight(start) === indiaMidnight(now);
/** The door is an hour before it starts. */
export const doorAt = (start: number) => start - HOUR;
export const atDoor = (start: number, now: number) => now >= doorAt(start);
