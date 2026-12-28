// Which gate stands in front of the app, if any (Mobile app flow, First launch and sign-in). Pure, so gate.test.ts runs
// it on Node; src/gates.tsx draws it. One at a time, in this order: an app too old to work, a suspended account, one
// set to be deleted, then new terms. "Not open yet" was for Unifesto's cut-over night and is left out: sign-in says so
// itself when it's closed.
import { type Me, olderVersion } from '@orbit/contract';

export type Gate = { is: 'update' } | { is: 'suspended'; title: string; line?: string } | { is: 'deletion'; due: string } | { is: 'terms'; version: number };

// Saved tickets stay in reach behind every gate, so nobody is held up at a door.
const TICKETS = /^\/((slot-)?ticket\/[^/]+|account\/tickets)$/;
// The sign-in sheet has its own questions to finish first, and Google's return passes through it.
const SIGNING_IN = /^\/(login|google)$/;
// New terms offer Delete account, which may ask to confirm it's you.
const DELETING = /^\/account\/(delete|verify)$/;

export function gateOf(s: {
  path: string;
  version: string; // this app's
  min: string | null | undefined;
  suspended: string | null; // the API's message
  me: Pick<Me, 'deletionDue' | 'termsDue'> | undefined;
}): Gate | null {
  if (TICKETS.test(s.path)) return null;
  if (s.min && olderVersion(s.version, s.min)) return { is: 'update' };
  if (SIGNING_IN.test(s.path)) return null;
  if (s.suspended) return { is: 'suspended', ...told(s.suspended) };
  if (!s.me) return null;
  if (s.me.deletionDue) return { is: 'deletion', due: s.me.deletionDue };
  if (s.me.termsDue && !DELETING.test(s.path)) return { is: 'terms', version: s.me.termsDue };
  return null;
}

/** "Your account is suspended until 5 Jan: Repeated fake bookings" (api/src/http.ts) as a title and the reason under it. */
export function told(message: string): { title: string; line?: string } {
  const at = message.indexOf(': ');
  return at < 0 ? { title: message.replace(/\.$/, '') } : { title: message.slice(0, at), line: message.slice(at + 2) };
}
