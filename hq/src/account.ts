// Account's words, pure for Node's tests; the screen is app/(in)/account.tsx. Everything comes from GET /me (the session),
// GET /me/papers and GET /me/security: no /galaxy read, so the App Review account sees its own empty data, never samples.
import type { MyPapers, Security, Staff } from '@orbit/contract';

// As the Orbit app shows them (app/src/account/rules.ts, host/src/app/account.tsx): enough to recognise your own, not
// to read someone else's. "+91 98••• ••210", "k•••@example.com".
export const maskPhone = (e164: string) => {
  const local = e164.replace(/^\+91/, '');
  return `+91 ${local.slice(0, 2)}••• ••${local.slice(-3)}`;
};
export const maskEmail = (email: string) => {
  const at = email.indexOf('@');
  return at < 1 ? email : `${email[0]}•••${email.slice(at)}`;
};

// The head card's circle: the first letters of the first and last names, "AR"; "?" with no name.
export const initials = (name: string | null) => {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const first = words[0]![0]!;
  const last = words.length > 1 ? words[words.length - 1]![0]! : '';
  return (first + last).toUpperCase();
};

// My papers' value: "1 to sign", or nothing when all are signed (or none asked).
export const papersLabel = (p: MyPapers | null) => {
  const n = p ? p.papers.filter((x) => !x.signedAt).length : 0;
  return n ? `${n} to sign` : '';
};

// Devices' value: "2 signed in", or nothing until it loads.
export const devicesLabel = (s: Security | null) => (s ? `${s.devices.length} signed in` : '');

// The staff access as one name, for the head pill and the Roles row. `me` carries features, not role names.
export const roleLabel = (staff: Staff) =>
  staff.owner ? 'Platform owner' : !staff.confirmed ? 'Waiting to start' : `${staff.features.length} permission${staff.features.length === 1 ? '' : 's'}`;

// Roles opens Galaxy's Staff page only for those it opens to (holders of Staff, and the owner); for anyone else there's
// no page listing their own roles, so the row only reads.
export const canOpenStaff = (staff: Staff) => staff.owner || staff.features.includes('staff');
