// The venues a signed-in person works at in Orbit Play Partner, and as what: the API's own rule (api/src/slots/routes.ts
// `seatOn`): a Venue where they're owner or Admin is an Admin seat, a Venue's counter seat is a Desk seat. An archived
// venue stays with its owner only, last, to Restore (plan NB28 Q4; the API's /me already leaves it out for the rest).
import type { Me } from '@orbit/contract';

export type Seat = { hostId: string; name: string; role: 'admin' | 'desk'; status: Me['teams'][number]['status'] };

export const seats = (me: Pick<Me, 'teams'>): Seat[] =>
  me.teams
    .filter((t) => t.kind === 'venue' && (t.owner || t.admin || t.desk) && (t.status !== 'archived' || t.owner))
    .map((t) => ({ hostId: t.hostId, name: t.name, role: t.owner || t.admin ? ('admin' as const) : ('desk' as const), status: t.status }))
    .sort((a, b) => Number(a.status === 'archived') - Number(b.status === 'archived') || a.name.localeCompare(b.name));

/** The venue being looked at: the one picked while it's still a seat, else the first. Held once picked, so a re-sort
 * (an Archive sends it last, a Restore or rename moves it) never swaps the venue under an open screen. */
export const heldSeat = (seats: readonly Pick<Seat, 'hostId'>[], hostId: string | null): string | null =>
  hostId !== null && seats.some((x) => x.hostId === hostId) ? hostId : (seats[0]?.hostId ?? null);

/** Today and Venue on an archived venue, where the API refuses every write. */
export const ARCHIVED = 'Archived. Restore it in You.';

/** A seat's word in You under its name, in place of what the role can do. An API without `status` (before API22) is live. */
export const seatWord = (status: Seat['status'] | undefined) => (status === 'archived' ? 'Archived' : status === 'paused' ? 'Paused' : null);

const TAB_NAMES = ['today', 'money', 'venue'] as const;
export type Tab = (typeof TAB_NAMES)[number];
/** The tabs on the bar (Desk's are there, hidden): Money is off while `one0` (variant.ts ONE_0) is on. */
export const barTabs = (one0: boolean): Tab[] => TAB_NAMES.filter((t) => !(one0 && t === 'money'));
/** The tabs a role may open: Desk has no money, prices or settings, so Today alone. */
export const opens = (role: Seat['role'], one0: boolean): Tab[] => (role === 'desk' ? ['today'] : barTabs(one0));
