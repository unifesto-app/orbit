// How the Host tab words a host's team and status (Hosts flow, Team and roles; Becoming a host): a waiting invite's age
// and what's left of its 14 days, one event's team in a line, and which status moves the viewer gets.
import { type HostClosing, indiaDay } from '@orbit/contract';
import { clock, plural, rupeesWhole } from '@orbit/mobile/format';

import { span } from '../station/counter.ts';
import { istDay } from './day.ts';
import type { Sales } from './money.ts';

const DAY = 86_400_000;
export const INVITE_DAYS = 14; // a waiting role expires after 14 days

// "Invited 2 days ago · 12 days left", "Invited today · 14 days left", or "Expired" once its 14 days are up. Days are
// India calendar days, so "yesterday" is yesterday; what's left counts from the moment it was sent.
export function inviteLine(sentAt: string, now: number) {
  const sent = Date.parse(sentAt);
  if (Number.isNaN(sent)) return 'Invited';
  const left = Math.min(INVITE_DAYS, Math.ceil((sent + INVITE_DAYS * DAY - now) / DAY)); // a clock a little behind never shows 15
  if (left <= 0) return 'Expired';
  const ago = Math.max(0, istDay(now) - istDay(sent));
  const when = ago === 0 ? 'Invited today' : ago === 1 ? 'Invited yesterday' : `Invited ${ago} days ago`;
  return `${when} · ${left === 1 ? '1 day' : `${left} days`} left`;
}

// "Arjun Rao leads · 1 Crew · 1 invited", or "No team yet".
export function teamLine(team: { lead?: string; crew: number } | undefined, invited: number) {
  const parts = [team?.lead ? `${team.lead} leads` : undefined, team?.crew ? `${team.crew} Crew` : undefined, invited ? `${invited} invited` : undefined];
  return parts.filter(Boolean).join(' · ') || 'No team yet';
}

// A masked phone number read aloud as "number ending 417", not a run of bullets; an email reads as it is.
export const spokenContact = (contact: string) => (contact.includes('•') ? `number ending ${contact.replace(/\D/g, '').slice(-3)}` : contact);

export type Status = 'live' | 'paused' | 'suspended' | 'archived';

// Pausing or archiving waits until every event with bookings has ended and no refund is open (Hosts flow).
// ponytail: payout requests still open wait too; they come with the payouts API, which the mock doesn't have.
export const mustWait = (all: readonly Sales[], now: number) => all.some((s) => (s.booked > 0 && Date.parse(s.endsAt) > now) || s.refundsWaiting > 0);

// The owner's status moves for each status: live pauses or archives, paused resumes or archives, archived restores,
// and a suspension is Orbit's to lift. Pause and Archive show "Not yet", with nothing to tap, while they must wait.
// Anyone else on the team gets none. `action`: the API's POST /hosts/:id/<action>.
export type StatusAction = 'pause' | 'resume' | 'archive' | 'restore';
export function statusMoves(status: Status, owner: boolean, wait: boolean): { label: string; action: StatusAction; value?: string; open: boolean }[] {
  if (!owner) return [];
  const blocked = (label: string, action: StatusAction) => ({ label, action, value: wait ? 'Not yet' : undefined, open: !wait });
  if (status === 'live') return [blocked('Pause host', 'pause'), blocked('Archive host', 'archive')];
  if (status === 'paused') return [{ label: 'Resume host', action: 'resume' as const, open: true }, blocked('Archive host', 'archive')];
  if (status === 'archived') return [{ label: 'Restore host', action: 'restore' as const, open: true }];
  return [];
}

// The words under the Status card: why the moves wait, or who makes them.
export function statusNote(status: Status, owner: boolean, wait: boolean) {
  if (status === 'suspended') return 'Orbit suspended this host. Ask through Help and support if you think it’s wrong.';
  if (status === 'archived') return owner ? undefined : 'Only the owner can restore this host.';
  if (!owner) return 'Only the owner can pause or archive this host.';
  return wait
    ? 'Pausing or archiving waits till every event with bookings has ended and no refund is open.'
    : 'Only you, the owner, can pause or archive.';
}

// ---------- Play Partner's team and status sheets (NewInvite, NewMember, NewAdminInvite, NewStatus; plan NB28 PLAY12) ----------

/** What a role can and can't see, as the invite and member sheets list it. Desk never sees money. */
export const roleRows = (role: 'Admin' | 'Desk'): [string, string][] =>
  role === 'Desk' ? [['Can', 'Walk-ins, blocks, no-shows'], ['Can’t see', 'Money, prices, settings']] : [['Can', 'Everything, money too']];

/** When a role starts: Desk on Accept, an Admin once the inviter confirms it's them. */
export const startsWord = (role: 'Admin' | 'Desk') => (role === 'Desk' ? 'When they accept' : 'Once you confirm it’s them');

/** An invite sent at `sent` lapses 14 days on: "Tue 22 Dec, if not accepted". */
export const lapsesLine = (sent: number) => `${indiaDay(new Date(sent + INVITE_DAYS * DAY).toISOString())}, if not accepted`;

/** A waiting invite's sheet: Confirm only for an accepted one its viewer sent (the API's confirmSeatRule), naming who
 * accepted (or, with no name, the contact it went to), so they check it's who they meant; who confirms it otherwise. Anyone may withdraw. */
export function inviteSays(i: { contact: string; accepted?: boolean; acceptedBy?: string | null; byYou?: boolean; adder?: string | null }) {
  const who = i.acceptedBy?.trim() || i.contact; // no name on their account: the contact the invite went to
  if (!i.accepted) return { confirm: null, says: null };
  if (!i.byYou) return { confirm: null, says: `${i.adder ?? 'The Admin who invited them'} confirms it.` };
  return { confirm: `Confirm ${who}`, says: `Check ${who} is who you meant. Admins see everything, money too.` };
}

/** A venue's status moves in the status sheet, the owner's only; none while staff have it suspended (the API refuses
 * every owner move then). Pause and Archive take two taps and wait (`wait`) while something is in the way. */
export type VenueMove = { label: string; word: string; action: StatusAction; wait: boolean };
export const twoTaps = (a: StatusAction) => a === 'pause' || a === 'archive';
export function venueMoves(status: Status, owner: boolean, busy: boolean): VenueMove[] {
  if (!owner) return [];
  const m = (word: string, action: StatusAction): VenueMove => ({ label: `${word} venue`, word, action, wait: busy && twoTaps(action) });
  if (status === 'live') return [m('Pause', 'pause'), m('Archive', 'archive')];
  if (status === 'paused') return [m('Resume', 'resume'), m('Archive', 'archive')];
  if (status === 'archived') return [m('Restore', 'restore')];
  return [];
}

type Closing = Pick<HostClosing, 'busy' | 'bookings' | 'more' | 'lastEndsAt' | 'refunds' | 'payout'>;

/** Orbit's line in the status sheet: why there's nothing to do, what a first tap would do, or what Pause and Archive
 * wait for ("Not yet. Pause and Archive open once these bookings have ended and the payout is paid."). */
export function statusSays(status: Status, owner: boolean, name: string, armed: StatusAction | null, closing: Closing | null): string | null {
  if (status === 'suspended') return 'Orbit suspended this venue. Ask through Help and support if you think it’s wrong.';
  if (!owner) return status === 'archived' ? 'Only the owner can restore this venue.' : 'Only the owner can pause or archive this venue.';
  if (armed === 'pause') return `Nobody can find or book ${name} till you resume.`;
  if (armed === 'archive') return `${name} goes off Orbit till you restore it.`;
  if (status === 'archived' || !closing?.busy) return null;
  const wait = [
    closing.bookings.length + closing.more > 0 && 'these bookings have ended',
    closing.refunds > 0 && `${closing.refunds === 1 ? 'the refund is' : 'the refunds are'} settled`,
    closing.payout && `${closing.payout.count === 1 ? 'the payout is' : 'the payouts are'} paid`,
  ].filter((x): x is string => !!x);
  const list = wait.length > 1 ? `${wait.slice(0, -1).join(', ')} and ${wait.at(-1)}` : (wait[0] ?? 'nothing is open');
  return `Not yet. ${status === 'paused' ? 'Archive opens' : 'Pause and Archive open'} once ${list}.`;
}

/** What's in the way, as the status sheet lists it: the first three bookings (name, how many and when, the day), how many
 * more and when the last ends, refunds open, and the payout asked. */
export function inTheWay(c: Closing, now: number): { who: string; what: string; when: string }[] {
  const at = (iso: string) => new Date(Date.parse(iso));
  const day = (iso: string) => (istDay(Date.parse(iso)) === istDay(now) ? 'Today' : indiaDay(iso));
  return [
    ...c.bookings.map((b) => ({
      who: b.name,
      what: `${b.booked} ${b.kind === 'event' ? plural(b.booked, 'ticket') : 'booked'} · ${span(clock(at(b.startsAt)), clock(at(b.endsAt)))}`,
      when: day(b.startsAt),
    })),
    ...(c.more > 0 ? [{ who: `${c.more} more ${plural(c.more, 'booking')}`, what: c.lastEndsAt ? `The last ends ${indiaDay(c.lastEndsAt)}, ${clock(at(c.lastEndsAt))}` : '', when: '' }] : []),
    ...(c.refunds > 0 ? [{ who: `${c.refunds} ${plural(c.refunds, 'refund')} open`, what: '', when: '' }] : []),
    ...(c.payout ? [{ who: c.payout.count === 1 ? 'Payout asked' : `${c.payout.count} payouts asked`, what: 'On its way', when: rupeesWhole(c.payout.amountPaise) }] : []),
  ];
}
