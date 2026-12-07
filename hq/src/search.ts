// Search's logic, pure for Node's tests (search.test.ts); the screen is app/(in)/(staff)/(tabs)/search.tsx. One typed
// line fans out to the Galaxy reads this staff member's features open (their gates in api/src), each with the query
// key Galaxy's own pages use, and the answers come back as rows grouped by kind.
import { readPhone, type PaymentList, type Staff, type StaffBooking, type StaffFeature } from '@orbit/contract';

import { initials } from './account.ts';
import { rupees } from './format.ts';

export type Kind = 'people' | 'hosts' | 'bookings' | 'payments';
export const KINDS: readonly Kind[] = ['people', 'hosts', 'bookings', 'payments'];
export const KIND_TITLE: Record<Kind, string> = { people: 'People', hosts: 'Hosts', bookings: 'Bookings', payments: 'Payments' };

/** What the line looks like: a Razorpay id, an email, an Indian phone number, or else a name (or a host's link). */
export type Shape = 'razorpay' | 'email' | 'phone' | 'name';
export function shapeOf(q: string): Shape {
  const t = q.trim();
  if (/^(pay|order)_[A-Za-z0-9]+$/.test(t)) return 'razorpay';
  if (t.includes('@')) return 'email';
  const phone = readPhone(t);
  return typeof phone === 'string' && phone !== 'abroad' ? 'phone' : 'name';
}

// The platform owner holds every feature, whatever the list says.
const has = (staff: Staff, f: StaffFeature) => staff.owner || staff.features.includes(f);

/** The chips: the kinds this person can search at all. People is also Staff's, by an exact phone or email. */
export const kindsFor = (staff: Staff): Kind[] =>
  KINDS.filter((k) => (k === 'people' ? has(staff, 'people') || has(staff, 'staff') : has(staff, k === 'hosts' ? 'hosts' : 'money')));

/** One API read, and where its rows open on the web when they have no page of their own. */
export type Read = { kind: Kind; path: string; web: string };

/** The reads for a line, only those the API would answer: each route's gate and its shortest query. None: too short. */
export function readsFor(staff: Staff, q: string): Read[] {
  const t = q.trim();
  const shape = shapeOf(t);
  const e = encodeURIComponent(t);
  const exact = shape === 'phone' || shape === 'email';
  const reads: Read[] = [];
  // A Razorpay id is only ever a payment's.
  if (shape === 'razorpay') {
    if (has(staff, 'money')) reads.push({ kind: 'payments', path: `/galaxy/money/payments?q=${e}`, web: `/money/payments?q=${e}` });
    return reads;
  }
  // GET /galaxy/people: People by name (3+) or contact; Staff alone by an exact contact only.
  if ((has(staff, 'people') && (exact || t.length >= 3)) || (has(staff, 'staff') && exact))
    reads.push({ kind: 'people', path: `/galaxy/people?q=${e}`, web: `/users` });
  // GET /galaxy/hosts: a name or a link, 2+; a phone or email names no host.
  if (has(staff, 'hosts') && !exact && t.length >= 2) reads.push({ kind: 'hosts', path: `/galaxy/hosts?q=${e}`, web: `/hosts?q=${e}` });
  // GET /galaxy/bookings: Money, 3+; by person needs People too (else 403 needsPeople). A name is also an event title.
  if (has(staff, 'money') && t.length >= 3) {
    if (has(staff, 'people')) reads.push({ kind: 'bookings', path: `/galaxy/bookings?person=${e}`, web: `/money/bookings?person=${e}` });
    if (!exact) reads.push({ kind: 'bookings', path: `/galaxy/bookings?event=${e}`, web: `/money/bookings?event=${e}` });
  }
  return reads;
}

// The answers as the API sends them: GET /galaxy/people (api/src/roles/access.ts person or masked) and GET
// /galaxy/hosts have no contract type.
export type FoundPerson = { id: string; name: string | null; phone: string | null; email: string | null; suspended: boolean; since: string };
export type FoundHost = { id: string; slug: string; name: string; city: string | null; status: string; verified: boolean };

/** A result row: its face (initials, round for a person), the title split round the matched part, and where it opens. */
export type Row = { kind: Kind; id: string; face: string; title: string; sub: string; value: string; href: string };

const year = (iso: string) => iso.slice(0, 4);
const tickets = (n: number) => `${n} ticket${n === 1 ? '' : 's'}`;
const BOOKING_WORD: Record<StaffBooking['status'], string> = { confirmed: '', cancelled: 'Cancelled', cancelledByHost: 'Cancelled by host' };
const HOST_WORD: Record<string, string> = { live: 'Live', paused: 'Paused', suspended: 'Suspended', archived: 'Archived' };

/** One read's answer as rows (an answer of an unexpected shape reads as none). */
export function rowsOf(read: Read, data: unknown): Row[] {
  switch (read.kind) {
    case 'people':
      return (Array.isArray(data) ? (data as FoundPerson[]) : []).map((p) => ({
        kind: 'people', id: p.id, face: initials(p.name), title: p.name ?? 'No name',
        sub: [p.phone ?? p.email, `since ${year(p.since)}`].filter(Boolean).join(' · '),
        value: p.suspended ? 'Suspended' : '', href: `/users/${p.id}`,
      }));
    case 'hosts':
      return (Array.isArray(data) ? (data as FoundHost[]) : []).map((h) => ({
        kind: 'hosts', id: h.id, face: initials(h.name), title: h.name,
        sub: [`@${h.slug}`, h.city].filter(Boolean).join(' · '),
        value: h.status === 'live' && h.verified ? 'Verified' : (HOST_WORD[h.status] ?? h.status), href: `/hosts/${h.id}`,
      }));
    case 'bookings':
      // Galaxy has no booking page: a paid one opens its payment, a free one the list with the same search (read.web).
      return (Array.isArray(data) ? (data as StaffBooking[]) : []).map((b) => ({
        kind: 'bookings', id: b.id, face: initials(b.eventTitle), title: `${b.userName ?? 'No name'} · ${tickets(b.quantity)}`,
        sub: `${b.eventTitle} · ${b.hostName}`,
        value: BOOKING_WORD[b.status] || (b.payment ? rupees(b.payment.amountPaise) : 'Free'),
        href: b.payment ? `/money/payments/${b.payment.id}` : read.web,
      }));
    case 'payments':
      return ((data as PaymentList | null)?.payments ?? []).map((p) => ({
        kind: 'payments', id: p.id, face: initials(p.userName), title: p.razorpayPaymentId ?? p.razorpayOrderId,
        sub: [p.userName, p.eventTitle ?? p.hostName, p.status].filter(Boolean).join(' · '),
        value: rupees(p.amountPaise), href: `/money/payments/${p.id}`,
      }));
  }
}

export type Group = { kind: Kind; rows: Row[] };
/** A read's outcome: its answer, or null when it failed. */
export type Answer = { read: Read; data: unknown | null };

/**
 * The answers as groups in KINDS order: a kind whose reads all failed is left out; one that answered stays, empty or
 * not. Bookings found by person and by event are one group, each booking once.
 */
export function groupsOf(answers: Answer[]): Group[] {
  return KINDS.flatMap((kind) => {
    const ok = answers.filter((a) => a.read.kind === kind && a.data !== null);
    if (!ok.length) return [];
    const seen = new Set<string>();
    const rows = ok.flatMap((a) => rowsOf(a.read, a.data)).filter((r) => !seen.has(r.id) && !!seen.add(r.id));
    return [{ kind, rows }];
  });
}

/** Each kind's count, and all of them, for the chips. */
export function countsOf(groups: Group[]): Record<Kind | 'all', number> {
  const out = { all: 0, people: 0, hosts: 0, bookings: 0, payments: 0 };
  for (const g of groups) {
    out[g.kind] = g.rows.length;
    out.all += g.rows.length;
  }
  return out;
}

/** The title round the first place the line shows in it, any case, for the bold: [before, match, after]. */
export function splitHit(title: string, q: string): [string, string, string] {
  const t = q.trim();
  const i = t ? title.toLowerCase().indexOf(t.toLowerCase()) : -1;
  return i < 0 ? [title, '', ''] : [title.slice(0, i), title.slice(i, i + t.length), title.slice(i + t.length)];
}

// ---------- Recent ----------
export type Recent = { q: string; kind: string };
export const RECENT_CAP = 8;
const SINGULAR: Record<Kind, string> = { people: 'Person', hosts: 'Host', bookings: 'Booking', payments: 'Payment' };

/** What a past search was, as Recent shows it: its shape, or for a name the kind of its first hit. */
export function recentKind(q: string, groups: Group[]): string {
  const shape = shapeOf(q);
  if (shape === 'phone') return 'Phone';
  if (shape === 'email') return 'Email';
  if (shape === 'razorpay') return 'Payment';
  const hit = groups.find((g) => g.rows.length);
  return hit ? SINGULAR[hit.kind] : 'Name';
}

/** The list with this search first, any earlier one of the same words (any case) gone, at most RECENT_CAP. */
export const withRecent = (list: Recent[], r: Recent): Recent[] =>
  [r, ...list.filter((x) => x.q.toLowerCase() !== r.q.toLowerCase())].slice(0, RECENT_CAP);

/** The kept list, or none if it doesn't read as one. */
export function readRecents(json: string | null): Recent[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.filter((r): r is Recent => typeof r?.q === 'string' && typeof r?.kind === 'string').slice(0, RECENT_CAP) : [];
  } catch {
    return [];
  }
}

// Jump to: Galaxy's daily-work pages, in the mockup's order, those this person can open (from navFor).
export const JUMP = ['/users', '/requests', '/money/payments', '/money/refunds', '/money/payouts', '/support', '/reports', '/tickets'];
