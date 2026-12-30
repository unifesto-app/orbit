// Verification on the Host tab (EVENT23, Take 29: HostVerify and VerifyAsk): the row's word, the sheet's title, and what
// to finish before asking. Pure, so node:test runs it (verify.test.ts); the sheet is verifySheet.tsx, and the link's
// check is the contract's (verify.ts), shared with the Console.
import type { HostVerification, VerifyNeed } from '@orbit/contract';

import { ARM_WAIT } from './cancel.ts';
import { moveWord, STATUS_WORD } from './hostTab.ts';
import { type Status, statusMoves, statusNote } from './team.ts';

type State = HostVerification['state'];

/** The row's value. */
export const VERIFY_WORD: Record<State, string> = { none: 'Ask Orbit', asked: 'Asked', declined: 'Declined', verified: 'Verified' };
export const VERIFY_TITLE: Record<State, string> = { none: 'Get verified', asked: 'Asked Orbit', declined: 'Not verified yet', verified: 'Verified' };

/** Where the host stands (its verification, or its change of owner): what the last write answered, till a read of the page
 * later than it. A reload that failed leaves `readAt` where it was (load.ts asOf), so the answer holds. */
export const standing = <T>(answered: { at: number; v: T } | null, readAt: Date | null, read: T | undefined) =>
  answered && !(readAt && readAt.getTime() > answered.at) ? answered.v : read;

/** The sheet's button: what it says, what it says while it's out, and what it does. None while there's a page to finish. */
export type SheetButton = { done: string | null; doing?: string; does: 'ask' | 'withdraw' | 'close' };
export function sheetButton(state: State, needs: boolean, armed: boolean): SheetButton {
  if (state === 'verified') return { done: 'Close', does: 'close' };
  if (state === 'asked') return { done: armed ? 'Tap again to withdraw' : 'Withdraw', doing: 'Withdrawing…', does: 'withdraw' };
  if (needs) return { done: null, does: 'close' };
  return { done: state === 'declined' ? 'Ask again' : 'Ask Orbit', doing: 'Asking…', does: 'ask' };
}

/** A tap right after a withdraw landed is the rest of its taps, on a button that now asks: it does nothing. */
export const strayTap = (withdrawnAt: number | null, now: number) => withdrawnAt !== null && now - withdrawnAt < ARM_WAIT;

/** Sent from the sheet to the Status row, a screen reader hears which button to use there. */
export const statusHint = (status: Status) => `Use ${moveWord(statusMoves(status, true, false)[0]?.label ?? '')} on the Status row`;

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
