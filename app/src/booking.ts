// The rules behind the booking screens (owner, 19 Nov 2026: "Booking screens"), pure so booking.test.ts runs them on
// Node. Event tickets (Booking doc) and slots at places to play (Play doc):
// - Slot times: a pitch or court is booked whole, starting on the hour; a gaming station starts every 30 minutes, as many
//   as are free (Play 7, 19).
// - A slot is held for 10 minutes while you pay (Play 17); when the hold runs out you can ask to hear if it frees up,
//   once (Play 18).
// Times are India time (UTC+5:30, no summer time), as the rest of the app writes them. Kept free of other app modules
// so Node can run it on its own.
import { type Answer, Names, type Question, TeamName, type TeamSize, type TierCard, YES_NO } from '@orbit/contract';

import type { Venue } from './kinds';

const IST = 330 * 60_000;
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** How long a slot is held while you pay. */
export const HOLD_MS = 10 * MIN;
/** The longest booking one person makes, in hours (a picker's limit, not a rule from the docs). */
export const MAX_HOURS = 4;

const india = (at: number) => new Date(at + IST);
/** Midnight in India on the day that holds `at`. */
export const indiaMidnight = (at: number) => at - ((at + IST) % DAY);
/** "Sat 21 Nov". */
export const dayLabel = (at: number) => {
  const d = india(at);
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
};
/** "6:30 PM". */
export const timeLabel = (at: number) => {
  const d = india(at);
  const h = d.getUTCHours();
  return `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

// What a booking costs (each half hour at its own rate, co-op shared): in the contract, so the API charges the same.
export { slotPrice } from '@orbit/contract';

/**
 * The ticket's line (Play): "3 × PC, Sat 21 Nov, 6:30 to 8:30 PM"; a whole pitch or court has no count. The start
 * keeps its AM or PM when the end's differs: "11:00 AM to 1:00 PM".
 */
export function slotLine(v: Venue, s: { name: string; unit: readonly string[] }, start: number, hours: number, count = 1): string {
  return `${slotWhat(v, s, count)}, ${slotWhen(start, hours)}`;
}
/** slotLine's first half: "3 × PC", or a pitch's name. */
export const slotWhat = (v: Venue, s: { name: string; unit: readonly string[] }, count = 1) =>
  v.kind === 'gaming' ? `${count} × ${s.unit[0]}` : s.name;
/** slotLine's day and times, "Sat 21 Nov, 6:30 to 8:30 PM": the part set in figures. */
export const slotWhen = (start: number, hours: number) => `${dayLabel(start)}, ${slotTimes(start, start + hours * HOUR)}`;
/** "6:30 to 8:30 PM". */
export function slotTimes(start: number, end: number): string {
  const [from, to] = [timeLabel(start), timeLabel(end)];
  return `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} to ${to}`;
}

/** What's left of a hold, in ms (0 once it's run out). */
export const holdLeft = (heldAt: number, now: number) => Math.max(HOLD_MS - (now - heldAt), 0);
/** "9:05". */
export const mmss = (ms: number) => `${Math.floor(ms / MIN)}:${String(Math.floor((ms % MIN) / 1000)).padStart(2, '0')}`;
/** What's left of a hold as a screen reader says it, rounded up so it's always true: "less than 5 minutes". */
export function holdSaid(ms: number) {
  const m = Math.floor(ms / MIN);
  return m ? `less than ${m + 1} minutes` : 'less than a minute';
}

/**
 * An event's ticket types as the booking sheet lists them (one type per booking, Booking doc). `off` says why one
 * can't be picked now, shown instead of a stepper, the first that holds: Opens <day> (sales not started), Closed (sales
 * over), Sold out. `max` is the most one booking takes: the type's per-person limit, and the seats left when it counts
 * them; 1 with a `minAge` (18+ and 21+ are one each, Booking d14). Paid types book too, through checkout (X3).
 * A hackathon's team ticket (`team`, APP23) books a whole team, so it's never fewer than `min`, whatever the event's age:
 * each teammate claims their own seat.
 */
export function liveTiers(tiers: readonly TierCard[], now: number, minAge?: number | null) {
  return tiers.map((t) => ({
    id: t.id,
    name: t.name,
    pricePaise: t.pricePaise,
    team: t.team,
    min: t.team?.min ?? 1,
    max: Math.max(Math.min(t.team?.max ?? t.perPersonLimit, t.left ?? 10, minAge && !t.team ? 1 : 10), 0),
    off:
      t.salesStartAt && Date.parse(t.salesStartAt) > now
        ? `Opens ${dayLabel(Date.parse(t.salesStartAt))}`
        : t.salesEndAt && Date.parse(t.salesEndAt) <= now
          ? 'Closed'
          : t.left !== null && t.left <= 0
            ? 'Sold out'
            : undefined,
  }));
}

/** Where a tap on a type's stepper lands: 0, then its smallest booking up; one under the smallest is 0. */
export const stepTo = (from: number, to: number, min: number) => (to >= min ? to : to > from ? min : 0);
/** A pick held to what its type takes now, after the event is read again. */
export const held = (n: number, t: Pick<ReturnType<typeof liveTiers>[number], 'min' | 'max' | 'off'>) => (!n || t.off || t.max < t.min ? 0 : Math.min(Math.max(n, t.min), t.max));

// A hackathon's teams (APP23).
/** "Team of 2 to 4", "Team of 3". */
export const teamLine = (s: TeamSize) => `Team of ${s.min === s.max ? s.min : `${s.min} to ${s.max}`}`;
/** The team's name as it's sent and shown, or undefined while it isn't one the API takes. */
export const teamNameOf = (typed: string) => TeamName.safeParse(cleanNames([typed])[0]).data;

// Who a fest's booker is bringing (Booking d13, APP18): a name for everyone but them.
/** A field per other person, in order, from everything typed so far, so fewer and then more again keeps the names. */
export const nameSlots = (typed: readonly (string | undefined)[], count: number) => Array.from({ length: Math.max(count - 1, 0) }, (_, i) => typed[i] ?? '');
/** The names as they're sent and shown: trimmed, a pasted tab or line break a space. */
export const cleanNames = (slots: readonly string[]) => slots.map((n) => n.replace(/\p{Cc}+/gu, ' ').trim());
/** Whether every field is filled, as the API takes them. */
export const namesReady = (slots: readonly string[]) => Names.safeParse(cleanNames(slots)).success;

// What the host asks when someone books (EVENT18): answered once a booking, under the question's words as they were shown.
/** A question as the public event gives it. */
export type Asked = Omit<Question, 'off'>;
/** What can be picked, as it's sent, or null for a short answer. */
export const choicesOf = (q: Asked): readonly string[] | null => (q.kind === 'text' ? null : q.kind === 'yesno' ? YES_NO : (q.choices ?? []));
/** A pick as it's shown: "yes" reads Yes. */
export const answerSaid = (answer: string) => (answer === 'yes' ? 'Yes' : answer === 'no' ? 'No' : answer);
/** What's typed or picked for a question; '' once the host changed its words or took that choice away. */
export function answerTo(q: Asked, typed: readonly Answer[]) {
  const answer = typed.find((a) => a.q === q.id && a.ask === q.ask)?.answer ?? '';
  return choicesOf(q)?.includes(answer) === false ? '' : answer;
}
/** Everything typed so far with this one's answer in it; '' clears it. */
export const withAnswer = (typed: readonly Answer[], q: Asked, answer: string): Answer[] => [...typed.filter((a) => a.q !== q.id), { q: q.id, ask: q.ask, answer }];
// What the API won't take in one: whatever hides or reorders text (the contract's UNSEEN, text.ts, which isn't exported).
const UNSEEN = /[\p{Cc}\p{Zl}\p{Zp}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]+/gu;
/** The answers as they're sent, in the questions' order: one line, trimmed, a blank one left out. */
export const answersOf = (asked: readonly Asked[], typed: readonly Answer[]): Answer[] =>
  asked.map((q) => ({ q: q.id, ask: q.ask, answer: answerTo(q, typed).replace(UNSEEN, ' ').trim() })).filter((a) => a.answer);
/** Whether every one that needs an answer has one. */
export const answered = (asked: readonly Asked[], typed: readonly Answer[]) => {
  const sent = answersOf(asked, typed);
  return asked.every((q) => !q.must || sent.some((a) => a.q === q.id));
};
/** The step where a refusal is put right: the questions when the host changed them, or when wording the API won't take may be a
 * short answer (or is no name: `named`, names or a team's went too); else the pick. */
export const fixAt = (error: string, asked: readonly Asked[], answers: readonly Answer[] = [], named = false) =>
  error === 'answers' || (error === 'notAllowed' && (!named || answers.some((a) => asked.some((q) => q.id === a.q && q.kind === 'text')))) ? 'questions' : 'pick';
