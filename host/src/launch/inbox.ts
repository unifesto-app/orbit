// How the host apps' Inbox lays out its messages (Play Partner's NewInbox, plan NB28 PLAY13; Event Partner shares
// it): a heading per India day, newest first, and each message's time. The Orbit app's own rules are app/src/inbox.ts.
import type { InboxRow } from '@orbit/contract';
import { markOf } from '@orbit/mobile/mark';

import type { Variant } from '../../variants.ts';

import { istDay } from './day.ts';
import { dayLabel, istDate } from './money.ts';

const IST = 19_800_000; // +05:30, all year
const DAY = 86_400_000;
const KEEP_DAYS = 180; // the inbox shows the last 180 days (Notifications flow), counted to the moment, as the app's

// A host's or venue's mark (its logo when it has one), an event's 3:4 poster, or null: Orbit's orb.
export type Picture = { host: { initials: string; bg: string; fg: string; logo: string | null } } | { poster: string; title: string } | null;

// One message: who it's from and what it is ("Respawn Zone · New booking"), the API's words, when, and its picture.
// `at` carries its offset (or Z); one without would read in the phone's own zone.
// `opens`: the API's Opens, where a tap goes (notices.ts pushHref); absent on the sample messages.
// `notice`: the catalog's kind, for the per-app look (rowLook); absent on the sample messages.
export type Message = { id: string; at: string; from: string; kind: string; text: string; picture: Picture; read?: boolean; opens?: unknown; notice?: string };

// What a row is, after who it's from: the board's word where it has one, else the catalog's kind in words
// ("teamInvite" → "Team invite").
const WORD: Record<string, string> = {
  slotBooked: 'New booking',
  slotCancelled: 'Booking cancelled',
  payoutPaid: 'Payout',
  payoutCancelled: 'Payout',
  teamAccepted: 'Team',
  teamRoleStarted: 'Team',
  teamRemoved: 'Team',
  teamLeft: 'Team',
  hostVerifyDeclined: 'Not verified',
  hostOwnerOffered: 'Hand over',
  hostOwnerAsked: 'Owner change',
  hostOwnerClosed: 'Owner change',
};
// Event Partner's Inbox board words; Play Partner keeps the catalog's.
const LAUNCH_WORD: Record<string, string> = {
  refundRequested: 'Refund request',
  eventSummary: 'After the event',
  bankChecked: 'Bank account',
  bankChanged: 'Bank account',
  showUpdate: 'Show',
  actLeft: 'Left',
};
export const kindWord = (k: string, app?: Variant) => {
  if (app === 'launch' && LAUNCH_WORD[k]) return LAUNCH_WORD[k];
  if (WORD[k]) return WORD[k];
  const words = k.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

// The API's picture: an event's poster, a host's or venue's mark (its monogram, and its logo when it has one), else
// Orbit's orb.
const link = (v: unknown) => (typeof v === 'string' && v ? v : null);
export const pictureOf = (p: InboxRow['picture']): Picture => {
  if (p && 'event' in p && link(p.event?.poster)) return { poster: p.event.poster, title: typeof p.event.title === 'string' ? p.event.title : '' };
  if (p && 'host' in p && typeof p.host?.id === 'string') return { host: { ...markOf({ id: p.host.id, name: p.host.name ?? '' }), logo: link(p.host.logo) } };
  return null;
};
// A row as the API sends it, drawn as it is: the Inbox filters nothing (who hears what is the API's, by role).
export const toMessage = (r: InboxRow): Message => ({ id: r.id, at: r.at, from: r.from, kind: kindWord(r.kind), text: r.text, picture: pictureOf(r.picture), read: r.read, opens: r.opens, notice: r.kind });

// Money news is from Orbit (Inbox board: payout and bank rows show the orb), whatever host it later opens on.
const FROM_ORBIT = new Set(['payoutPaid', 'payoutCancelled', 'bankChecked', 'bankChanged']);
type Mark = { initials: string; bg: string; fg: string };
export type Look = { orb: true } | { square: Mark } | { circle: Mark; logo: string | null } | { poster: string; title: string };
// How a row draws in each app. Event Partner (its Inbox board): the board's words, an event's poster tile, the host's
// circle with its logo or monogram, Orbit's orb for money news. Play Partner (PLAY13): the catalog's words, the
// venue's or host's square monogram, else the orb.
export function rowLook(app: Variant, m: Message): { word: string; picture: Look } {
  const word = m.notice ? kindWord(m.notice, app) : m.kind;
  const p = m.picture;
  if (!p || (app === 'launch' && m.notice && FROM_ORBIT.has(m.notice))) return { word, picture: { orb: true } };
  if ('poster' in p) return { word, picture: app === 'launch' ? { poster: p.poster, title: p.title } : { orb: true } };
  const { logo, ...mark } = p.host;
  return { word, picture: app === 'launch' ? { circle: mark, logo } : { square: mark } };
}

// The Inbox's Settings pill: Event Partner's Admins reach Notifications from the Host tab (its board has no pill);
// everyone else, Event Partner's welcome included, keeps it here.
export const settingsPill = (app: Variant, admin: boolean) => !(app === 'launch' && admin);

// The messages the Inbox shows: from the last 180 days, with a time that reads. The list, the count on the Inbox circle
// and Mark all read all start from these, so a count never points at a row that isn't there.
export const kept = <M extends Message>(messages: readonly M[], now: number) =>
  messages.filter((m) => {
    const at = Date.parse(m.at);
    return !Number.isNaN(at) && at > now - KEEP_DAYS * DAY;
  });

// How many of the shown messages are unread.
export const unreadCount = (messages: readonly Message[], read: ReadonlySet<string>, now: number) => kept(messages, now).filter((m) => !read.has(m.id)).length;

// "6:12 PM" in India time.
export function timeLabel(at: string) {
  const t = new Date(Date.parse(at) + IST);
  const h = t.getUTCHours();
  const m = String(t.getUTCMinutes()).padStart(2, '0');
  return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

// "Today", "Yesterday", or "Sat 14 Nov", for the India day of `at`. A time a little ahead of the phone's still reads Today.
export function dayHeading(at: string, now: number) {
  const ago = istDay(now) - istDay(Date.parse(at));
  return ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : dayLabel(istDate(Date.parse(at)));
}

// The shown messages, newest first, under a heading per India day.
export function inboxDays<M extends Message>(messages: readonly M[], now: number) {
  const days: { day: string; items: M[] }[] = [];
  for (const m of kept(messages, now).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const day = dayHeading(m.at, now);
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(m);
    else days.push({ day, items: [m] });
  }
  return days;
}

// The Inbox circle's count: nothing when there's nothing new, and never wider than two characters.
export const badge = (n: number) => (n <= 0 ? null : n > 9 ? '9+' : String(n));

// Marking read on the phone before the API answers: those ids (every message with none), and the inbox's unread count
// down by how many of them were new. The count is the whole inbox's, so all read is 0.
export function readLocally<M extends Message>(items: readonly M[], unread: number, ids?: readonly string[]) {
  const hit = (m: M) => !m.read && (!ids || ids.includes(m.id));
  const newly = items.filter(hit).length;
  return { items: items.map((m) => (hit(m) ? { ...m, read: true } : m)), unread: ids ? Math.max(0, unread - newly) : 0, newly };
}
