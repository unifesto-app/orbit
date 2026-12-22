// Joining the staff in the app (HQ build plan PR 21), as Galaxy's /onboarding and /papers: accept the invite, sign each
// paper with a typed name and a code on WhatsApp, then wait for another staff member to confirm. The gate's step for the
// invite, and what a failed code-send or signing does next (as Event Partner's agreement.tsx). Pure, for Node's tests.
import type { ApiError, MyStaffInvite } from '@orbit/contract';
import { dayLabel } from '@orbit/mobile/format';

export type Onboarding =
  | { at: 'accept' }
  | { at: 'sign'; signed: number; total: number; next: string | null }
  | { at: 'waiting'; signed: number; total: number }
  | { at: 'noAccess' };

// What a signed-in account without staff access sees (staff see the screens inside): an invite to accept, papers to
// sign, a wait once they're signed and access hasn't started (or has, and /me hasn't caught up), else No access (no
// invite, or one that ended, was withdrawn, declined, lapsed or deleted).
export function stepOf(invite: MyStaffInvite | null): Onboarding {
  if (!invite) return { at: 'noAccess' };
  const total = invite.papers.length;
  const signed = invite.papers.filter((p) => p.signedAt).length;
  switch (invite.state) {
    case 'invited':
      return { at: 'accept' };
    case 'accepted': {
      if (signed === total) return { at: 'waiting', signed, total }; // the last one signed as this was read
      return { at: 'sign', signed, total, next: invite.papers.find((p) => p.id && !p.signedAt)?.id ?? null };
    }
    case 'waiting':
    case 'active':
      return { at: 'waiting', signed, total };
    default:
      return { at: 'noAccess' };
  }
}

export type AfterFail = { do: 'signed' } | { do: 'back' } | { do: 'retry'; say: string } | { do: 'say'; say: string };

// A failed code-send or signing. `signed`: signed already, a retry after a lost answer, so it counts as done and is never
// signed again. A paper that changed or went (a newer version asks anew under a new id; withdrawn) goes back to the
// invite, whose re-read lists the new paper or ends in No access: this id is spent, so reading it again can't help. A wrong,
// expired or spent code clears for the next. Anything else (offline, the API down, a code too soon) keeps the name and
// the code, so trying again is one tap: the API signs at most once, and a second try answers `signed`.
export function afterFail(r: { status: number; error: Pick<ApiError, 'error' | 'message'> }): AfterFail {
  const e = r.error.error;
  if (e === 'signed') return { do: 'signed' };
  if (r.status === 404 || e === 'newer' || e === 'notOpen') return { do: 'back' };
  if (e === 'wrongCode' || e === 'codeExpired' || e === 'tooMany') return { do: 'retry', say: r.error.message };
  return { do: 'say', say: r.error.message };
}

const IST = 5.5 * 3_600_000;
/** A moment as its day in India: "21 Dec". */
export const shortDay = (at: string) => dayLabel(new Date(Date.parse(at) + IST).toISOString().slice(0, 10));

// A paper's id as the API gives it. A deep link (orbithq://paper/<anything>) is checked before it goes into a path.
export const isPaperId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
