// Search's logic, pure for Node's tests (search.test.ts); the screen is app/(in)/(staff)/(tabs)/search.tsx. One typed
// line fans out to the Galaxy reads this staff member's pages open (their gates in api/src), each with the query
// key Galaxy's own pages use, and the answers come back as rows grouped by kind.
import {
  readPhone,
  SUPPORT_APP_LABELS,
  type PaymentList,
  type Staff,
  type StaffBooking,
  type StaffEvents,
  type StaffPage,
  type StaffSupportList,
} from '@orbit/contract';
import { dayLabel, rupees } from '@orbit/mobile/format';

import { initials } from './account.ts';

export type Kind = 'people' | 'hosts' | 'events' | 'bookings' | 'payments' | 'support';
export const KINDS: readonly Kind[] = ['people', 'hosts', 'events', 'bookings', 'payments', 'support'];
export const KIND_TITLE: Record<Kind, string> = { people: 'People', hosts: 'Hosts', events: 'Events', bookings: 'Bookings', payments: 'Payments', support: 'Support' };

/** What the line looks like: a Razorpay id, an Orbit id, an email, an Indian phone number, or else a name (or a host's link). */
export type Shape = 'razorpay' | 'uuid' | 'email' | 'phone' | 'name';
export function shapeOf(q: string): Shape {
  const t = q.trim();
  if (/^(pay|order)_[A-Za-z0-9]+$/.test(t)) return 'razorpay';
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(t)) return 'uuid';
  if (t.includes('@')) return 'email';
  const phone = readPhone(t);
  return typeof phone === 'string' && phone !== 'abroad' ? 'phone' : 'name';
}

// The platform owner holds every page, whatever the list says.
const has = (staff: Staff, p: StaffPage) => staff.owner || staff.pages.includes(p);

// The page each kind's route is gated on; People is also Staff's (kindsFor).
const GATE: Record<Kind, StaffPage> = { people: 'users', hosts: 'hosts', events: 'events', bookings: 'bookings', payments: 'payments', support: 'support' };

/** The chips: the kinds this person can search at all. People is also Staff's, by an exact phone or email. */
export const kindsFor = (staff: Staff): Kind[] => KINDS.filter((k) => has(staff, GATE[k]) || (k === 'people' && has(staff, 'staff')));

/** One API read. */
export type Read = { kind: Kind; path: string };
/** Why a line makes no read: too short for what this person can search, or nothing they can search takes it. */
export type NoRead = 'short' | 'access';

/** The reads for a line, only those the API would answer: each route's gate and its shortest query; none says why. */
export function readsFor(staff: Staff, q: string): { reads: Read[]; why?: NoRead } {
  const reads = readsOf(staff, q);
  if (reads.length) return { reads };
  // Whether any length of this shape would read something: else it's their access, not the line.
  const shape = shapeOf(q);
  const can =
    shape === 'razorpay'
      ? has(staff, 'payments')
      : shape === 'uuid'
        ? has(staff, 'bookings')
        : shape === 'name'
          ? has(staff, 'users') || has(staff, 'hosts') || has(staff, 'events') || has(staff, 'bookings') || has(staff, 'support')
          : has(staff, 'users') || has(staff, 'staff') || has(staff, 'support');
  return { reads, why: can ? 'short' : 'access' };
}

function readsOf(staff: Staff, q: string): Read[] {
  const t = q.trim();
  const shape = shapeOf(t);
  const e = encodeURIComponent(t);
  const exact = shape === 'phone' || shape === 'email';
  const reads: Read[] = [];
  // A Razorpay id is only ever a payment's; an Orbit id is read only as an event's (the bookings route takes one).
  if (shape === 'razorpay') {
    if (has(staff, 'payments')) reads.push({ kind: 'payments', path: `/galaxy/money/payments?q=${e}` });
    return reads;
  }
  if (shape === 'uuid') {
    if (has(staff, 'bookings')) reads.push({ kind: 'bookings', path: `/galaxy/bookings?event=${e}` });
    return reads;
  }
  // GET /galaxy/people: Users by name (3+) or contact; Staff alone by an exact contact only.
  if ((has(staff, 'users') && (exact || t.length >= 3)) || (has(staff, 'staff') && exact))
    reads.push({ kind: 'people', path: `/galaxy/people?q=${e}` });
  // GET /galaxy/hosts: a name or a link, 2+; a phone or email names no host.
  if (has(staff, 'hosts') && !exact && t.length >= 2) reads.push({ kind: 'hosts', path: `/galaxy/hosts?q=${e}` });
  // GET /galaxy/events: Events, a title or a link, 2+.
  if (has(staff, 'events') && !exact && t.length >= 2) reads.push({ kind: 'events', path: `/galaxy/events?q=${e}` });
  // GET /galaxy/bookings: Bookings, 3+; by person needs Users too (else 403 needsPeople). A name is also an event title.
  if (has(staff, 'bookings') && t.length >= 3) {
    if (has(staff, 'users')) reads.push({ kind: 'bookings', path: `/galaxy/bookings?person=${e}` });
    if (!exact) reads.push({ kind: 'bookings', path: `/galaxy/bookings?event=${e}` });
  }
  // GET /galaxy/support: Support, a person's threads by contact or by name (3+).
  if (has(staff, 'support') && (exact || t.length >= 3)) reads.push({ kind: 'support', path: `/galaxy/support?q=${e}` });
  return reads;
}

// The answers as the API sends them: GET /galaxy/people (api/src/roles/access.ts person or masked) and GET
// /galaxy/hosts have no contract type.
export type FoundPerson = { id: string; name: string | null; phone: string | null; email: string | null; suspended: boolean; since: string };
export type FoundHost = { id: string; slug: string; name: string; city: string | null; status: string; verified: boolean };

/** A result row: its face (initials, round for a person), the title split round the matched part, and where it opens. */
export type Row = { kind: Kind; id: string; face: string; title: string; sub: string; value: string; href: string };

const year = (iso: string) => iso.slice(0, 4);
// India's day of a moment, as "13 Dec".
const istDay = (iso: string) => dayLabel(new Date(Date.parse(iso) + 330 * 60_000).toISOString().slice(0, 10));
const tickets = (n: number) => `${n} ticket${n === 1 ? '' : 's'}`;
const BOOKING_WORD: Record<StaffBooking['status'], string> = { confirmed: '', cancelled: 'Cancelled', cancelledByHost: 'Cancelled by host' };
const HOST_WORD: Record<string, string> = { live: 'Live', paused: 'Paused', suspended: 'Suspended', archived: 'Archived' };
const SUPPORT_WORD: Record<string, string> = { open: 'Open', answered: 'Answered', closed: 'Closed' };

/** One read's answer as rows (an answer of an unexpected shape reads as none). */
export function rowsOf(kind: Kind, data: unknown): Row[] {
  const id = encodeURIComponent;
  switch (kind) {
    case 'people':
      return (Array.isArray(data) ? (data as FoundPerson[]) : []).map((p) => ({
        kind: 'people', id: p.id, face: initials(p.name), title: p.name ?? 'No name',
        sub: [p.phone ?? p.email, `since ${year(p.since)}`].filter(Boolean).join(' · '),
        value: p.suspended ? 'Suspended' : '', href: `/users/${id(p.id)}`,
      }));
    case 'hosts':
      return (Array.isArray(data) ? (data as FoundHost[]) : []).map((h) => ({
        kind: 'hosts', id: h.id, face: initials(h.name), title: h.name,
        sub: [`@${h.slug}`, h.city].filter(Boolean).join(' · '),
        value: h.status === 'live' && h.verified ? 'Verified' : (HOST_WORD[h.status] ?? h.status), href: `/hosts/${id(h.id)}`,
      }));
    case 'events':
      return ((data as StaffEvents | null)?.events ?? []).map((v) => ({
        kind: 'events', id: v.id, face: initials(v.title), title: v.title,
        sub: [v.host.name, v.startsAt && istDay(v.startsAt)].filter(Boolean).join(' · '),
        value: v.status === 'draft' ? 'Draft' : v.status === 'cancelled' ? 'Cancelled' : tickets(v.sold), href: `/events/${id(v.id)}`,
      }));
    case 'bookings':
      // Galaxy has no booking page: a paid one opens its payment, a free one the bookings list. No query on it: Galaxy's
      // page ignores one, and a typed phone or email must not sit in the browser's history.
      return (Array.isArray(data) ? (data as StaffBooking[]) : []).map((b) => ({
        kind: 'bookings', id: b.id, face: initials(b.eventTitle), title: `${b.userName ?? 'No name'} · ${tickets(b.quantity)}`,
        sub: `${b.eventTitle} · ${b.hostName}`,
        value: BOOKING_WORD[b.status] || (b.payment ? rupees(b.payment.amountPaise) : 'Free'),
        href: b.payment ? `/money/payments/${id(b.payment.id)}` : '/money/bookings',
      }));
    case 'payments':
      return ((data as PaymentList | null)?.payments ?? []).map((p) => ({
        kind: 'payments', id: p.id, face: initials(p.userName), title: p.razorpayPaymentId ?? p.razorpayOrderId,
        sub: [p.userName, p.eventTitle ?? p.hostName, p.status].filter(Boolean).join(' · '),
        value: rupees(p.amountPaise), href: `/money/payments/${id(p.id)}`,
      }));
    case 'support':
      // No phone or email on the row, masked or not: the name and what they wrote say whose it is.
      return ((data as StaffSupportList | null)?.threads ?? []).map((t) => ({
        kind: 'support', id: t.id, face: initials(t.person.name), title: [t.person.name ?? 'No name', t.preview].filter(Boolean).join(' · '),
        sub: `${SUPPORT_APP_LABELS[t.app]} · ${istDay(t.updatedAt)}`,
        value: SUPPORT_WORD[t.status] ?? t.status, href: `/support/${id(t.id)}`,
      }));
  }
}

/** A kind's rows, or `failed` when every read of it failed (Couldn't load). */
export type Group = { kind: Kind; rows: Row[]; failed?: true };
/** A read's outcome: its answer, or null when it failed. */
export type Answer = { read: Read; data: unknown | null };

/**
 * The answers as groups in KINDS order, one per kind read: `failed` if all its reads failed, else its rows, empty or
 * not. Bookings found by person and by event are one group, each booking once.
 */
export function groupsOf(answers: Answer[]): Group[] {
  return KINDS.flatMap((kind): Group[] => {
    const mine = answers.filter((a) => a.read.kind === kind);
    if (!mine.length) return [];
    const ok = mine.filter((a) => a.data !== null);
    if (!ok.length) return [{ kind, rows: [], failed: true }];
    const seen = new Set<string>();
    const rows = ok.flatMap((a) => rowsOf(kind, a.data)).filter((r) => !seen.has(r.id) && !!seen.add(r.id));
    return [{ kind, rows }];
  });
}

/** Each kind's count, and all of them, for the chips; none for a kind not read or not loaded, so no chip claims 0. */
export function countsOf(groups: Group[]): Partial<Record<Kind | 'all', number>> {
  const out: Partial<Record<Kind | 'all', number>> = {};
  for (const g of groups) if (!g.failed) out[g.kind] = g.rows.length;
  if (groups.some((g) => !g.failed)) out.all = groups.reduce((n, g) => n + g.rows.length, 0);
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
const SINGULAR: Record<Kind, string> = { people: 'Person', hosts: 'Host', events: 'Event', bookings: 'Booking', payments: 'Payment', support: 'Support' };

/** What a past search was, as Recent shows it: a payment, or for a name the kind of its first hit. */
export function recentKind(q: string, groups: Group[]): string {
  if (shapeOf(q) === 'razorpay') return 'Payment';
  const hit = groups.find((g) => g.rows.length);
  return hit ? SINGULAR[hit.kind] : 'Name';
}

/** Only names and Razorpay ids are kept: someone else's phone or email never stays on a staff member's phone. */
export const keepsRecent = (q: string) => ['name', 'razorpay'].includes(shapeOf(q));

/** The list with this search first, any earlier one of the same words (any case) gone, at most RECENT_CAP. A phone,
 * email or id isn't added. */
export const withRecent = (list: Recent[], r: Recent): Recent[] =>
  keepsRecent(r.q) ? [r, ...list.filter((x) => x.q.toLowerCase() !== r.q.toLowerCase())].slice(0, RECENT_CAP) : list;

/** The kept list, or none if it doesn't read as one. */
export function readRecents(json: string | null): Recent[] {
  try {
    const v: unknown = JSON.parse(json ?? '[]');
    return Array.isArray(v) ? v.filter((r): r is Recent => typeof r?.q === 'string' && typeof r?.kind === 'string' && keepsRecent(r.q)).slice(0, RECENT_CAP) : [];
  } catch {
    return [];
  }
}

// Jump to: Galaxy's daily-work pages, in the mockup's order, those this person can open (from navFor).
export const JUMP = ['/users', '/requests', '/money/payments', '/money/refunds', '/money/payouts', '/support', '/reports', '/tickets'];
