// Reports and Rooms' rows and lines, pure for Node's tests (reports.test.ts); the screens are app/(in)/(staff)/reports/
// and rooms/. Rules and words are Galaxy's (galaxy/src/app/(console)/reports, rooms): a report is only resolved or
// dismissed here; the fix is on the event's, host's or room's own page, opened through openPage. Times are India's.
import { hasPage, REPORT_REASON_LABELS, REPORT_STATUS_WORDS, type Staff, type StaffReport, type StaffReportDetail, type StaffRoom, type StaffRoomMember, type StaffRoomRow } from '@orbit/contract';

import { initials } from './account.ts';
import { dayLabel, timeLabel } from './inbox.ts';
import { REPORT_TONES, type Tone } from './status.ts';

export const KINDS = { event: 'Event', host: 'Host', person: 'Person' } as const;
const NO_NAME = 'No name yet';
const DAY = 86_400_000;
const IST = 330 * 60_000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const india = (iso: string) => new Date(Date.parse(iso) + IST); // its UTC fields read as India's
const indiaDate = (t: number) => Math.floor((t + IST) / DAY);

/** "8:15" today, else "Yesterday" or "Thu 4 Dec" (inbox.ts). */
export const sentLabel = (at: string, now: number) => (dayLabel(at, now) === 'Today' ? timeLabel(at) : dayLabel(at, now));
/** "Today 8:15", "Yesterday 21:40", "Thu 4 Dec 9:05". */
export const stamp = (at: string, now: number) => `${dayLabel(at, now)} ${timeLabel(at)}`;
/** India's clock as the boards write it: "6 pm", "8:12 pm". */
export function hm(at: string): string {
  const d = india(at);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
}
/** "Fri" within a week either side of today, else "4 Dec". */
export function dayShort(at: string, now: number): string {
  const d = india(at);
  return Math.abs(indiaDate(Date.parse(at)) - indiaDate(now)) < 7 ? WEEKDAYS[d.getUTCDay()]! : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
const sameDay = (at: string, now: number) => indiaDate(Date.parse(at)) === indiaDate(now);

/** Galaxy's phone(): "+91 98765 43210"; a masked number comes as it is. */
const phone = (e164: string) => e164.replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2');
const nameOf = (s: StaffReport['subject']) => (s.kind === 'person' ? (s.person.name ?? NO_NAME) : s.name);

// ---------- Reports ----------

export type Row = { id: string; face: string; shape: 'person' | 'host' | 'thing'; title: string; sub: string; side: string };

/** A list row, as Reports3: the subject, "Event · Spam · 2 open", and when it was sent. */
export function reportRow(q: StaffReport, now: number): Row {
  const s = q.subject;
  const title = nameOf(s);
  return {
    id: q.id,
    face: initials(title),
    shape: s.kind === 'person' ? 'person' : s.kind === 'host' ? 'host' : 'thing',
    title,
    sub: `${KINDS[s.kind]} · ${REPORT_REASON_LABELS[q.reason]} · ${q.openOnSubject} open`,
    side: sentLabel(q.createdAt, now),
  };
}

export type ReportLine = { key: string; label: string; value?: string; href?: string };
export type ReportView = {
  title: string;
  tags: { text: string; tone: Tone }[];
  report: ReportLine[];
  about: ReportLine[];
  open: boolean; // Resolve and Dismiss show
};

const enc = encodeURIComponent;

/** A route param fit for an API path: the reports' and rooms' ids are uuids (the API answers 404 to anything else). */
export const isUuid = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

/**
 * A report's page, as Report3 and Galaxy's: the report, then what it's about. Event, Host, Room and Person lines open
 * their own pages (built from the report's ids, encoded) for holders of those pages; the rest see the name alone.
 */
export function reportView(q: StaffReportDetail, staff: Staff | null, now: number): ReportView {
  const s = q.subject;
  const people = hasPage(staff, 'users');
  const reporter = q.reporter.name ?? NO_NAME;
  const contact = q.reporter.phone ? phone(q.reporter.phone) : q.reporter.email;
  const report: ReportLine[] = [
    { key: 'reason', label: 'Reason', value: REPORT_REASON_LABELS[q.reason] },
    ...(q.note ? [{ key: 'note', label: q.note }] : []),
    { key: 'by', label: 'Sent by', value: [reporter, contact].filter(Boolean).join(' · '), href: people ? `/users/${enc(q.reporter.id)}` : undefined },
    { key: 'sent', label: 'Sent', value: stamp(q.createdAt, now) },
    ...(q.decidedAt ? [{ key: 'decided', label: 'Decided', value: `${stamp(q.decidedAt, now)}${q.decidedBy ? ` by ${q.decidedBy.name ?? 'staff'}` : ''}` }] : []),
    ...(q.staffNote ? [{ key: 'staffNote', label: 'Staff note', value: q.staffNote }] : []),
  ];
  const event: ReportLine = { key: 'event', label: 'Event', value: s.name, href: hasPage(staff, 'events') ? `/events/${enc(s.id)}` : undefined };
  let about: ReportLine[];
  if (s.kind === 'person') {
    const m = s.person.memberId;
    about = [
      { key: 'person', label: 'Person', value: s.person.name ?? NO_NAME, href: people ? `/users/${enc(s.person.userId)}` : undefined },
      { key: 'card', label: 'Their card', value: s.person.line ? `“${s.person.line}”` : 'Gone with their account' },
      // ?member opens their card's sheet here.
      ...(hasPage(staff, 'rooms') ? [{ key: 'room', label: 'Room', value: m ? 'Their card' : undefined, href: `/rooms/${enc(s.id)}${m ? `?member=${enc(m)}` : ''}` }] : []),
      event,
    ];
  } else if (s.kind === 'host') about = [{ key: 'host', label: 'Host', value: s.name, href: hasPage(staff, 'hosts') ? `/hosts/${enc(s.id)}` : undefined }];
  else about = [event];
  return {
    title: s.kind === 'person' ? `${nameOf(s)} in ${s.name}` : s.name,
    tags: [
      { text: REPORT_STATUS_WORDS[q.status], tone: REPORT_TONES[q.status] },
      { text: KINDS[s.kind], tone: 'plain' },
      { text: `${q.openOnSubject} open`, tone: 'plain' },
    ],
    report,
    about,
    open: q.status === 'open',
  };
}

// ---------- Rooms ----------

/** A room's row, as Rooms3: "Indie Nights · closes 1 am", and how many are in. A cancelled event's room says so, as
 * Galaxy marks it. A close or opening within the next day is its time alone ("closes 1 am"), further off its day too. */
export function roomRow(r: StaffRoomRow, now: number): Row & { members: number } {
  const when = (at: string) => (Date.parse(at) - now < DAY ? hm(at) : `${dayShort(at, now)} ${hm(at)}`);
  const phase =
    r.status === 'cancelled'
      ? 'Cancelled'
      : r.startsAt && now < Date.parse(r.startsAt)
      ? `opens ${when(r.startsAt)}`
      : r.closesAt && now < Date.parse(r.closesAt)
        ? `closes ${when(r.closesAt)}`
        : r.closesAt
          ? `closed ${dayShort(r.closesAt, now)}`
          : '';
  return { id: r.eventId, face: initials(r.title), shape: 'thing', title: r.title, sub: [r.hostName, phase].filter(Boolean).join(' · '), side: '', members: r.members };
}

export type Fact = { key: string; value: string; label: string; day?: string };

/** Room3's four facts: in the room, removed, when it opens and closes ("6 pm", "Opened · Fri"). */
export function roomFacts(r: StaffRoomRow, now: number): Fact[] {
  const time = (key: string, at: string | null, before: string, after: string): Fact[] =>
    at ? [{ key, value: hm(at), label: now < Date.parse(at) ? before : after, day: dayShort(at, now) }] : [];
  return [
    { key: 'in', value: String(r.members), label: 'In the room' },
    { key: 'removed', value: String(r.removed), label: 'Removed' },
    ...time('opens', r.startsAt, 'Opens', 'Opened'),
    ...time('closes', r.closesAt, 'Closes', 'Closed'),
  ];
}

/** A card's state tag, as Room3: Removed (red), Left, In, Not in yet. */
export function cardTag(m: StaffRoomMember): { text: string; tone: Tone } {
  if (m.removedAt) return { text: 'Removed', tone: 'bad' };
  if (m.leftAt) return { text: 'Left', tone: 'plain' };
  return { text: m.letIn ? 'In' : 'Not in yet', tone: 'plain' };
}

/** A card's line: “Here for the opener” · shares phone; "Barred from rooms" first, as Galaxy's badge, so it's never cut. */
export const cardSub = (m: StaffRoomMember) => [m.barred ? 'Barred from rooms' : '', `“${m.line}”`, m.reach.length ? `shares ${m.reach.map((x) => x.label.toLowerCase()).join(', ')}` : ''].filter(Boolean).join(' · ');

/** The card sheet's line, as RoomCard3: “line” · joined 8:12 pm, and why the act that's gone is gone. */
export function sheetLine(m: StaffRoomMember, now: number): string {
  const joined = sameDay(m.joinedAt, now) ? hm(m.joinedAt) : `${dayShort(m.joinedAt, now)} ${hm(m.joinedAt)}`;
  return [
    `“${m.line}”`,
    `joined ${joined}`,
    m.removedAt ? `removed${m.removedBy ? ` by ${m.removedBy}` : ''}` : '',
    m.barred ? 'barred from rooms' : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** What a card's sheet offers: Remove while the card is up; Bar from rooms only to holders of Rooms, while they aren't
 * barred. Neither: the card doesn't open. */
export function cardActs(staff: Staff | null, m: StaffRoomMember): { remove: boolean; bar: boolean } {
  const rooms = hasPage(staff, 'rooms');
  return { remove: rooms && !m.removedAt, bar: rooms && !m.barred };
}

/** The room after a card came down, as the API made it: no re-read, since reading a room is logged. */
export function afterRemove(r: StaffRoom, memberId: string, by: string | null, now: number): StaffRoom {
  const m = r.members.find((x) => x.id === memberId);
  if (!m || m.removedAt) return r;
  const wasIn = !m.leftAt;
  return {
    room: { ...r.room, members: r.room.members - (wasIn ? 1 : 0), removed: r.room.removed + 1 },
    members: r.members.map((x) => (x.id === memberId ? { ...x, removedAt: new Date(now).toISOString(), removedBy: by } : x)),
  };
}

/** The room after its card's person was barred: every card of theirs reads barred. */
export function afterBar(r: StaffRoom, memberId: string): StaffRoom {
  const userId = r.members.find((x) => x.id === memberId)?.userId;
  if (!userId) return r;
  return { ...r, members: r.members.map((x) => (x.userId === userId ? { ...x, barred: true } : x)) };
}
