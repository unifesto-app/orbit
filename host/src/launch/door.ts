// What Event Partner's scanner (src/app/scan.tsx) shows for an event ticket, pure so door.test.ts runs it on Node. The
// API (api/src/checkin.ts, X5) does the deciding; this turns its answers into the card over the camera.
// - `in`: a ticket for one, let in on the scan, with Undo back to the count before.
// - `ask`: a group ticket: "How many are here?", from 1 to the seats still out; nobody is in until the tap.
// - `already`: everyone on it is in, first at a time and by whom.
// - At an 18+ or 21+ event, In and How many are here? also say to check ID (APP17); a fest booking's cards and its Find row
//   name who the booker is bringing (APP18). A hackathon team's say the team, and on its lead's how many seats nobody
//   has claimed, as those let nobody in (APP23).
// - A refusal is its word and the API's message. A 409 `changed` (another door moved the count) shows the fresh guest:
//   asked again, or Already in if they're all in now.
import type { DoorGuest, ScanRefusal, ScanResult } from '@orbit/contract';

export type Shown =
  | { kind: 'in'; guest: DoorGuest; before: number; paid?: string } // `before`: the count Undo goes back to; `paid`: a walk-in's (doorSale.ts)
  | { kind: 'ask'; guest: DoorGuest; again?: boolean; paid?: string } // `again`: after another door changed it; `paid`: kept for the retry
  | { kind: 'already'; guest: DoorGuest; by: string | null }
  | { kind: 'no'; word: string; message: string; amber: boolean; find: boolean; retry?: boolean }; // `retry`: not a refusal, scan it again

const WORD: Record<ScanRefusal, string> = {
  unknown: 'Not an Orbit ticket',
  wrongEvent: 'Not for this event',
  cancelled: 'Cancelled',
  early: 'Too early',
  ended: 'Check-in closed',
};
export const refused = (r: ScanRefusal | string, message: string): Shown => ({
  kind: 'no',
  word: WORD[r as ScanRefusal] ?? 'Not let in',
  message,
  amber: r === 'early',
  find: r === 'unknown',
});

/** Seats on a ticket still to come in. */
export const left = (g: DoorGuest) => Math.max(g.quantity - g.admitted, 0);

/** A scan's answer as the card shows it. */
export function fromScan(r: ScanResult): Shown {
  if (r.result === 'in') return { kind: 'in', guest: r.guest, before: 0 };
  if (r.result === 'ask') return { kind: 'ask', guest: r.guest };
  if (r.result === 'already') return { kind: 'already', guest: r.guest, by: r.by };
  return refused(r.result, r.message);
}

/** The guest as it stands now (Find picked it, or another door changed it): the same card a scan of it would show. */
export function fresh(g: DoorGuest, again = false): Shown {
  if (left(g) === 0) return { kind: 'already', guest: g, by: null };
  return { kind: 'ask', guest: g, again };
}

/** A card's colour: Lilac for in and How many, amber for Already in, Too early and no signal, red for a refusal. */
export type Tone = 'in' | 'amber' | 'red';
export function toneOf(s: Shown): Tone {
  if (s.kind === 'in' || s.kind === 'ask') return 'in';
  if (s.kind === 'already' || s.amber) return 'amber';
  return 'red';
}

/** "1 ticket", "4 tickets". */
export const tickets = (n: number) => (n === 1 ? '1 ticket' : `${n} tickets`);

/**
 * The card's big word and its line, as the Scan board has them: "Meera is in" over "Meera Pillai · 1 ticket"; "How many
 * are here?" over "Arjun Rao · 4 tickets, none in yet"; "Already in" over "Sana Khan · in at 8:12 PM, by Riya Shah".
 * `at` turns an ISO time into "8:12 PM".
 */
export function cardText(s: Shown, at: (iso: string) => string): { word: string; line: string } {
  if (s.kind === 'in') return { word: inLine(s.guest), line: s.paid || s.guest.quantity === 1 ? `${nameOf(s.guest)} · ${s.paid ?? '1 ticket'}` : nameOf(s.guest) };
  if (s.kind === 'ask') {
    const g = s.guest;
    return { word: 'How many are here?', line: `${nameOf(g)} · ${tickets(g.quantity)}, ${g.admitted ? `${g.admitted} in` : 'none in yet'}${s.again ? ' · changed at another door' : ''}` };
  }
  if (s.kind === 'already') {
    const g = s.guest;
    // `checkedInAt` is the first arrival: a group says when the first of them came.
    const first = g.checkedInAt && at(g.checkedInAt);
    const when = g.quantity > 1 ? `all ${g.quantity} in${first ? ` · first at ${first}` : ''}` : first ? `in at ${first}` : 'in';
    return { word: 'Already in', line: `${nameOf(g)} · ${when}${s.by ? `, by ${s.by}` : ''}` };
  }
  return { word: s.word, line: s.message };
}

/** Under In and How many are here?, at an event with an age: the door is where it's checked. */
export const idLine = (s: Shown, minAge?: number | null) => (minAge && (s.kind === 'in' || s.kind === 'ask') ? `${minAge}+ · check ID` : undefined);
/** "Bit Happens", and on its lead's ticket "2 seats not claimed: each teammate needs their own ticket". */
const teamLine = ({ team }: DoorGuest) =>
  team && [team.name, team.lead && team.open > 0 && `${team.open} ${team.open === 1 ? 'seat' : 'seats'} not claimed: each teammate needs their own ticket`].filter(Boolean).join(' · ');
/** Their team; or who the booker is bringing, under How many are here? and Already in. */
export const withLine = (s: Shown) => (s.kind !== 'no' && s.guest.team ? teamLine(s.guest) : s.kind !== 'no' && s.kind !== 'in' && s.guest.names?.length ? `With ${s.guest.names.join(', ')}` : undefined);

/** The scanner's head: "20 of 33 in", with " · No signal" while the last request couldn't reach Orbit. */
export const countLine = (n: { booked: number; in: number } | null, noSignal: boolean) =>
  [n && `${n.in} of ${n.booked} in`, noSignal && 'No signal'].filter(Boolean).join(' · ');

/** A request that got no answer at all (api.ts OFFLINE): the head says No signal until one gets through. */
export const noSignal = (e: { error: string }) => e.error === 'offline';
/** The head's No signal after any request: set by one that got no answer, cleared by the next that did. */
export const offlineAfter = (r: { ok: true } | { ok: false; error: { error: string } }) => !r.ok && noSignal(r.error);

/** "Meera", or "Guest" when the account has no name. */
export const nameOf = (g: DoorGuest) => g.name?.trim() || 'Guest';
/** "Meera is in", or "Meera + 2 · 3 of 4 in" for a group. */
export function inLine(g: DoorGuest) {
  const first = nameOf(g).split(/\s+/)[0];
  return g.quantity > 1 ? `${first}${g.admitted > 1 ? ` + ${g.admitted - 1}` : ''} · ${g.admitted} of ${g.quantity} in` : `${first} is in`;
}
/** A Find row's state: "Not in yet", "2 of 4 in", "In". */
export const stateLine = (g: DoorGuest) => (g.admitted === 0 ? 'Not in yet' : g.admitted < g.quantity ? `${g.admitted} of ${g.quantity} in` : 'In');
/** A Find row's line: "4 tickets · 2 of 4 in", and their team or who they're bringing, as Find matches those names too. */
export const rowLine = (g: DoorGuest) => [tickets(g.quantity), stateLine(g), teamLine(g), g.names?.length && `with ${g.names.join(', ')}`].filter(Boolean).join(' · ');

/** The event's counts after one ticket went from `from` to `to`, until the next read from the API. */
export const bump = <C extends { booked: number; in: number }>(n: C, from: number, to: number): C => ({ ...n, in: Math.max(n.in + to - from, 0) });

/** How many are in after letting `n` more of a ticket in: never past the ticket. */
export const admitTotal = (g: DoorGuest, n: number) => Math.min(g.admitted + n, g.quantity);
/** Let in's request: from the count the card shows, so a retry on a kept card sends the same from and total. */
export const admitBody = (g: DoorGuest, n: number) => ({ from: g.admitted, total: admitTotal(g, n) });

// The API takes up to 64 characters (contract Scan); a longer QR is no Orbit ticket, so it's never sent.
export const MAX_TEXT = 64;
export const UNKNOWN = 'No ticket matches this. Check the code and try again.';
export const tooLong = (text: string): Shown | null => (text.trim().length > MAX_TEXT ? refused('unknown', UNKNOWN) : null);

export type Failure = { error: string; message: string; guest?: DoorGuest };
/**
 * A scan the API didn't answer with a result: a 400 is no Orbit ticket; offline, server or a closed host keep the card,
 * amber, with Scan again.
 */
export function scanFailed(e: Failure): Shown {
  if (e.error === 'invalid') return refused('unknown', UNKNOWN);
  const message = noSignal(e) ? 'No signal. Scan again once it’s back.' : e.message;
  return { kind: 'no', word: 'Couldn’t check this ticket', message, amber: true, find: false, retry: true };
}
/**
 * An admit or undo that failed. Another door moved the count: the fresh guest, asked again. The door shut or the ticket
 * went (a refusal): its card. Anything else (offline, a server error, the host closed): the card stays as it was, with
 * the same from and total, so the retry is safe.
 */
export function afterFail(e: Failure, action: 'admit' | 'undo'): { show: Shown } | { retry: string } {
  if (e.error === 'changed' && e.guest) return { show: fresh(e.guest, true) };
  if (e.error in WORD) return { show: refused(e.error, e.message) };
  return { retry: action === 'admit' ? 'Couldn’t let them in. Try again.' : 'Couldn’t undo. Try again.' };
}
