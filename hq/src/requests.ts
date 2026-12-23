// Requests and a request (Requests3, Request3; Galaxy's /requests and /requests/[id]), pure for Node's tests
// (requests.test.ts). GET /galaxy/event-requests?status=&page= (oldest first, 50 a page) and GET …/:id; the answers are
// POST …/:id/approve, …/changes and …/decline, each { reason }, through the reason sheet. The screens are
// app/(in)/(staff)/requests/.
import { categories, HOST_KINDS, REQUEST_STATUS_WORDS, type Staff, type StaffEventRequest } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { when } from './format.ts';
import { dayLabel, timeLabel } from './inbox.ts';
import { REQUEST_TONES, type Tone } from './status.ts';

/** An id the API could hold (a deep link may carry anything): only one of these goes into a path. */
export const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

// Requests3 draws four chips; Withdrawn, Galaxy's fifth tab, isn't on the board.
export const REQUEST_CHIPS = (['open', 'changes', 'approved', 'declined'] as const).map((key) => ({ key, label: REQUEST_STATUS_WORDS[key] }));

export const kindWord = (kind: string) => HOST_KINDS[kind as keyof typeof HOST_KINDS] ?? kind;

/** A list row: the host's name, its kind, city and first event ("Host only" without one), and when it was sent. */
/** A row's time, as Requests3 draws it: "10:42" today, else "Yesterday" or the day. */
export const sentLabel = (at: string, now: number) => {
  const day = dayLabel(at, now);
  return day === 'Today' ? timeLabel(at) : day;
};

export const requestRow = (q: StaffEventRequest, now = Date.now()) => ({
  face: initials(q.host.name),
  title: q.host.name,
  sub: [kindWord(q.host.kind), q.host.city, q.event?.title ?? 'Host only'].join(' · '),
  side: sentLabel(q.createdAt, now),
});

/** Galaxy's rule, as the API's: staff never answer their own request, the platform owner aside. */
export const own = (me: { id: string; staff: Staff | null } | null | undefined, q: StaffEventRequest) => !!me && me.id === q.user.id && !me.staff?.owner;

export type Decision = 'approve' | 'changes' | 'decline';

/** The bar's buttons, as Galaxy shows them: none on your own request; Approve and Changes while it's open; Decline while
 * it's open or waiting on changes. In the board's order, Decline first. */
export function decisions(me: Parameters<typeof own>[0], q: StaffEventRequest): Decision[] {
  if (own(me, q)) return [];
  if (q.status === 'open') return ['decline', 'changes', 'approve'];
  if (q.status === 'changes') return ['decline'];
  return [];
}

// Each answer's button, sheet and who reads the reason (Galaxy's Act `who`).
export const DECISION: Record<Decision, { button: string; title: string; placeholder: string; bad: boolean }> = {
  approve: { button: 'Approve', title: 'Approve', placeholder: 'Reason · staff see this; the requester doesn’t', bad: false },
  changes: { button: 'Changes', title: 'Ask for changes', placeholder: 'Reason · the requester sees this', bad: false },
  decline: { button: 'Decline', title: 'Decline', placeholder: 'Reason · the requester sees this', bad: true },
};

/** The write for an answer, its body exactly as Galaxy sends it. */
export const decisionWrite = (id: string, d: Decision, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/event-requests/${encodeURIComponent(id)}/${d}`,
  body: { reason },
});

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
