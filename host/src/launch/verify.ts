// Verification on the Host tab (EVENT23, Take 29: HostVerify and VerifyAsk): the row's word, the sheet's title, and what
// to finish before asking. Pure, so node:test runs it (verify.test.ts); the sheet is verifySheet.tsx, and the link's
// check is the contract's (verify.ts), shared with the Console.
import type { HostVerification, VerifyNeed } from '@orbit/contract';

import { STATUS_WORD } from './hostTab.ts';
import { dayLabel, istDate } from './money.ts';
import { type Status, statusNote } from './team.ts';

type State = HostVerification['state'];

/** The row's value. */
export const VERIFY_WORD: Record<State, string> = { none: 'Ask Orbit', asked: 'Asked', declined: 'Declined', verified: 'Verified' };
export const VERIFY_TITLE: Record<State, string> = { none: 'Get verified', asked: 'Asked Orbit', declined: 'Not verified yet', verified: 'Verified' };

/** "Wed 30 Dec 2026", in India time. */
export const sinceLabel = (at: string) => {
  const day = istDate(Date.parse(at));
  return `${dayLabel(day)} ${day.slice(0, 4)}`;
};

/** Withdraw's two taps. */
export const withdrawLabel = (armed: boolean) => (armed ? 'Tap again to withdraw' : 'Withdraw');

// What's missing, each opening where it's put right: the editor, or the Status row's own moves for a host that isn't
// live (the owner's; anyone else, or a suspended host, reads who can). The editor is closed to an archived or suspended host.
export type NeedRow = { need: VerifyNeed; label: string; value: string; go: 'editor' | 'status' | null };
export function needRows(missing: readonly VerifyNeed[], status: Status, owner: boolean): { rows: NeedRow[]; note: string | null } {
  const editor = status === 'live' || status === 'paused' ? ('editor' as const) : null;
  const move = !owner ? null : status === 'paused' ? 'Resume' : status === 'archived' ? 'Restore' : null;
  const rows = missing.map((need): NeedRow => {
    if (need === 'live') return { need, label: 'Status', value: move ?? STATUS_WORD[status], go: move && 'status' };
    if (need === 'public') return { need, label: 'Public page', value: 'Turn on', go: editor };
    return { need, label: need === 'logo' ? 'Logo' : 'What you do', value: 'Add', go: editor };
  });
  const stuck = missing.includes('live') && !move;
  return { rows, note: !stuck ? null : status === 'paused' ? 'Only the owner can resume this host.' : (statusNote(status, owner, false) ?? null) };
}
