// Broadcasts (Broadcasts3, BroadcastNew3, Broadcast3), pure for Node's tests (broadcasts.test.ts); the screens are
// app/(in)/(staff)/notify/broadcasts/. Rules, bodies and words are Galaxy's (galaxy/src/app/(console)/notifications/
// broadcasts/) and the API's (api/src/broadcasts.ts): written as waiting, then a second Notifications holder confirms it
// (the author only when the API says canConfirm). The audience is counted for the segment as it stands before Save is on.
import { type Broadcast, type BroadcastChannel, type BroadcastSegment, BROADCAST_STATUS_WORDS, BROADCAST_TYPE_WORDS, type BroadcastType, CHANNEL_WORDS, fromBox, type Staff } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import { when } from './format.ts';
import { allowed } from './routes.ts';
import { BROADCAST_TONES, type Tone } from './status.ts';

export const BASE = '/galaxy/notifications/broadcasts';
/** …/broadcasts/:id[/confirm|/cancel], the id encoded. */
export const broadcastPath = (id: string, act?: 'confirm' | 'cancel') => `${BASE}/${encodeURIComponent(id)}${act ? `/${act}` : ''}`;

// ---------- The form (BroadcastNew3) ----------
export type By = 'all' | 'city' | 'host' | 'event';
export type Draft = {
  type: BroadcastType;
  by: By;
  city: string;
  hostId: string;
  eventId: string;
  push: boolean;
  email: boolean;
  later: boolean;
  at: string; // India's box text, "2026-12-24T18:30"; '' for none
  title: string;
  text: string;
};
// Galaxy's form as it opens: News, Everyone, push and email ticked, once confirmed; a city starts on Hyderabad.
export const BLANK: Draft = { type: 'news', by: 'all', city: 'Hyderabad', hostId: '', eventId: '', push: true, email: true, later: false, at: '', title: '', text: '' };

export const TITLE_MAX = 80;
export const TEXT_MAX = 500;
export const WHEN_OPTIONS = [
  { key: 'now', label: 'Once confirmed' },
  { key: 'later', label: 'At a time' },
];

/** The segment the form picked, as Galaxy's segmentOf. */
export const segmentOf = (d: Draft): BroadcastSegment =>
  d.by === 'city' ? { city: d.city } : d.by === 'host' ? { hostId: d.hostId.trim() } : d.by === 'event' ? { eventId: d.eventId.trim() } : { all: true };
/** One string per audience: a count holds for this one only. */
export const segmentKey = (d: Draft) => JSON.stringify(segmentOf(d));

/** A count of one audience; the form's is null until Count audience answers. */
export type Counted = { key: string; n: number } | null;
/** The count, while the audience is still the one counted; null once it changes (Count again). */
export const countFor = (d: Draft, c: Counted) => (c && c.key === segmentKey(d) ? c.n : null);
/** POST …/broadcasts/count. */
export const countBody = (d: Draft) => ({ segment: segmentOf(d) });

/** Save is on once the audience as it stands is counted, with a title and text (and a time, for later). */
export const canSave = (d: Draft, c: Counted) => countFor(d, c) !== null && !!d.title.trim() && !!d.text.trim() && (!d.later || !!d.at);

/** POST …/broadcasts, as Galaxy's compose: a later time typed in India's time, so it carries +05:30 whatever the
 * phone's zone. */
export const saveBody = (d: Draft) => {
  const sendAt = d.later && d.at ? fromBox(d.at) : undefined;
  return {
    type: d.type,
    segment: segmentOf(d),
    channels: [...(d.push ? ['push'] : []), ...(d.email ? ['email'] : [])] as BroadcastChannel[],
    title: d.title.trim(),
    text: d.text.trim(),
    ...(sendAt ? { sendAt } : {}),
  };
};

/** A save with no answer (status 0), a 2xx whose body couldn't be read, or a server error may have landed; the API has no idempotency key, so a second
 * Save could make two. Null for a plain refusal, whose own message shows. */
export const MAYBE_SAVED = 'It may have been saved. Pull Broadcasts to check before saving again.';
export const saveFailed = (status: number) => (status === 0 || (status >= 200 && status < 300) || status >= 500 ? MAYBE_SAVED : null);

/** "1,880 people", "1 person". */
export const people = (n: number) => `${whole(n)} ${n === 1 ? 'person' : 'people'}`;

// ---------- The list and a broadcast (Broadcasts3, Broadcast3) ----------
// The board's words for waiting; the rest are contract's.
const STATUS = { ...BROADCAST_STATUS_WORDS, waiting: 'To confirm' };
export const statusTag = (b: Broadcast): { text: string; tone: Tone } => ({ text: STATUS[b.status], tone: BROADCAST_TONES[b.status] });

/** Who it goes to, short: "Everyone", "Hyderabad", "Host followers", "Event guests" (the API sends ids, not names). */
export const audienceName = (s: BroadcastSegment) => ('city' in s ? s.city : 'hostId' in s ? 'Host followers' : 'eventId' in s ? 'Event guests' : 'Everyone');

/** Push and email as picked; the inbox always gets it. */
export const channelsLine = (b: Broadcast) => (b.channels.length ? b.channels.map((c) => CHANNEL_WORDS[c]).join(' · ') : 'Inbox only');

/** A row of Broadcasts3: type · audience · then who wrote it (waiting), its time (scheduled) or how far it got. */
export const broadcastRow = (b: Broadcast) => ({
  title: b.title,
  sub: [
    BROADCAST_TYPE_WORDS[b.type],
    'city' in b.segment ? b.segment.city : audienceName(b.segment).toLowerCase(),
    b.status === 'waiting' ? b.author.name : b.status === 'scheduled' && b.sendAt ? when(b.sendAt) : b.status === 'sending' || b.status === 'sent' ? `${whole(b.sent)} of ${whole(b.audienceCount)}` : null,
  ]
    .filter(Boolean)
    .join(' · '),
  tag: statusTag(b),
});

/** Broadcast3's Audience line: a host's followers or an event's guests open that host or event when this person may
 * open it there; otherwise the id shows, as Galaxy's segmentName. */
export const audienceLine = (s: BroadcastSegment, staff: Staff | null): { label: string; value: string; open?: string } => {
  const page = 'hostId' in s ? `/hosts/${encodeURIComponent(s.hostId)}` : 'eventId' in s ? `/events/${encodeURIComponent(s.eventId)}` : null;
  if (page && allowed(staff, page)) return { label: 'Audience', value: audienceName(s), open: page };
  return { label: 'Audience', value: 'hostId' in s ? `Followers of host ${s.hostId}` : 'eventId' in s ? `Guests of event ${s.eventId}` : audienceName(s) };
};

/** Broadcast3's lines under Sends to, then how it went and why it was cancelled when there's anything to say. */
export const broadcastLines = (b: Broadcast, staff: Staff | null) =>
  [
    audienceLine(b.segment, staff),
    { label: 'People', value: whole(b.audienceCount), figure: true },
    { label: 'Channels', value: channelsLine(b) },
    { label: 'When', value: b.sendAt ? when(b.sendAt) : 'Once confirmed' },
    { label: 'Written by', value: `${b.author.name ?? '–'} · ${when(b.createdAt)}` },
    b.confirmer ? { label: 'Confirmed by', value: b.confirmer.name ?? '–' } : b.autoSent ? { label: 'Confirmed by', value: 'Sent after the 24 h wait' } : null,
    b.status === 'sending' || b.status === 'sent' || b.sent || b.failed ? { label: 'Sent', value: whole(b.sent), figure: true } : null,
    b.failed ? { label: 'Failed', value: whole(b.failed), figure: true } : null,
    b.reason ? { label: 'Why cancelled', value: b.reason } : null,
  ].filter((l): l is { label: string; value: string; figure?: boolean; open?: string } => !!l);

/** Cancel while waiting, scheduled or part sent; Confirm only when the API says so. */
export const broadcastActs = (b: Broadcast) => {
  const cancel = b.status === 'waiting' || b.status === 'scheduled' || b.status === 'sending';
  return { cancel, confirm: b.canConfirm, otherConfirms: b.status === 'waiting' && !b.canConfirm };
};
export const OTHER_CONFIRMS = 'Someone else with Platform has to confirm it.';

/** Confirm's line, as Galaxy's preview: "Goes to 1,240 people by push and email". */
export const preview = (b: Broadcast) => `Goes to ${people(b.audienceCount)} ${b.channels.length ? `by ${b.channels.join(' and ')}` : 'in their inbox only'}`;
