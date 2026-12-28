// What Play Partner's Scan (src/app/checkin.tsx, PLAY14) shows for a slot ticket, pure so checkin.test.ts runs it on Node.
// The API (POST /venues/:hostId/check-in/scan, api/src/slots/routes.ts) does the deciding; this turns its answers into the
// card over the camera, as launch/door.ts does for an event's.
// - `in`: one, or a pitch or court booked whole, let in on the scan; or a group, once the desk has said how many.
// - `ask`: several: "How many are here?", from 1 to those still out; nobody is in until the tap.
// - `already`: everyone on it is in. A refusal is its word and a line, and names nobody.
import { type CounterStation, SlotClaim, SlotScanResult } from '@orbit/contract';

import { MAX_TEXT, noSignal, type Tone, UNKNOWN } from '../launch/door.ts';
import { checkInFrom, dayLabel, indiaMidnight, timeLabel } from './day.ts';
import { plural } from './live.ts';
import { first } from './words.ts';

export type Shown =
  | { kind: 'in'; claim: SlotClaim; counted?: true } // `counted`: the desk said how many
  | { kind: 'ask' | 'already'; claim: SlotClaim }
  | { kind: 'no'; word: string; line?: string; amber: boolean; retry?: true }; // `retry`: not a refusal, scan it again

type Refusal = Extract<SlotScanResult, { message: string }>['result'];
const WORD: Record<Refusal, string> = {
  unknown: 'Not an Orbit ticket',
  wrongVenue: 'Not for this venue',
  refunded: 'Refunded',
  released: 'Released',
  ended: 'This booking has ended',
  early: 'Too early',
};
const NOT_VALID = 'This booking isn’t valid.';
const COULDNT = 'Couldn’t check this ticket';
const again = (line?: string): Shown => ({ kind: 'no', word: COULDNT, line, amber: true, retry: true });

function refused(r: Refusal, message: string, at: string | undefined, now: number): Shown {
  const t = at ? Date.parse(at) : NaN;
  let word = WORD[r];
  let line: string | undefined = message;
  // Another day's booking says its day, or "Starts 8:00 PM" would read as tonight.
  const day = !t || indiaMidnight(t) === indiaMidnight(now) ? '' : `${dayLabel(t)}, `;
  if (r === 'early' && t) line = `Starts ${day}${timeLabel(t)} · ${checkInFrom(t)}`;
  // The word says it all; an admit's refusal has no time.
  if (r === 'ended') line = t ? `It ran till ${day}${timeLabel(t)}.` : undefined;
  if (r === 'refunded') line = NOT_VALID;
  // With no time it was the player's own cancel; but an admit's refusal never has one, so there its message tells.
  if (r === 'released') {
    if (t) line = `Let go as a no-show at ${timeLabel(t)}.`;
    else if (!message.startsWith('Released')) [word, line] = ['Cancelled', NOT_VALID];
    else line = 'Let go as a no-show.';
  }
  return { kind: 'no', word, line, amber: r === 'early' };
}

/** A scan's answer as the card shows it; one this app can't read is a card to try again, with its message if it has one. */
export function fromScan(data: unknown, now: number): Shown {
  const d = SlotScanResult.safeParse(data);
  if (!d.success) {
    const message = (data as { message?: unknown } | null)?.message;
    return again(typeof message === 'string' && message ? message : undefined);
  }
  const r = d.data;
  return 'claim' in r ? { kind: r.result, claim: r.claim } : refused(r.result, r.message, r.at, now);
}

const unknown = (): Shown => ({ kind: 'no', word: WORD.unknown, line: UNKNOWN, amber: false });
/** The API takes up to 64 characters: a longer QR is no Orbit ticket, so it's never sent. */
export const tooLong = (text: string): Shown | null => (text.trim().length > MAX_TEXT ? unknown() : null);

export type Failed = { status: number; error: { error: string; message: string } };
/** A scan the API didn't answer with a result: a 400 is no Orbit ticket; anything else can be scanned again. */
export function scanFailed(r: Failed, typed = false): Shown {
  if (r.status === 400) return unknown();
  return again(noSignal(r.error) ? `${typed ? 'Try' : 'Scan'} again once the signal’s back.` : r.error.message);
}
/**
 * A Let in that failed. A 409 is a refusal, its card (the booking ended or was let go, the host closed); anything else
 * keeps the card and its count, so the retry sends the same total.
 */
export function admitFailed(r: Failed, now: number): { show: Shown } | { retry: string } {
  if (r.status !== 409) return { retry: 'Couldn’t let them in. Try again.' };
  const e = r.error;
  return { show: Object.hasOwn(WORD, e.error) ? refused(e.error as Refusal, e.message, undefined, now) : again(e.message) };
}

/** Those on a booking still to come in, and how many are in once `n` more are: never past the booking. */
export const left = (c: SlotClaim) => Math.max(c.count - c.admitted, 0);
export const admitTotal = (c: SlotClaim, n: number) => Math.min(c.admitted + n, c.count);
/** The Let in's card. A 200 let them in, so an answer this app can't read still says so, with the total sent. */
export const letIn = (c: SlotClaim, total: number, data: unknown): Shown => ({ kind: 'in', counted: true, claim: SlotClaim.safeParse(data).data ?? { ...c, admitted: total } });

/** A card's colour: Lilac for in and How many, amber for Already in, Too early and a failure, red for a refusal. */
export const toneOf = (s: Shown): Tone => (s.kind === 'in' || s.kind === 'ask' ? 'in' : s.kind === 'no' && !s.amber ? 'red' : 'amber');

/**
 * The card's big word and its line: "Zoya is in" over "1 PS5 · till 7:30 PM". `stations`: the day's, for what one is
 * called; the count is left out while the day hasn't loaded.
 */
export function cardText(s: Shown, stations: readonly Pick<CounterStation, 'id' | 'unit'>[]): { word: string; line?: string } {
  if (s.kind === 'no') return { word: s.word, line: s.line };
  const c = s.claim;
  const name = c.who?.trim() || 'Someone'; // as Today has a booking with no name on its account (live.ts)
  const unit = stations.find((x) => x.id === c.stationId)?.unit;
  const what = unit && `${c.count} ${c.count === 1 ? unit : plural(unit)}`;
  const dots = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
  if (s.kind === 'in') {
    const till = `till ${timeLabel(Date.parse(c.end)).replace(':00', '')}`;
    return { word: s.counted ? `${first(name)} · ${c.admitted} of ${c.count} in` : `${first(name)} is in`, line: dots(what, till) };
  }
  if (s.kind === 'ask') return { word: 'How many are here?', line: dots(name, `${what ?? `${c.count} booked`}, ${c.admitted ? `${c.admitted} in already` : 'none in yet'}`) };
  const by = c.checkedInBy?.trim();
  return { word: 'Already in', line: dots(name, what, c.checkedInAt && `in at ${timeLabel(Date.parse(c.checkedInAt))}${by ? `, by ${first(by)}` : ''}`) };
}

/** A typed code as it's sent: spaces and dashes gone, in capitals. Check in is on once it's 8 characters. */
export const codeOf = (typed: string) => typed.replace(/[\s-]/g, '').toUpperCase();
export const codeReady = (typed: string) => /^[A-Z0-9]{8}$/.test(codeOf(typed));
