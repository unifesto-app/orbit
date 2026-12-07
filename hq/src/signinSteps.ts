// Which sign-in screen follows the API's answer: the steps every Orbit app shares (@orbit/mobile/signinSteps), plus
// Join for someone invited to the staff. Join takes the invite's email and a WhatsApp number at once: the email's code
// comes first, and when the API then asks for a WhatsApp number (no account yet, or an invite's placeholder with no
// phone), Join already has it, so its code goes straight out. Then About you for a new account, or "Is this you?" for a
// number already on one. After signing in, the gate reads the invite. Pure, for Node's tests.
import { type AuthStep, type Me, type MyStaffInvite, inviteUnderWay } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';
import { type Step as Shared, stepAfter, stepBack as sharedBack } from '@orbit/mobile/signinSteps';

export { clock, initialsOf, secondsLeft } from '@orbit/mobile/signinSteps';

// `join` on a code: Join's WhatsApp number (+91…), on the email code Join sent, so Back returns to Join and an answer
// asking for a number sends its code to this one.
type Code = Extract<Shared, { at: 'code' }> & { join?: string };
export type Step = Exclude<Shared, { at: 'code' }> | Code | { at: 'join' };

// After an answer that isn't signed in: a WhatsApp number asked for when Join has one in hand means send its code with
// this sign-up; anything else opens the shared step's screen.
export function joinAfter(s: Exclude<AuthStep, { step: 'signedIn' }>, phone: string | null): Step | { send: string; signup: string } {
  if (s.step === 'phone' && phone) return { send: phone, signup: s.signup };
  return stepAfter(s);
}

// Where Back goes: Join to the start; Join's email code to Join (what was typed is still there); a new account's
// WhatsApp code to its number again; anywhere else to the start.
export function stepBack(s: Step): Step {
  if (s.at === 'join') return { at: 'contact' };
  if (s.at === 'code' && s.join) return { at: 'join' };
  return sharedBack(s);
}

// Signed in with an email to add (a WhatsApp number matched an account without one): start the sign-in, then add it, once
// more if the answer was lost or the API busy, and sign in with the account as it is after. The staff invite is matched
// by the account's own email or phone, so without it an invited person would see No access. A refusal or a second
// failure signs in anyway, with the account as it was.
type Signed = Extract<AuthStep, { step: 'signedIn' }>;
export async function withEmail(r: Result<AuthStep>, start: (s: Signed) => void, add: (token: string) => Promise<Result<Me>>): Promise<Result<AuthStep>> {
  if (!r.ok || r.data.step !== 'signedIn' || !r.data.addEmail) return r;
  start(r.data);
  const token = r.data.addEmail.token;
  let added = await add(token);
  if (!added.ok && (added.status === 0 || added.status >= 500)) added = await add(token);
  return added.ok ? { ok: true, data: { ...r.data, me: added.data } } : r;
}

// What a signed-in account without staff access sees (staff see the screens inside): papers to sign on the web for an
// invite that's open, a wait once they're signed and access hasn't started (or has, and /me hasn't caught up), else No
// access (no invite, or one that ended, was withdrawn, declined, lapsed or deleted).
export function gateOf(invite: MyStaffInvite | null): 'papers' | 'waiting' | 'noAccess' {
  if (invite?.state === 'waiting' || invite?.state === 'active') return 'waiting';
  return invite && inviteUnderWay(invite.state) ? 'papers' : 'noAccess';
}
