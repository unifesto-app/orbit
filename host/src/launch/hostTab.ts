// What the Host tab (app/(launch)/team.tsx, EVENT8a, Host.dc.html) says on its rows, and what each team row can do on its
// second tap. Pure, so node:test runs it (hostTab.test.ts); host.ts re-exports it beside the hooks, which need the session.
import { showPhone } from '@orbit/mobile/signin';

// GET /hosts/:id/team, as api/src/roles/routes.ts sends it.
export type Member = { id: string; userId: string | null; name: string | null; role: 'admin' | 'crew'; owner: boolean };
export type Invite = { id: string; contact: string; accepted: boolean; acceptedBy: string | null; addedBy: string };
export type TeamList = { members: Member[]; invites: Invite[] };

/** What a team row's second tap does: DELETE …/team/:seat (remove; withdraw with ?withdraw=1) or POST …/team/:seat/confirm. */
export type TeamAct = 'remove' | 'withdraw' | 'confirm';
export type TeamRow = { id: string; label: string; value: string; acts: TeamAct[] };

export const ACT_WORD: Record<TeamAct, string> = { remove: 'Remove', withdraw: 'Withdraw', confirm: 'Confirm' };

const shownContact = (c: string) => (/^\+91\d{10}$/.test(c) ? showPhone(c) : c);

// You first, then the other Admins, then invites: "Riya Shah · Admin", "+91 98480 12345 · Admin · invited". The owner
// can't be removed; an accepted invite is confirmed only by whoever sent it, and any invite can be withdrawn.
// ponytail: Crew seats stay off this list till the Crew slice (H3.3), as before.
export function teamRows(team: TeamList, me: string): TeamRow[] {
  const admins = team.members.filter((m) => m.role === 'admin');
  const you = admins.filter((m) => m.userId === me);
  const others = admins.filter((m) => m.userId !== me);
  return [
    ...you.map((m) => ({ id: m.id, label: 'You', value: m.owner ? 'Owner' : 'Admin', acts: [] })),
    ...others.map((m) => ({ id: m.id, label: m.name ?? 'No name yet', value: m.owner ? 'Owner' : 'Admin', acts: m.owner ? [] : (['remove'] as TeamAct[]) })),
    ...team.invites.map((i) => ({
      id: i.id,
      label: shownContact(i.contact),
      value: i.accepted ? `Accepted by ${i.acceptedBy ?? 'someone'}` : 'Admin · invited',
      acts: [...(i.accepted && i.addedBy === me ? (['confirm'] as TeamAct[]) : []), 'withdraw' as TeamAct],
    })),
  ];
}

/** What "Finish your page" lists: only what the editor (app/host.tsx) can add. None: no nudge. Off Orbit: no nudge.
 * ponytail: no logo or banner until hosts get an upload route. */
export function missing(p: { about: string | null; status: string }): string[] {
  if (p.status !== 'live' && p.status !== 'paused') return [];
  return p.about?.trim() ? [] : ['about'];
}

export const STATUS_WORD = { live: 'Live', paused: 'Paused', suspended: 'Suspended', archived: 'Archived' } as const;

/** The Agreement row's value, from GET /hosts/:id/agreement. */
export const agreementWord = (a: { current: boolean; owner: boolean }) => (a.current ? 'Signed' : a.owner ? 'Sign it' : 'Not signed');

/** A week's new followers or saves as the pill beside the count: "+32". None when nothing new. */
export const newPill = (n: number) => (n > 0 ? `+${n}` : null);

/** A write's request: a team act on a seat, an invite (`add`, with who to), a status move (team.ts's StatusAction), or a
 * change of owner (owner.ts). */
export type Call = { method: 'POST' | 'DELETE'; path: string; body?: { to: string } | { why: string } };

export function teamCall(host: string, act: TeamAct | 'add', seat = '', to = ''): Call {
  if (act === 'add') return { method: 'POST', path: `/hosts/${host}/team`, body: { to: to.trim() } };
  if (act === 'confirm') return { method: 'POST', path: `/hosts/${host}/team/${seat}/confirm` };
  // Remove a seat, or withdraw an invite: one accepted meanwhile is then refused (409 accepted), never removed.
  return { method: 'DELETE', path: `/hosts/${host}/team/${seat}${act === 'withdraw' ? '?withdraw=1' : ''}` };
}

export const statusCall = (host: string, action: 'pause' | 'resume' | 'archive' | 'restore'): Call => ({ method: 'POST', path: `/hosts/${host}/${action}` });

/** A status move's pill: "Pause host" → "Pause". */
export const moveWord = (label: string) => label.split(' ')[0]!;
