// Requests and a request (Requests3, Request3; Galaxy's /requests and /requests/[id]), pure for Node's tests
// (requests.test.ts). GET /galaxy/event-requests?status=&page= (oldest first, 50 a page) and GET …/:id; the answers are
// POST …/:id/approve, …/changes and …/decline, each { reason }, through the reason sheet. The screens are
// app/(in)/(staff)/requests/. The queue's second kind (EVENT23, HQAppVerify): a host asking to be verified, listed with
// ?kind=verify. Its Verify is the host's own (hosts.ts hostWrite), and its Decline the queue's.
import {
  categories, hasPage, HOST_KINDS, HOST_STATUS_WORDS, REQUEST_STATUS_WORDS, type RequestKind, type Staff, type StaffEventRequest, type StaffRequest, type StaffVerifyRequest, VERIFY_STATUS_WORDS,
} from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { when } from './format.ts';
import { dayLabel, timeLabel } from './inbox.ts';
import { REQUEST_TONES, type Tone } from './status.ts';

/** An id the API could hold (a deep link may carry anything): only one of these goes into a path. */
export const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

// Requests3 draws four chips; Withdrawn, Galaxy's fifth tab, isn't on the board. A verify ask is never sent back, so it has
// three. A chip's key names its kind too, so changing kinds reads the other list: from Open the
// first time, then from the chip picked last, if it was that kind's (PagedList keeps the pick).
export const REQUEST_CHIPS: Record<RequestKind, { key: string; label: string }[]> = {
  host: (['open', 'changes', 'approved', 'declined'] as const).map((s) => ({ key: `host:${s}`, label: REQUEST_STATUS_WORDS[s] })),
  verify: (['open', 'approved', 'declined'] as const).map((s) => ({ key: `verify:${s}`, label: VERIFY_STATUS_WORDS[s] })),
  owner: (['open', 'approved', 'declined'] as const).map((s) => ({ key: `owner:${s}`, label: REQUEST_STATUS_WORDS[s] })), // EVENT27: no screen asks for these yet
};

/** The switch over the chips, each kind with its open count once it's read. */
export const kindChips = (open: Partial<Record<RequestKind, number>>) => [
  { key: 'host', label: 'New hosts', count: open.host },
  { key: 'verify', label: 'Verify', count: open.verify },
];

/** The read for a chip's page. */
export function requestsPath(chip: string, page: number) {
  const [kind, status] = chip.split(':');
  return `/galaxy/event-requests?kind=${kind}&status=${status}&page=${page}`;
}

/** The API's page as the list takes it. An API from before EVENT23 answers any kind with people asking to host: no
 * verify asks, then, rather than theirs under Verify. */
export type RequestsPage = { requests: StaffRequest[]; total: number; page: number; pageSize: number };
export const requestsIn = (kind: RequestKind, d: RequestsPage) =>
  kind === 'verify' && d.requests.some((q) => q.kind !== 'verify') ? { items: [], total: 0 } : { items: d.requests, total: d.total, page: d.page, pageSize: d.pageSize };

export const kindWord = (kind: string) => HOST_KINDS[kind as keyof typeof HOST_KINDS] ?? kind;

/** A row's time, as Requests3 draws it: "10:42" today, else "Yesterday" or the day. */
export const sentLabel = (at: string, now: number) => {
  const day = dayLabel(at, now);
  return day === 'Today' ? timeLabel(at) : day;
};

/** A list row: the host's name, its kind, city and first event ("Host only" without one) or, asking to be verified, its
 * link's site, and when it was sent. */
export const requestRow = (q: StaffRequest, now = Date.now()) => ({
  face: initials(q.host.name),
  title: q.host.name,
  sub: [kindWord(q.host.kind), q.host.city, q.kind === 'verify' ? (linkOf(q.link)?.site ?? q.link ?? '') : q.kind === 'owner' ? '' : (q.event?.title ?? 'Host only')].filter(Boolean).join(' · '),
  side: sentLabel(q.createdAt, now),
});

/** Galaxy's rule, as the API's: staff never answer their own request, the platform owner aside. */
export const own = (me: { id: string; staff: Staff | null } | null | undefined, q: StaffRequest) => !!me && me.id === q.user.id && !me.staff?.owner;

export type Decision = 'approve' | 'changes' | 'decline' | 'verify';

/** The bar's buttons, as Galaxy shows them: none on your own request; Approve and Changes while it's open; Decline while
 * it's open or waiting on changes. In the board's order, Decline first. A verify ask, while it's open: Decline, and
 * Verify for holders of Hosts, whose write it is. */
export function decisions(me: Parameters<typeof own>[0], q: StaffRequest): Decision[] {
  if (own(me, q) || q.kind === 'owner') return [];
  if (q.kind === 'verify') return q.status !== 'open' ? [] : hasPage(me?.staff, 'hosts') ? ['decline', 'verify'] : ['decline'];
  if (q.status === 'open') return ['decline', 'changes', 'approve'];
  if (q.status === 'changes') return ['decline'];
  return [];
}

// Each answer's button, sheet and who reads the reason (Galaxy's Act `who`).
export const DECISION: Record<Decision, { button: string; title: string; placeholder: string; bad: boolean }> = {
  approve: { button: 'Approve', title: 'Approve', placeholder: 'Reason · staff see this; the requester doesn’t', bad: false },
  changes: { button: 'Changes', title: 'Ask for changes', placeholder: 'Reason · the requester sees this', bad: false },
  decline: { button: 'Decline', title: 'Decline', placeholder: 'Reason · the requester sees this', bad: true },
  verify: { button: 'Verify', title: 'Verify', placeholder: 'Reason · staff see this; the host doesn’t', bad: false },
};
/** Who reads the reason: a declined verify ask's goes to all the host's Admins. */
export const reasonHint = (q: StaffRequest, d: Decision) => (q.kind === 'verify' && d === 'decline' ? 'Reason · the host’s Admins see this' : DECISION[d].placeholder);

/** The write for an answer, its body exactly as Galaxy sends it. */
export const decisionWrite = (id: string, d: Exclude<Decision, 'verify'>, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/event-requests/${encodeURIComponent(id)}/${d}`,
  body: { reason },
});

/** The API's refusals that say the request isn't as it's shown: answered or withdrawn since, or its host renamed. */
export const outdated = (code: string) => code === 'notOpen' || code === 'changed';

type L = { label: string; sub?: string; value?: string; open?: string; muted?: boolean };

/** Request3's page: the tags under the title, then Request, Host and First event. `people`: the viewer holds Users, so
 * the sender opens; `hosts`: they hold Hosts, so an approved request's new host opens. */
export function requestFile(q: StaffEventRequest, can: { people: boolean; hosts: boolean }) {
  const tags: { text: string; tone: Tone }[] = [
    { text: REQUEST_STATUS_WORDS[q.status], tone: REQUEST_TONES[q.status] },
    { text: kindWord(q.host.kind), tone: 'plain' },
    { text: q.host.city, tone: 'plain' },
  ];
  const sender = [q.user.name ?? 'No name yet', q.user.phone, q.user.email].filter(Boolean).join(' · ');
  const request: L[] = [
    { label: 'Sent by', value: sender, ...(can.people && { open: `/users/${q.user.id}` }) },
    { label: 'Sent', value: when(q.createdAt) },
    ...(q.decidedAt ? [{ label: 'Answered', value: when(q.decidedAt) }] : []),
    ...(q.note ? [{ label: 'Reason given', sub: q.note }] : []), // staff's, for Changes or Decline
    ...(q.hostId && can.hosts ? [{ label: 'Open the new host', open: `/hosts/${q.hostId}` }] : []),
  ];
  const host: L[] = [q.host.about ? { label: q.host.about } : { label: 'No about yet', muted: true }];
  const e = q.event;
  const event: L[] = e
    ? [
        { label: e.title, value: categories.find((c) => c.slug === e.category)?.label ?? e.category },
        { label: 'Starts', value: when(e.startsAt) },
        ...(e.venue ? [{ label: 'Venue', value: e.venue }] : []),
        { label: 'Tickets', value: e.paid ? 'Paid' : 'Free' },
        ...(e.expectedSize == null ? [] : [{ label: 'Expected', value: `${whole(e.expectedSize)} people` }]),
      ]
    : [{ label: q.host.kind === 'venue' ? 'A venue, no event' : 'Host only, no event yet', muted: true }];
  return { tags, request, host, event };
}

// ---------- A host asking to be verified ----------

/** A link a host typed, as staff may open it: null unless it's a plain https address, with no port or sign-in in front of
 * the site ("https://instagram.com@evil.example" is evil.example's). `site` is the hostname in full; `more` the whole
 * address when it has more than the site. Read by hand, as React Native's URL takes anything; the API keeps the address a
 * browser makes of what was typed, so the site is already in plain letters. */
export function linkOf(link: string | null): { href: string; site: string; more: string | null } | null {
  const m = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\/([!-[\]-~]*))?$/.exec(link ?? '');
  return m && { href: m[0], site: m[1]!, more: m[2] ? m[0] : null };
}

/** A site or address as it's drawn, never sent or opened: a word joiner after each hyphen, so a long one wraps where the line
 * is full, not early with "instagram.com-" on a line of its own. */
export const unbroken = (s: string) => s.replaceAll('-', '-\u2060');

/** HQAppVerify's page: the tags under the title, Orbit's answer once there is one, the link with what must be on its page,
 * and the host. `people`: the viewer holds Users, so the sender opens; `hosts`: they hold Hosts, so the host opens. */
export function verifyFile(q: StaffVerifyRequest, can: { people: boolean; hosts: boolean }, now = Date.now()) {
  const h = q.host;
  const tags: { text: string; tone: Tone }[] = [
    { text: { ...REQUEST_STATUS_WORDS, ...VERIFY_STATUS_WORDS }[q.status], tone: REQUEST_TONES[q.status] },
    { text: kindWord(h.kind), tone: 'plain' },
    { text: h.city, tone: 'plain' },
  ];
  const time = (at: string) => `${dayLabel(at, now)} ${timeLabel(at)}`;
  const answer: L[] = q.decidedAt ? [{ label: 'Answered', value: time(q.decidedAt) }, ...(q.note ? [{ label: 'Reason given', sub: q.note }] : [])] : [];
  const link = linkOf(q.link);
  const missing = [!h.logo && 'Logo', !h.about && 'About'].filter(Boolean).join(', '); // had when it asked, gone since
  const host: L[] = [
    ...(q.askedName === h.name ? [] : [{ label: 'Asked as', value: q.askedName }]),
    { label: 'Status', value: `${HOST_STATUS_WORDS[h.status]}, ${h.visibility} page` },
    ...(missing ? [{ label: 'Missing', value: missing }] : []),
    { label: 'Sent by', value: q.user.name ?? q.user.phone ?? q.user.email ?? 'No name yet', ...(can.people && { open: `/users/${q.user.id}` }) },
    { label: 'Sent', value: time(q.createdAt) },
    ...(can.hosts ? [{ label: 'Open the host', open: `/hosts/${h.id}` }] : []),
  ];
  const lines = [link?.site ?? q.link ?? 'None', ...(link?.more ? [link.more] : [])]; // the site on a line of its own, then the whole address
  return { tags, answer, link, site: { drawn: lines.map(unbroken).join('\n'), spoken: lines.join(', ') }, must: `heyorbit.in/h/${h.slug}`, host };
}

/** The ask after Verify, whose answer is the host's: shown until the ask is read again. */
export const afterVerify = (q: StaffVerifyRequest, now: string): StaffVerifyRequest => ({ ...q, status: 'approved', decidedAt: now, updatedAt: now, host: { ...q.host, verified: true } });
