// A sold-out event's waitlist from the Orbit API (api/src/waitlist.ts; plan NB26, WL4): the calls, whether you're on it,
// and how many you can ask for. The sheet is src/app/book/[slug].tsx's. Pure, so waitlist.test.ts runs it on Node.
import type { ApiError, MyWaitlist, TierCard, WaitlistJoined } from '@orbit/contract';

import type { makeApi, Result } from './api.ts';

type Api = Pick<ReturnType<typeof makeApi>, 'authed'>;
export const waitlistApi = (api: Api) => ({
  mine: () => api.authed<MyWaitlist>('GET', '/me/waitlist'),
  // Joining again changes how many; 0 leaves.
  set: (eventId: string, n: number): Promise<Result<WaitlistJoined | null>> =>
    n > 0 ? api.authed<WaitlistJoined>('PUT', `/me/waitlist/${eventId}`, { quantity: n }) : api.authed<null>('DELETE', `/me/waitlist/${eventId}`),
});

/** How many you're waiting for, 0 when you aren't on it, and how the alert would reach you: null when nothing would. */
export type Spot = { n: number; reach: WaitlistJoined['reach'] };
const OFF: Spot = { n: 0, reach: null };

export const spotIn = (m: MyWaitlist, eventId: string): Spot => ({ n: m.waitlist.find((w) => w.eventId === eventId)?.quantity ?? 0, reach: m.reach });
export const spotAfter = (joined: WaitlistJoined | null): Spot => (joined ? { n: joined.quantity, reach: joined.reach } : OFF);

/** Your spot as the sheet knows it: what was last sent from here (`kept`, by the account that sent it) over what was
 * read. Until it's read it's loading or failed, never "not on it": a join then would make someone's 3 tickets 1. */
export function spotOf(who: string | undefined, kept: (Spot & { who: string }) | undefined, read: { data: MyWaitlist | null; error: ApiError | null }, eventId: string): Spot | 'loading' | 'failed' {
  if (!who) return OFF;
  if (kept?.who === who) return kept;
  if (read.data) return spotIn(read.data, eventId);
  return read.error ? 'failed' : 'loading';
}

type Selling = readonly Pick<TierCard, 'perPersonLimit' | 'salesEndAt' | 'team'>[];
const selling = (tiers: Selling, now: number) => tiers.filter((t) => !t.salesEndAt || Date.parse(t.salesEndAt) > now);
/** The most one person can ask for, as the API has it: the largest per-person limit of the types still selling, which it
 * sends as 1 on an 18+ or 21+ event and as the team's size on a team ticket. */
export const mostWanted = (tiers: Selling, now: number) => Math.max(1, ...selling(tiers, now).map((t) => t.perPersonLimit));
/** The fewest worth asking for: 1, or the smallest team where only team tickets sell (APP23). */
export const leastWanted = (tiers: Selling, now: number) => {
  const all = selling(tiers, now).map((t) => t.team?.min ?? 1);
  return all.length ? Math.min(...all) : 1;
};

/** Whether a refusal means the event isn't as the sheet shows it any more, so it's read again. */
export const movedOn = (code: string) => ['notFull', 'closed', 'ended', 'cancelled'].includes(code);
