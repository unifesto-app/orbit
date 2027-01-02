// What they're going to, as Home has it (APP54 S17): their tickets and slots in one list, soonest first, and the words the
// pocket, the pass and the opened deck say of each. When it's the day and when it's the door are the widgets' own rule
// (src/widgets/plan.ts), so Home and the lock screen never disagree. Pure, so plans.test.ts runs it on Node.
import type { EventCard, SlotTicket, Ticket } from '@orbit/contract';

import { slotTimes } from '../booking.ts';
import { hourOf, type Tone } from '../look/sizes.ts';
import { slotLive, slotOf } from '../slots.ts';
import { admits, checkInLine } from '../tickets.ts';
import { atDoor, isTheDay } from '../widgets/day.ts';
import { clock, dayWord, inWords, startWords, whenWords } from './words.ts';

export type Plan = { id: string; start: number; end: number; title: string; href: string; qr: string | null } & ({ ticket: Ticket; event: EventCard; slot?: undefined } | { slot: SlotTicket; ticket?: undefined; event?: undefined });

export function plansOf(tickets: readonly Ticket[], slots: readonly SlotTicket[], now: number): Plan[] {
  return [
    ...tickets
      .filter((t) => t.status === 'confirmed' && Date.parse(t.event.endsAt) > now)
      .map((t): Plan => ({ id: t.id, start: Date.parse(t.event.startsAt), end: Date.parse(t.event.endsAt), title: t.event.title, href: `/ticket/${t.id}`, qr: t.qr, ticket: t, event: t.event })),
    ...slots
      .filter((s) => slotLive(s, now))
      .map((s): Plan => ({ id: s.id, start: Date.parse(s.start), end: Date.parse(s.end), title: s.venue.name, href: `/slot-ticket/${s.id}`, qr: s.qr, slot: s })),
  ].sort((a, b) => a.start - b.start);
}

export const isToday = (p: Plan, now: number) => isTheDay(p.start, now);
export const isAtDoor = (p: Plan, now: number) => atDoor(p.start, now);

const few = (n: number) => `${n} ${n === 1 ? 'ticket' : 'tickets'}`;
/** "10 to 11 PM". */
export const hoursOf = (p: Plan) => slotTimes(p.start, p.end).replaceAll(':00', '');
/** A ticket's colour here is its hour's, but never Pearl: that's the day itself, and the box its QR is in. */
export const ticketTone = (p: Plan): Tone => (hourOf(p.start) === 'pearl' ? 'iris' : hourOf(p.start));
const middle = (words: string) => words.replace(/^(Tonight|Today|Tomorrow)/, (w) => w.toLowerCase());

/** The pocket at Home's foot. On the day it's Pearl and it's the way to the QR; before that, Iris, it says what's next.
 * `named`: nothing else on the page says what it's for. */
export function pocketOf(p: Plan, now: number, named: boolean): { on: 'pearl' | 'iris'; big: string; time?: string; small: string; side?: string; brief: { big: string; small: string } } {
  if (!isToday(p, now)) {
    const day = middle(dayWord(p.start, now));
    const when = p.slot ? `${slotOf(p.slot)}, ${day}${/\d/.test(day) ? ',' : ''} ${hoursOf(p)}` : `${few(admits(p.ticket))}, ${middle(startWords(p.start, now))}`;
    return { on: 'iris', big: p.title, small: when, brief: p.slot ? { big: p.title, small: startWords(p.start, now) } : { big: few(admits(p.ticket)), small: startWords(p.start, now) } };
  }
  const yours = p.slot ? `Your ${p.slot.station.whole ? p.slot.station.unit.toLowerCase() : 'slot'}` : 'Your ticket';
  const side = p.slot ? hoursOf(p) : (checkInLine({ ...p.ticket, checkedInAt: null }) ?? `Admits ${admits(p.ticket)}`);
  return { on: 'pearl', ...(named ? { big: p.title, time: clock(p.start) } : { big: yours }), small: p.qr ? 'Tap to show the QR' : 'Tap to open it', side, brief: { big: yours, small: startWords(p.start, now) } };
}

/** How long till it starts, or what it is once it has: "Starts in 25 min", "Starts in 2 days", "On now". */
export function startsIn(p: Plan, now: number): string {
  const till = inWords(p.start, now);
  return till ? `Starts ${till[0]!.toLowerCase()}${till.slice(1)}` : 'On now';
}

/** The front ticket's line on the opened deck: "Tonight, 9 PM to 11 PM". */
export function deckWhen(p: Plan, now: number): string {
  const day = dayWord(p.start, now);
  const until = whenWords(p.start, p.end, now).until;
  return `${day}, ${p.slot ? hoursOf(p) : [clock(p.start), until].filter(Boolean).join(' ')}`;
}

/** The ones lying under it: two at most, the second standing for the rest when there are more. */
export function under(plans: readonly Plan[], now: number): ({ plan: Plan; when: string; end: { big: string; small: string } } | { more: number; plan: Plan; when: string })[] {
  const rest = plans.slice(1);
  const row = (plan: Plan) => {
    const n = plan.slot ? plan.slot.count : admits(plan.ticket);
    const one = plan.slot ? (plan.slot.station.whole ? 'booked' : n === 1 ? 'seat' : 'seats') : n === 1 ? 'ticket' : 'tickets';
    return { plan, when: startWords(plan.start, now), end: { big: String(n), small: one } };
  };
  if (rest.length <= 2) return rest.map(row);
  return [row(rest[0]!), { more: rest.length - 1, plan: rest[1]!, when: `Next ${middle(startWords(rest[1]!.start, now))}` }];
}
