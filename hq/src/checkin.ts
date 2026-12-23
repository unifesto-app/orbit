// Check-in and Slot holds (CheckIn3, CheckInEvent3, CheckInUndo3, SlotHolds3; Galaxy's /check-in, /check-in/[id] and
// /slot-holds), pure for Node's tests (checkin.test.ts). The rules and bodies are Galaxy's: Undo sends {from, total,
// reason} with `from` the count the sheet showed (the API refuses with 409 when it has moved), and the number that stays
// in is 0 to the number let in. A release sends {reason}. India time throughout.
import { type CheckInEvent, type CheckInEventPage, type DoorGuest, indiaDay, indiaWhen, type StaffSlotAlert, type StaffSlotHold, type StaffUndo } from '@orbit/contract';

import type { Tone } from './status';

export const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** How many came in of those booked, as Galaxy's Rate: "72%", "–" with nothing booked. */
export const rate = (booked: number, inside: number) => (booked ? `${Math.round((inside / booked) * 100)}%` : '–');

const DOOR_CLOSES_AFTER = 3 * 3600_000; // the API's roles/rules.ts: the door shuts 3 hours after the end

/** A door's row on the list: host and whether its door is open, or the India day it shut. */
export function doorRow(e: CheckInEvent, now: number) {
  const shut = Date.parse(e.endsAt) + DOOR_CLOSES_AFTER;
  return {
    title: e.title,
    sub: `${e.hostName} · ${now > shut ? `closed ${indiaDay(new Date(shut).toISOString())}` : 'doors open'}`,
    figure: { value: rate(e.booked, e.in), label: `${e.in} of ${e.booked}` },
  };
}

/** The door's big number and its line: "86", "in of 120 booked · 72%". */
export const doorHead = (e: CheckInEvent) => ({ big: String(e.in), sub: `in of ${e.booked} booked · ${rate(e.booked, e.in)}` });

/** When a guest was first let in: the time alone on the event's first India day, else the day too. */
export function clock(at: string | null, startsAt: string): string | null {
  if (!at) return null;
  const full = indiaWhen(at);
  return indiaDay(at) === indiaDay(startsAt) ? full.split(' · ')[1]! : full;
}

type Guest = DoorGuest & { by: string | null };

/** A guest's line: "2 of 2 · 7:04 PM · Divya N.". */
export const guestSub = (g: Guest, startsAt: string) => [`${g.admitted} of ${g.quantity}`, clock(g.checkedInAt, startsAt), g.by].filter(Boolean).join(' · ');

/** The undo sheet's line: "2 of 2 let in at 7:04 PM by Divya N.". */
export function undoLine(g: Guest, startsAt: string): string {
  const at = clock(g.checkedInAt, startsAt);
  return `${g.admitted} of ${g.quantity} let in${at ? ` at ${at}` : ''}${g.by ? ` by ${g.by}` : ''}`;
}

/** How many stay in: a whole number from 0 to the number let in (`from`). Anything unreadable (NaN, Infinity) is
 * `from`, so nobody leaves: never the biggest undo by mistake. */
export const stayIn = (n: number, from: number) => {
  const top = Math.max(0, from);
  return Number.isFinite(n) ? Math.min(top, Math.max(0, Math.trunc(n))) : top;
};

/** The Stay in field's typed text: its last ASCII digits, as many as `from` has (so a new keystroke replaces the old
 * one, and a long paste reads its tail), as a number that stays in; with none (cleared, native digits, letters) the
 * value stays `prev`. */
export function stayOf(text: string, from: number, prev: number): number {
  const digits = text.replace(/[^0-9]/g, '').slice(-String(Math.max(0, from)).length);
  return digits ? stayIn(Number(digits), from) : stayIn(prev, from);
}

/** Whether Undo can go: someone actually leaves. */
export const undoReady = (from: number, stay: number) => stayIn(stay, from) < from;

/** The button: "Undo 1 of 2"; plain "Undo" while nobody leaves (it's off then). */
export const undoLabel = (from: number, stay: number) => (undoReady(from, stay) ? `Undo ${from - stayIn(stay, from)} of ${from}` : 'Undo');

/** Galaxy's undoCheckIn body: `from` the count the sheet showed, `total` how many stay in, the trimmed reason. */
export const undoBody = (from: number, stay: number, reason: string): StaffUndo => ({ from, total: stayIn(stay, from), reason: reason.trim() });

/** The door after an undo, from the API's answer: the guest's new count (gone from the list at 0), and In less the
 * difference. A guest not on the page leaves it as it was. */
export function afterUndo(page: CheckInEventPage, g: DoorGuest): CheckInEventPage {
  const was = page.guests.find((x) => x.id === g.id);
  if (!was) return page;
  const guests = g.admitted > 0 ? page.guests.map((x) => (x.id === g.id ? { ...x, ...g } : x)) : page.guests.filter((x) => x.id !== g.id);
  return { event: { ...page.event, in: Math.max(0, page.event.in - (was.admitted - g.admitted)) }, guests };
}

/** The door as shown: the last read with the undos made since laid over it; a newer read drops them. */
export const shownDoor = (data: CheckInEventPage | null, edits: { base: CheckInEventPage; now: CheckInEventPage } | null) =>
  data && (edits?.base === data ? edits.now : data);

/** The guest the open Undo sheet shows, taken from the door as shown on each render (so a re-read after a refusal puts
 * the new count, and `from` with it, on screen in the same frame); null once they're no longer checked in. */
export const seenAgain = (picked: { id: string }, door: CheckInEventPage | null) => door?.guests.find((g) => g.id === picked.id) ?? null;

// ---------- Slot holds ----------

/** Where and when a hold or an alert is: "Smash Arena · Court 2 · Sat 21 Nov · 6:00 PM", and how many stations past one. */
export const slotSub = (x: StaffSlotHold | StaffSlotAlert) => `${x.venue} · ${x.station} · ${indiaWhen(x.start)}${x.count > 1 ? ` · ${x.count} stations` : ''}`;

/** A hold's time left: "4 min", "left". */
export const holdFigure = (h: StaffSlotHold) => ({ value: `${Math.max(0, h.minutesLeft)} min`, label: 'left' });

// Galaxy's slot-holds STATES words; Waiting is what's still to happen.
const ALERT: Record<StaffSlotAlert['state'], { text: string; tone: Tone }> = {
  waiting: { text: 'Waiting', tone: 'act' },
  sent: { text: 'Sent', tone: 'plain' },
  expired: { text: 'Expired', tone: 'plain' },
};
export const alertTag = (a: StaffSlotAlert) => ALERT[a.state];

/** Galaxy's releaseHold body. */
export const releaseBody = (reason: string) => ({ reason: reason.trim() });
