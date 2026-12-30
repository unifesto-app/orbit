// What the Door widget and Live Activity are given (widgets.tsx), pure so widgetPlan.test.ts runs it on Node. They sit on
// the home and lock screens, so it's a closed list: counts, the event's title and its poster. Never a guest's name, a
// code, a price or a QR, though the door's read carries some of them.
import type { DoorGuests } from '@orbit/contract';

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
