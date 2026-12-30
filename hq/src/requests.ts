// Requests and a request (Requests3, Request3; Galaxy's /requests and /requests/[id]), pure for Node's tests
// (requests.test.ts). GET /galaxy/event-requests?status=&page= (oldest first, 50 a page) and GET …/:id; the answers are
// POST …/:id/approve, …/changes and …/decline, each { reason }, through the reason sheet. The screens are
// app/(in)/(staff)/requests/. The queue's second kind (EVENT23, HQAppVerify): a host asking to be verified, listed with
// ?kind=verify. Its Verify is the host's own (hosts.ts hostWrite), and its Decline the queue's. The third (EVENT27,
// HQAppOwner): a change of a host's owner, with ?kind=owner; POST …/:id/owner approves an ask and …/undo gives the host back.
import {
  categories, hasPage, HOST_KINDS, HOST_STATUS_WORDS, indiaDay, type OwnerEvidence, type OwnerWhy, REQUEST_STATUS_WORDS, type RequestKind, type Staff, type StaffEventRequest, type StaffOwnerRequest, type StaffRequest, type StaffVerifyRequest, VERIFY_STATUS_WORDS,
} from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { initials } from './account.ts';
import { inr, when } from './format.ts';
import { dayLabel, timeLabel } from './inbox.ts';
import { REQUEST_TONES, type Tone } from './status.ts';

/** An id the API could hold (a deep link may carry anything): only one of these goes into a path. */
export const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

// Requests3 draws four chips; Withdrawn, Galaxy's fifth tab, isn't on the board. A verify ask is never sent back, so it has
// three. A chip's key names its kind too, so changing kinds reads the other list: from Open the
// first time, then from the chip picked last, if it was that kind's (PagedList keeps the pick).
const OWNER_STATUS_WORDS: Record<StaffOwnerRequest['status'], string> = { open: 'Open', approved: 'Approved', declined: 'Declined', withdrawn: 'Stopped' };
export const REQUEST_CHIPS: Record<RequestKind, { key: string; label: string }[]> = {
  host: (['open', 'changes', 'approved', 'declined'] as const).map((s) => ({ key: `host:${s}`, label: REQUEST_STATUS_WORDS[s] })),
  verify: (['open', 'approved', 'declined'] as const).map((s) => ({ key: `verify:${s}`, label: VERIFY_STATUS_WORDS[s] })),
  owner: (['open', 'approved', 'declined', 'withdrawn'] as const).map((s) => ({ key: `owner:${s}`, label: OWNER_STATUS_WORDS[s] })),
};

/** The switch over the chips, each kind with its open count once it's read. */
export const kindChips = (open: Partial<Record<RequestKind, number>>) => [
  { key: 'host', label: 'New hosts', count: open.host },
  { key: 'verify', label: 'Verify', count: open.verify },
  { key: 'owner', label: 'Owner', count: open.owner },
];

/** The read for a chip's page. */
export function requestsPath(chip: string, page: number) {
  const [kind, status] = chip.split(':');
  return `/galaxy/event-requests?kind=${kind}&status=${status}&page=${page}`;
}

/** The API's page as the list takes it. An API from before EVENT23 answers any kind with people asking to host: none
 * of the other kinds, then, rather than theirs under Verify or Owner. */
export type RequestsPage = { requests: StaffRequest[]; total: number; page: number; pageSize: number };
export const requestsIn = (kind: RequestKind, d: RequestsPage) =>
  kind !== 'host' && d.requests.some((q) => q.kind !== kind) ? { items: [], total: 0 } : { items: d.requests, total: d.total, page: d.page, pageSize: d.pageSize };

/** An API from before EVENT27 refuses the owner kind itself: it has none of them. */
export const kindUnknown = (kind: RequestKind, status: number) => kind === 'owner' && status === 400;

export const kindWord = (kind: string) => HOST_KINDS[kind as keyof typeof HOST_KINDS] ?? kind;

/** A row's time, as Requests3 draws it: "10:42" today, else "Yesterday" or the day. */
export const sentLabel = (at: string, now: number) => {
  const day = dayLabel(at, now);
  return day === 'Today' ? timeLabel(at) : day;
};

/** A list row: the host's name, its kind, city and first event ("Host only" without one) or, asking to be verified, its
 * link's site, and when it was sent. A change of owner: whose it was and who it's for, why, and where it stands. */
export const requestRow = (q: StaffRequest, now = Date.now()) => ({
  face: initials(q.host.name),
  title: q.host.name,
  sub: (q.kind === 'owner'
    ? [`${named(q.from)} to ${named(q.to)}`, ownerWhy(q), q.undoneAt ? 'Undone' : q.status === 'open' ? `Decide ${opensFrom(q, now) ? `from ${opensFrom(q, now)}` : 'now'}` : '']
    : [kindWord(q.host.kind), q.host.city, q.kind === 'verify' ? (linkOf(q.link)?.site ?? q.link ?? '') : (q.event?.title ?? 'Host only')]
  )
    .filter(Boolean)
    .join(' · '),
  side: sentLabel(q.createdAt, now),
});

/** Galaxy's rule, as the API's: staff never answer their own request, the platform owner aside. */
export const own = (me: { id: string; staff: Staff | null } | null | undefined, q: StaffRequest) => !!me && me.id === q.user.id && !me.staff?.owner;

export type Decision = 'approve' | 'changes' | 'decline' | 'verify' | 'owner' | 'undo';

/** The bar's buttons, as Galaxy shows them: none on your own request; Approve and Changes while it's open; Decline while
 * it's open or waiting on changes. In the board's order, Decline first. A verify ask, while it's open: Decline, and
 * Verify for holders of Hosts, whose write it is. A change of owner: ownerDecisions. */
export function decisions(me: Parameters<typeof own>[0], q: StaffRequest): Decision[] {
  if (q.kind === 'owner') return ownerDecisions(me, q);
  if (own(me, q)) return [];
  if (q.kind === 'verify') return q.status !== 'open' ? [] : hasPage(me?.staff, 'hosts') ? ['decline', 'verify'] : ['decline'];
  if (q.status === 'open') return ['decline', 'changes', 'approve'];
  if (q.status === 'changes') return ['decline'];
  return [];
}

/** A change of owner: nothing without the evidence, which the API leaves out for staff it's about or on the host, whose
 * answers it refuses. Approve and Undo are Hosts' too, and never give the viewer the host, not even the platform owner. */
function ownerDecisions(me: Parameters<typeof own>[0], q: StaffOwnerRequest): Decision[] {
  if (!me?.staff || !q.evidence) return [];
  const hosts = hasPage(me.staff, 'hosts');
  if (q.status === 'open') return hosts && me.id !== q.to.id && (q.host.status === 'live' || q.host.status === 'paused') ? ['decline', 'owner'] : ['decline'];
  return q.status === 'approved' && q.canUndo && hosts && me.id !== q.from.id ? ['undo'] : [];
}

// Each answer's button, sheet and who reads the reason (Galaxy's Act `who`).
export const DECISION: Record<Decision, { button: string; title: string; placeholder: string; bad: boolean }> = {
  approve: { button: 'Approve', title: 'Approve', placeholder: 'Reason · staff see this; the requester doesn’t', bad: false },
  changes: { button: 'Changes', title: 'Ask for changes', placeholder: 'Reason · the requester sees this', bad: false },
  decline: { button: 'Decline', title: 'Decline', placeholder: 'Reason · the requester sees this', bad: true },
  verify: { button: 'Verify', title: 'Verify', placeholder: 'Reason · staff see this; the host doesn’t', bad: false },
  owner: { button: 'Approve', title: 'Approve', placeholder: 'Reason · staff see this; the host doesn’t', bad: false },
  undo: { button: 'Undo', title: 'Undo', placeholder: 'Reason · staff see this; the host doesn’t', bad: false },
};
/** Who reads the reason: a declined verify ask's goes to all the host's Admins, a change of owner's to whoever asked. */
export const reasonHint = (q: StaffRequest, d: Decision) =>
  d === 'undo' && q.kind === 'owner' ? `Reason · ${named(q.from)} and ${named(q.owner)} read this` : d === 'decline' && q.kind === 'verify' ? 'Reason · the host’s Admins see this' : d === 'decline' && q.kind === 'owner' ? `Reason · ${named(q.to)} sees this` : DECISION[d].placeholder;
/** The bar's button: an ask to be owner can't be approved before its day, and the button says which. */
export function barButton(q: StaffRequest, d: Decision, now = Date.now()): { label: string; off: boolean } {
  const from = d === 'owner' && q.kind === 'owner' ? opensFrom(q, now) : null;
  return { label: from ? `Approve from ${from}` : DECISION[d].button, off: !!from };
}
/** An undo's sheet: its button says who gets the host back, and its line that later changes go too, if there are any. */
export const undoSheet = (q: StaffRequest, d: Decision) =>
  d === 'undo' && q.kind === 'owner'
    ? { confirm: `Give it back to ${named(q.from)}`, line: q.undoesLater ? `${q.owner.id === q.to.id ? '' : `${named(q.owner)} has it now. `}Every change of owner since this one is undone too.` : undefined }
    : null;

/** The write for an answer, its body exactly as Galaxy sends it. */
export const decisionWrite = (id: string, d: Exclude<Decision, 'verify'>, reason: string) => ({
  method: 'POST' as const,
  path: `/galaxy/event-requests/${encodeURIComponent(id)}/${d}`,
  body: { reason },
});

/** The API's refusals that say the request isn't as it's shown: answered or withdrawn since, its host renamed, or
 * its owner changed again. */
export const outdated = (code: string) => code === 'notOpen' || code === 'changed' || code === 'ownerMoved';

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

// ---------- A change of a host's owner ----------

/** A person it names, a masked contact standing in for a name. */
const named = (u: { name: string | null; phone?: string | null; email?: string | null }) => u.name ?? u.phone ?? u.email ?? 'No name yet';
const WHY: Record<OwnerWhy, string> = { left: 'They left', unreachable: 'Can’t reach them', lostAccount: 'They lost their account' };
const ownerWhy = (q: StaffOwnerRequest) => (q.why ? WHY[q.why] : 'Handed over');

/** When an ask may first be approved, "6 Jan", or "16:20" on the day itself; null once it may. */
export function opensFrom(q: Pick<StaffOwnerRequest, 'decideFrom'>, now: number) {
  if (!q.decideFrom || Date.parse(q.decideFrom) <= now) return null;
  const day = indiaDay(q.decideFrom); // not dayLabel, which reads a day to come as Today
  return day === indiaDay(new Date(now).toISOString()) ? timeLabel(q.decideFrom) : day.replace(/^\w+ /, '');
}

// A send's status (DeliveryRow's), best first: one that arrived counts, whatever became of the others on that channel.
const TOLD: [statuses: string[], words: string][] = [
  [['delivered'], 'delivered'],
  [['sent'], 'sent'],
  [['queued', 'held', 'sending'], 'on its way'],
  [['failed', 'dropped'], 'failed'],
];
/** How our message to the owner went, "Email delivered, push not sent", and whether it went at all. */
export function toldOwner(told: OwnerEvidence['ownerTold']) {
  const best = (['email', 'push'] as const).flatMap((channel) => {
    const mine = told.filter((d) => d.channel === channel).map((d) => d.status);
    return mine.length ? [`${channel} ${TOLD.find(([s]) => s.some((x) => mine.includes(x)))?.[1] ?? 'not sent'}`] : [];
  });
  const words = best.join(', ') || 'no record';
  return { words: words[0]!.toUpperCase() + words.slice(1), went: told.some((d) => d.status === 'sent' || d.status === 'delivered') };
}

const BANK_DAYS = 7; // the API's LOCK_DAYS (api/src/hosts/owner.ts), which it doesn't send

/** HQAppOwner's page: the tags, what became of it, its owner, who it's for and the host, in groups. The evidence is left out
 * for staff it's about or on the host: they read who and why. */
export function ownerFile(q: StaffOwnerRequest, can: { people: boolean; hosts: boolean }, now = Date.now()) {
  const { host: h, to, from, owner, evidence: e } = q;
  const open = q.status === 'open';
  const time = (at: string) => `${dayLabel(at, now)} ${timeLabel(at)}`;
  const on = (at: string) => dayLabel(at, now).replace(/^(Today|Yesterday)$/, (d) => d.toLowerCase()); // inside a line
  const user = (u: { id: string }) => (can.people ? { open: `/users/${u.id}` } : {});
  const tags: { text: string; tone: Tone }[] = [
    q.undoneAt ? { text: 'Undone', tone: 'plain' } : { text: OWNER_STATUS_WORDS[q.status], tone: REQUEST_TONES[q.status] },
    { text: q.why ? 'New owner' : 'Handed over', tone: 'plain' },
  ];

  // Who stopped one is only an id: named when they're someone this page names already.
  const by = q.status === 'withdrawn' && q.decidedBy ? [from, owner, to, ...(e?.otherAdmins ?? []), ...(e?.adminsGone ?? [])].find((p) => p.id === q.decidedBy) : null;
  const word = q.status === 'declined' ? 'Declined' : q.status === 'withdrawn' ? 'Stopped' : q.why ? 'Approved' : 'Accepted';
  const bank = q.status === 'approved' && !q.undoneAt && q.decidedAt ? new Date(Date.parse(q.decidedAt) + BANK_DAYS * 86_400_000) : null;
  const answer: L[] = open
    ? []
    : [
        { label: by ? `${word} by ${named(by)}` : word, value: time(q.decidedAt ?? q.updatedAt) },
        ...(q.undoneAt ? [{ label: 'Undone', value: time(q.undoneAt) }] : []),
        ...(q.note ? [{ label: 'Reason given', sub: q.note }] : []),
        ...(q.status === 'approved' || owner.id !== from.id ? [{ label: 'Owner now', value: named(owner) }] : []),
        ...(bank && bank.getTime() > now ? [{ label: 'Bank account can change', value: indiaDay(bank.toISOString()) }] : []),
      ];

  const told = e && q.why ? toldOwner(e.ownerTold) : null;
  const fromLines: L[] = [
    { label: named(from), ...(e?.ownerSuspended ? { value: 'Suspended' } : e?.ownerSince && { value: `Since ${on(e.ownerSince)}` }), ...user(from) },
    ...(e ? [{ label: 'Last used Orbit', value: e.ownerLastActiveAt ? dayLabel(e.ownerLastActiveAt, now) : 'Not known' }] : []),
    ...(told ? [{ label: `${told.went ? 'Told' : 'Our message'} ${on(q.createdAt)}`, value: told.words }] : []),
  ];
  const toLines: L[] = [
    { label: named(to), ...(e?.adminSince && { value: `Admin since ${on(e.adminSince)}` }), ...user(to) },
    ...(q.why ? [{ label: 'Why', value: WHY[q.why] }] : []),
    ...(e?.addedBy ? [{ label: 'Added by', value: named(e.addedBy) }] : []),
    { label: q.why ? 'Asked' : 'Offered', value: time(q.createdAt) },
  ];
  const host: L[] = [
    ...(q.askedName === h.name ? [] : [{ label: 'Name when sent', value: q.askedName }]),
    { label: 'Status', value: `${HOST_STATUS_WORDS[h.status]}, ${h.verified ? 'verified' : 'not verified'}` },
    ...(e
      ? [
          { label: e.otherAdmins.length === 1 ? 'Other Admin' : 'Other Admins', value: e.otherAdmins.map(named).join(', ') || 'None' },
          ...e.adminsGone.map((g) => ({ label: named(g), sub: `Admin until ${on(g.at)}, ${g.by ? `removed by ${named(g.by)}` : 'left'}` })),
          { label: 'Earlier requests', value: e.earlierAsks ? whole(e.earlierAsks) : 'None' },
          e.bankChangedAt ? { label: 'Bank account last changed', value: dayLabel(e.bankChangedAt, now) } : { label: 'Bank account', value: 'None' },
          e.payouts.count
            ? { label: `${e.payouts.count > 1 ? `${whole(e.payouts.count)} payouts` : 'Payout'} ${open ? 'on hold' : 'asked for'}`, value: inr(e.payouts.amountPaise) }
            : { label: 'Payouts asked for', value: 'None' },
        ]
      : []),
    ...(can.hosts ? [{ label: 'Open the host', open: `/hosts/${h.id}` }] : []),
  ];
  const groups: { title: string; lines: L[] }[] = [
    { title: 'Answer', lines: answer },
    { title: owner.id === from.id ? 'Owner now' : 'Owner before', lines: fromLines },
    { title: !q.why ? 'Offered to' : open ? 'Asking' : 'Asked', lines: toLines },
    { title: 'Host', lines: host },
  ];
  return { tags, groups: groups.filter((g) => g.lines.length > 0) };
}
