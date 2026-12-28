// The counter's writes to the API (Play, At the desk; api/src/slots/routes.ts), one function each, for a venue's seat,
// and the cash read a walk-in shows before the tap. Each answers the API's Result: a 409 carries the line the desk is
// shown ("No walk-in is on that station now.").
// `authed` is the session's api.authed, passed in so counter.test.ts runs on Node. The sheet's words are here too.
// ponytail: no unblock here: Today has no control that lifts a block yet (DELETE /venues/:hostId/blocks/:claimId).
import type { Admit, FreeOne, NewBlock, SlotClaim, WalkIn, WalkInPrice } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';

import { rupees } from '../money.ts';
import { type Claim, type StationType, taken } from './day.ts';

export type Authed = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<Result<T>>;

export function counter(hostId: string, authed: Authed) {
  const at = `/venues/${hostId}`;
  return {
    // What the counter takes for that walk-in now; the walk-in then carries it, so a changed price is refused.
    price: (q: { stationId: string; hours: number; count: number }) =>
      authed<WalkInPrice>('GET', `${at}/walk-ins/price?stationId=${q.stationId}&hours=${q.hours}&count=${q.count}`),
    walkIn: (b: WalkIn) => authed<SlotClaim>('POST', `${at}/walk-ins`, b),
    freeOne: (b: FreeOne) => authed<SlotClaim>('POST', `${at}/walk-ins/free`, b),
    block: (b: NewBlock) => authed<SlotClaim>('POST', `${at}/blocks`, b),
    admit: (claimId: string, b: Admit) => authed<SlotClaim>('POST', `${at}/claims/${claimId}/admit`, b),
    scan: (text: string) => authed<unknown>('POST', `${at}/check-in/scan`, { text }), // read through the contract by checkin.ts
    release: (claimId: string) => authed<SlotClaim>('POST', `${at}/claims/${claimId}/release`),
  };
}

/** "6:30 to 8:30 PM": the first AM or PM goes when both ends share it. Takes timeLabel's "6:30 PM". */
export const span = (from: string, to: string) => (from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to}`);

/** The walk-in's money line: the API's amount, paid at the counter. */
export const cash = (paise: number) => `${rupees(paise)} in cash`;

/** The sheets' buttons: "Add 2 walk-ins", "Block 1 PC". */
export const addLabel = (count: number) => `Add ${count} walk-in${count === 1 ? '' : 's'}`;
export const blockLabel = (count: number, unit: [string, string]) => `Block ${count} ${unit[count === 1 ? 0 : 1]}`;

/** The sheets' count stepper tops out at what's free now (board NewWalkIn), never below 1. */
export const upTo = (claims: readonly Claim[], t: StationType, now: number) => Math.max(1, taken(claims, t, now).free);
