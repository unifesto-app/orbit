// Delete account's steps and words, pure for Node's tests; the screen is app/delete.tsx. Host's flow
// (host/src/app/account.tsx), its inline logic lifted out here, on the API's GET /me/deletion and GET /me/security:
// - Delete account: what goes, what blocks it, and the date; Keep my account once a deletion is asked for;
// - Confirm it's you, when this device hasn't proved a way in for 10 minutes or is in the 7-day hold after "Is this
//   you?": a code to the account's own phone or email (codes only, as HQ signs in), then POST /me/fresh;
// - the code.
import type { Security } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';

import { maskEmail, maskPhone } from './account.ts';

// GET /me/deletion (api/src/auth/deletion.ts).
export type Blocker = { kind: 'ownsHost'; hostId: string; name: string } | { kind: 'onlyStaffHolder' };
export type Deletion = { deleted: string[]; scrubbed: string[]; kept: string[]; blockers: Blocker[]; dueAt: string | null };
export type Via = 'phone' | 'email';
export type Step = { at: 'delete' } | { at: 'confirm'; sec: Security } | { at: 'code'; via: Via; to: string; shown: string; until: number }; // `until`: when Resend opens

export const GRACE_MS = 30 * 86_400_000; // the API's 30 days (GRACE_DAYS)

// "8 January 2027", in India's time.
export const day = (at: string | number) => new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

// After GET /me/security: straight on to POST /me/deletion when this device is fresh and not held, else Confirm it's you.
export const afterSecurity = (sec: Security): 'remove' | Step => (sec.fresh && !sec.heldUntil ? 'remove' : { at: 'confirm', sec });

// Back: Confirm it's you and the code go to Delete account; Delete account leaves the screen (null).
export const backFrom = (step: Step): Step | null => (step.at === 'delete' ? null : { at: 'delete' });

// When the account goes: the deletion already asked for, from GET /me/deletion once read (fresher than the session's
// account), else the session's. Null when none is asked for.
export const dueOf = (d: Deletion | null, deletionDue: string | null) => (d ? d.dueAt : deletionDue);

// The button the page ends with: Keep my account once a deletion is asked for (also when the list didn't load), Delete
// account once the list is read, faded while something blocks it, and none before then.
export function footOf(d: Deletion | null, deletionDue: string | null): 'keep' | 'delete' | 'blocked' | null {
  if (dueOf(d, deletionDue)) return 'keep';
  if (!d) return null;
  return d.blockers.length ? 'blocked' : 'delete';
}

// What blocks it, and where the fix is: an owner archives from the host's Status card (host/src/launch/status.tsx), in
// whichever host app runs it.
export const blockerLine = (b: Blocker): { label: string; note?: string } =>
  b.kind === 'ownsHost'
    ? { label: `Archive ${b.name}, or hand it to another Admin`, note: 'Archive: Status in Orbit Event Partner or Orbit Play Partner. Hand over: Team in Orbit Event Partner or the Orbit Console. A venue: the Console' }
    : { label: 'Give Staff to someone else first' };

// Confirm it's you's line. During the 7-day hold only the email proves it; with no email, the Orbit app's other ways in.
export function confirmLine({ email, heldUntil }: Pick<Security, 'email' | 'heldUntil'>) {
  if (!heldUntil) return 'A code to your account’s own number or email, before it’s deleted.';
  return email
    ? `This phone signed in by number in the last 7 days, so till ${day(heldUntil)} only your email proves it’s you.`
    : `This phone signed in by number in the last 7 days. To delete before ${day(heldUntil)}, open the Orbit app and confirm it’s you with Google, Apple or a passkey you had before.`;
}

// The codes Confirm it's you offers: the phone's (never during the hold) and the email's.
export function waysToConfirm({ phone, email, heldUntil }: Pick<Security, 'phone' | 'email' | 'heldUntil'>) {
  const ways: { via: Via; to: string; label: string; shown: string }[] = [];
  if (phone && !heldUntil) ways.push({ via: 'phone', to: phone, label: `Code to ${maskPhone(phone)}`, shown: `On WhatsApp to ${maskPhone(phone)}` });
  if (email) ways.push({ via: 'email', to: email, label: `Code to ${maskEmail(email)}`, shown: `Emailed to ${maskEmail(email)}` });
  return ways;
}

// POST /auth/code's answer: one sent under 30 seconds ago still works, so it counts as sent.
export const asSent = (r: Result<{ retryIn: number }>): Result<{ retryIn: number }> =>
  !r.ok && r.error.error === 'tooSoon' ? { ok: true, data: { retryIn: r.error.retryIn ?? 30 } } : r;
