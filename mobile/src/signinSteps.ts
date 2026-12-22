// Which sign-in screen follows the API's answer (sign-in take, approved 22 Nov 2026; the Orbit app's own steps, User flow
// doc), shared by the host apps (host/src/app/signin.tsx) and Orbit HQ (hq/src/signinSteps.ts adds Join). Codes only for
// now: a phone number or email, its code, then "Is this you?" for a phone code on a new phone, a WhatsApp number for a
// new account started by email, About you for a new account, or signed in. Pure, for Node's tests.
import type { AuthStep, Contact } from '@orbit/contract';

import type { Result } from './api';

export type Step =
  | { at: 'contact' } // a phone number or email
  | { at: 'phone'; signup: string } // a new account started by email adds its WhatsApp number
  | { at: 'code'; to: string; shown: string; signup?: string; until: number } // `until`: when Resend opens
  | { at: 'confirm'; ticket: string; name: string; since: number } // `since`: the year the account began
  | { at: 'aboutYou'; signup: string; name: string | null };

// The screen after an answer from /auth/code/verify, /auth/confirm or /auth/signup that isn't signed in yet.
export function stepAfter(s: Exclude<AuthStep, { step: 'signedIn' }>): Step {
  if (s.step === 'confirm') return { at: 'confirm', ticket: s.ticket, name: s.name, since: s.since };
  if (s.step === 'phone') return { at: 'phone', signup: s.signup };
  return { at: 'aboutYou', signup: s.signup, name: s.name };
}

type Code = Extract<Step, { at: 'code' }>;

// The code screen after /auth/code/verify said no (Play Partner canvas, NewCodeWrong and NewCodeExpired). A wrong or
// expired code stays in the cells, edged amber beside the API's words, till typing or a new code clears it; an expired
// one opens Send a new code at once. Anything else (too many tries) clears the cells for the next try.
export function refused(s: Code, error: string): { step: Code; keep: boolean } {
  return { step: error === 'codeExpired' ? { ...s, until: 0 } : s, keep: error === 'wrongCode' || error === 'codeExpired' };
}

// What the code cells hold once the field reads `text`: its digits, at most six. Over a refused code (`wrong`), what was
// added starts a new code, so a digit typed or a code pasted after the full row never sends the refused one again.
export function cellsAfter(cells: string, text: string, wrong: boolean): string {
  const digits = text.replace(/\D/g, '');
  return (wrong && digits.length > cells.length && digits.startsWith(cells) ? digits.slice(cells.length) : digits).slice(0, 6);
}

// Continue opens once the field looks like a number (10 to 13 digits) or an email (NewSignIn's own test); what the API
// can't take is then said on Continue ("Check the number or email.", "+91 numbers only"). `phone`: a number only.
export function sendable(text: string, phone = false): boolean {
  const t = text.trim();
  if (/^\+?[\d\s-]+$/.test(t)) {
    const digits = t.replace(/\D/g, '').length;
    return digits >= 10 && digits <= 13;
  }
  return !phone && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(t);
}

// /auth/code's answer, as the code screen takes it. A first send answered tooSoon goes on as sent: a code went there
// under 30 seconds ago and still works. Send a new code (`again`) answered tooSoon is what it says: no new code went.
export function asSent(r: Result<{ retryIn: number }>, again: boolean): Result<{ retryIn: number }> {
  const wait = !again && !r.ok && r.error.error === 'tooSoon' ? r.error.retryIn : undefined;
  return wait !== undefined ? { ok: true, data: { retryIn: wait } } : r;
}

// The partner apps' line under the code (NewCode): "Sent on WhatsApp to +91 ••••• •3210", the number hidden but its
// last four; an email as it was typed.
export const sentLine = (c: Contact) => (c.kind === 'phone' ? `Sent on WhatsApp to +91 ••••• •${c.e164.slice(-4)}` : `Emailed to ${c.email}`);

// Where Back goes: from a new account's WhatsApp code to its number again, keeping the sign-up; else to the start.
export const stepBack = (s: Step): Step => (s.at === 'code' && s.signup ? { at: 'phone', signup: s.signup } : { at: 'contact' });

// Whole seconds until Resend opens, never below 0.
export const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000));
// "0:24".
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
// "Is this you?"'s account: the masked name's initials ("A••• R•••" → "AR"), or none when there's no name to show.
export const initialsOf = (masked: string) => {
  const words = masked.trim().split(/\s+/).filter((w) => w.includes('•'));
  return words.length ? words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') : '';
};
