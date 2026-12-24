// Users and a person (Users3, User3, UserSuspend3), pure for Node's tests (people.test.ts); the screens are
// app/(in)/(staff)/users/. The gates copy Galaxy's users pages (galaxy/src/app/(console)/users/) and the API's
// (api/src/roles/routes.ts, People): holders of Users list, search by name, open a person, suspend and lift; holders of
// Staff give access, and alone they find someone by an exact phone or email only, masked, and open nobody; holders of
// Rooms lift a bar from rooms. Nobody acts on their own account. The API refuses anyway; the app never offers it.
import {
  describePages,
  type GalaxyPeople,
  type GalaxyPerson,
  type GalaxyPersonFile,
  hasPage,
  indiaDay,
  readPhone,
  type Staff,
  type StaffRole,
} from '@orbit/contract';

import { initials } from './account.ts';
import { dayLabel } from './inbox.ts';
import type { PageIn } from './lists.ts';
import type { Tone } from './status.ts';

const IST = 330 * 60_000;
const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const india = (iso: string) => new Date(Date.parse(iso) + IST); // its UTC fields read as India's

/** "3 Mar 2025", India's day. */
export const fullDay = (iso: string) => {
  const d = india(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** "Mar 2025". */
export const monthYear = (iso: string) => fullDay(iso).replace(/^\d+ /, '');
/** "14 Aug 2001" from a date of birth ("2001-08-14"), no zone. */
const dob = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return y && m && day ? `${day} ${MONTHS[m - 1]} ${y}` : d;
};
/** A full Indian number spaced as Galaxy shows it; a masked one as the API sent it. */
export const showPhone = (p: string) => p.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');

// ---------- Gates ----------
/** What this staff member does on the Users page. `list`: the paged list and search by name (Users); a holder of Staff
 * alone gets neither, only an exact phone or email search. `open`: a person's page (Users, as routes.ts TIGHTER). */
export const usersAccess = (staff: Staff | null) => ({
  list: hasPage(staff, 'users'),
  open: hasPage(staff, 'users'),
  give: hasPage(staff, 'staff'),
});

/** The actions offered on a person, as Galaxy's PersonActions and its Lift bar from rooms: none on one's own account.
 * Where the person's file says so, none the API refuses: nothing but Lift bar on the platform owner (`owner` is sent to
 * holders of Staff only), and no Give access to an app review account. */
export function actionsOn(
  staff: Staff | null,
  selfId: string | null,
  p: Pick<GalaxyPerson, 'id' | 'suspended'> & { roomBarredAt?: string | null; owner?: boolean | null; review?: boolean },
) {
  const mine = !staff || !selfId || p.id === selfId;
  const owner = p.owner === true;
  const users = !mine && !owner && hasPage(staff, 'users');
  return {
    suspend: users && !p.suspended,
    lift: users && p.suspended,
    give: !mine && !owner && !p.review && hasPage(staff, 'staff'),
    unbar: !mine && !!p.roomBarredAt && hasPage(staff, 'rooms'),
  };
}

/** Whether a line is an exact phone or email, as GET /galaxy/people reads one (an Indian number, or anything with @). */
export const isExact = (q: string) => {
  const t = q.trim();
  const phone = readPhone(t);
  return (typeof phone === 'string' && phone !== 'abroad') || t.includes('@');
};

export const EXACT_ONLY = 'Search by their exact phone number or email.';

/** The read for one page of the Users list: `path`, or `none` (show nothing, read nothing: a holder of Staff alone
 * before they search), or `refuse` (the API's own words for a search it would refuse). q is '' for the whole list. */
export function peopleRead(staff: Staff | null, q: string, page: number): { path: string } | { none: true } | { refuse: string } {
  const a = usersAccess(staff);
  if (!a.list && !a.give) return { none: true };
  if (!q) return a.list ? { path: `/galaxy/people?page=${page}` } : { none: true };
  if (!a.list && !isExact(q)) return { refuse: EXACT_ONLY };
  return { path: `/galaxy/people?q=${encodeURIComponent(q)}` };
}

/** The words where the list has no rows: Staff alone before a search, a search the API would refuse in its words, else
 * none matched. */
export function peopleEmpty(staff: Staff | null, q: string) {
  const r = peopleRead(staff, q, 1);
  return 'refuse' in r ? r.refuse : 'none' in r ? EXACT_ONLY : 'Nobody matches.';
}

/** GET /galaxy/people's answer as the list's page: a page of everyone, or a search's whole list. */
export const pageOf = (d: GalaxyPeople | GalaxyPerson[]): PageIn<GalaxyPerson> =>
  Array.isArray(d) ? { items: d } : { items: d.people, total: d.total, page: d.page, pageSize: d.pageSize };

// ---------- Rows and lines ----------
/** A Users3 row: initials, name, "phone or email · since Mar 2025", and Suspended. */
export const personRow = (p: GalaxyPerson) => ({
  face: initials(p.name),
  title: p.name ?? 'No name yet',
  sub: [p.phone ? showPhone(p.phone) : p.email, `since ${monthYear(p.since)}`].filter(Boolean).join(' · '),
  tag: p.suspended ? { text: 'Suspended', tone: 'bad' as Tone } : undefined,
});

/** User3's tags under the name. */
export function personTags(p: GalaxyPersonFile): { text: string; tone: Tone }[] {
  const tags: { text: string; tone: Tone }[] = [
    p.suspended
      ? { text: p.suspendedUntil ? `Suspended until ${indiaDay(p.suspendedUntil)}` : 'Closed for good', tone: 'bad' }
      : { text: 'Active', tone: 'plain' },
  ];
  if (p.hosts.length) tags.push({ text: 'Host admin', tone: 'plain' });
  if (p.review) tags.push({ text: 'Review account', tone: 'plain' });
  if (p.deletionDue) tags.push({ text: `Deleting ${indiaDay(p.deletionDue)}`, tone: 'plain' });
  return tags;
}

export type DetailLine = { key: string; label: string; value: string; sub?: string };

/** User3's Details, as Galaxy's: a line only for what the account has. Staff access shows only to holders of Staff
 * (the API sends null otherwise). */
export function detailLines(p: GalaxyPersonFile): DetailLine[] {
  const verified = (yes: boolean) => (yes ? 'verified' : 'not verified');
  const lines: (DetailLine | false)[] = [
    !!p.phone && { key: 'phone', label: 'Phone', value: `${showPhone(p.phone)} · ${verified(p.phoneVerified)}` },
    !!p.email && { key: 'email', label: 'Email', value: `${p.email} · ${verified(p.emailVerified)}` },
    !!p.dob && { key: 'dob', label: 'Born', value: dob(p.dob) },
    !!p.gender && { key: 'gender', label: 'Gender', value: p.gender },
    { key: 'since', label: 'On Orbit', value: `since ${fullDay(p.since)}` },
    !!p.waitlistedAt && { key: 'waitlist', label: 'Waitlist', value: `since ${fullDay(p.waitlistedAt)}` },
    p.staff !== null && { key: 'staff', label: 'Staff access', value: p.owner ? 'Platform owner' : p.staff.length ? describePages(p.staff) : 'None' },
    !!p.suspensionReason && { key: 'reason', label: 'Suspended for', value: p.suspensionReason },
    { key: 'rooms', label: 'Rooms', value: p.roomBarredAt ? `Barred since ${fullDay(p.roomBarredAt)}` : 'Not barred' },
  ];
  return lines.filter((l): l is DetailLine => !!l);
}

// What staff (or the person, for a lapse) did, in Galaxy's words (users/[id]/page.tsx DID).
const DID: Record<string, string> = {
  'people.suspend': 'Suspended the account',
  'people.lift': 'Lifted the suspension',
  'people.lapse': 'Suspension ran out',
  'staff.grant': 'Gave staff access',
  'staff.confirm': 'Confirmed staff access',
  'staff.end': 'Ended staff access',
  'rooms.remove': 'Removed a room card',
  'rooms.bar': 'Barred from rooms',
  'rooms.unbar': 'Lifted the bar from rooms',
};

/** User3's History lines: what, "by · reason" under it, and the day. */
export const historyLines = (p: GalaxyPersonFile): DetailLine[] =>
  p.history.map((h, i) => ({
    key: String(i),
    label: DID[h.action] ?? h.action,
    sub: [h.by ?? 'No name yet', h.reason].filter(Boolean).join(' · '),
    value: fullDay(h.at),
  }));

/** User3's Devices: "iPhone 15 · app", last active ("Today", "Tue 2 Dec"). */
export const deviceLines = (p: GalaxyPersonFile, now: number): DetailLine[] =>
  p.devices.map((d, i) => ({ key: `${d.since}${i}`, label: `${d.name} · ${d.client}`, value: dayLabel(d.lastActive, now) }));

// ---------- Suspend ----------
/** UserSuspend3's ends: days from today, or no end (closed for good). */
export const ENDS = [
  { key: '3', label: '3 days', days: 3 },
  { key: '7', label: '7 days', days: 7 },
  { key: '30', label: '30 days', days: 30 },
  { key: 'none', label: 'No end', days: null },
] as const;

/** Suspend's `until`, as Galaxy sends it: the end (23:59:59) of India's day `days` after today, whatever the phone's
 * zone, as an ISO moment; null with no end. India keeps no summer time, so a day is always 24 hours. */
export function suspendUntil(days: number | null, now = Date.now()): string | null {
  if (days === null) return null;
  const day = new Date(now + IST + days * DAY).toISOString().slice(0, 10);
  return new Date(`${day}T23:59:59+05:30`).toISOString();
}

export const DAY_CHANGED = 'The day has changed. Check the end and confirm again.';

/** The `until` a confirm sends: the one the sheet showed, worked out again at the tap; a refusal when India's day has
 * turned since it was shown (the sheet then shows the new end), so what's sent is always what was shown. */
export function suspendSend(days: number | null, shown: string | null, now = Date.now()): { until: string | null } | { refuse: string } {
  const until = suspendUntil(days, now);
  return until === shown ? { until } : { refuse: DAY_CHANGED };
}

/** The line under the chips: "Ends Tue 9 Dec, end of day", or what no end means. */
export const endsLine = (until: string | null) => (until ? `Ends ${indiaDay(until)}, end of day` : 'Closes the account for good.');

// ---------- Give access ----------
/** A role's line: its name, and its pages in few words. */
export const roleLine = (r: StaffRole) => ({ key: r.id, label: r.name, sub: describePages(r.permissions) });

/** POST /galaxy/staff/grants's body: only the ticked roles the API offered, once each; null when none is left. */
export function grantBody(userId: string, ticked: readonly string[], offered: readonly StaffRole[], reason: string) {
  const roleIds = [...new Set(ticked)].filter((id) => offered.some((r) => r.id === id));
  return roleIds.length ? { userId, roleIds, reason } : null;
}
