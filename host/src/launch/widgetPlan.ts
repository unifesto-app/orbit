// What the Door widget and Live Activity are given (widgets.tsx), pure so widgetPlan.test.ts runs it on Node. They sit on
// the home and lock screens, so it's a closed list: counts, the event's title and its poster. Never a guest's name, a
// code, a price or a QR, though the door's read carries some of them.
import type { DoorGuests, TeamEvent } from '@orbit/contract';

import { CHECK_IN_CLOSES_AFTER, checkInOpen } from './day.ts';

export type DoorNow = {
  title: string;
  in: number;
  of: number;
  photo?: string; // a file:// path in expo-widgets' own folder; no key without one, as iOS can't store a null
  link: string; // the scanner on this event
  asOf: string;
};

export function doorNow(at: { hostId: string; eventId: string; title: string }, door: Pick<DoorGuests, 'in' | 'booked'>, photo: string | null, now: number): DoorNow {
  return {
    title: at.title,
    in: door.in,
    of: door.booked,
    ...(photo && { photo }),
    link: `orbitlaunch://scan?hostId=${encodeURIComponent(at.hostId)}&eventId=${encodeURIComponent(at.eventId)}`,
    asOf: new Date(now).toISOString(),
  };
}

/** Whether an event's door is open; an event this account can't read (Crew's), or with no times, counts as open. */
export function doorIs(e: Pick<TeamEvent, 'startsAt' | 'endsAt'> | null, now: number): 'early' | 'open' | 'closed' {
  if (!e?.startsAt || !e.endsAt || checkInOpen(e.startsAt, e.endsAt, now)) return 'open';
  return now > Date.parse(e.endsAt) + CHECK_IN_CLOSES_AFTER ? 'closed' : 'early';
}

/** Whether a failed event read is the answer (Crew can't read it), not no signal or a server fault, which is asked again. */
export const isAnswer = (status: number) => status === 403 || status === 404;
