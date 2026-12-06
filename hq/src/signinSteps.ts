// Which sign-in screen follows the API's answer: host/src/signinSteps.ts, trimmed. A phone number or email, its code,
// then "Is this you?" for a phone code on a new phone, or signed in. HQ never makes or finishes an account: the API's
// other answers (a WhatsApp number, or About you) come for a new account and also for one not set up yet (no phone, no
// date of birth, the current terms not accepted), so both go to `elsewhere`, which sends the person to the Orbit app or
// their staff invite. So Delete account (App Store 5.1.1(v)) doesn't apply. Pure, for Node's tests.
import type { AuthStep } from '@orbit/contract';

export type Step =
  | { at: 'contact' } // a phone number or email
  | { at: 'code'; to: string; shown: string; until: number } // `until`: when Resend opens
  | { at: 'confirm'; ticket: string; name: string; since: number } // `since`: the year the account began
  | { at: 'elsewhere' }; // an account to make or finish, which HQ doesn't do

// The screen after an answer from /auth/code/verify or /auth/confirm that isn't signed in yet.
export function stepAfter(s: Exclude<AuthStep, { step: 'signedIn' }>): Step {
  if (s.step === 'confirm') return { at: 'confirm', ticket: s.ticket, name: s.name, since: s.since };
  return { at: 'elsewhere' };
}

// Whole seconds until Resend opens, never below 0.
export const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));
// "0:24".
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// "Is this you?"'s account: the masked name's initials ("A••• R•••" → "AR"), or none when there's no name to show.
export const initialsOf = (masked: string) => {
  const words = masked.trim().split(/\s+/).filter((w) => w.includes('•'));
  return words.length ? words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') : '';
};
