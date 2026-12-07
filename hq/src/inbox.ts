// Notifications' words, pure for Node's tests; the screen is app/(in)/(staff)/notifications.tsx. The rows are HQ's inbox
// (GET /me/inbox?app=hq): the Galaxy staff kinds, all from Orbit, opening nothing yet. Days and times are India time,
// as the people app's inbox (app/src/inbox.ts), whatever the phone's own zone.
import type { InboxRow, NoticeKind } from '@orbit/contract';

const DAY = 86_400_000;
const IST = 330 * 60_000;
const indiaDate = (t: number) => Math.floor((t + IST) / DAY);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Today", "Yesterday", "Thu 4 Dec", or "Wed 31 Dec 2025" from another year. */
export function dayLabel(at: string, now: number): string {
  const t = Date.parse(at);
  const ago = indiaDate(now) - indiaDate(t);
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  const d = new Date(t + IST); // its UTC fields read as India's
  const label = `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return d.getUTCFullYear() === new Date(now + IST).getUTCFullYear() ? label : `${label} ${d.getUTCFullYear()}`;
}

/** "10:42", "9:05": 24-hour, India time, as the take has it. */
export function timeLabel(at: string): string {
  const d = new Date(Date.parse(at) + IST);
  return `${d.getUTCHours()}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

// What each kind is about, after who it's from. A kind not here (a support reply asked from HQ) shows the sender alone.
const KIND: Partial<Record<NoticeKind, string>> = {
  staffGrantAdded: 'Access',
  staffGrantStarted: 'Access',
  staffGrantEnded: 'Access',
  staffRiskyAction: 'Risky action',
  staffHeavyPaging: 'Paging',
  broadcastWaiting: 'Broadcast',
  providerFailing: 'Delivery',
  supportReply: 'Support',
};

/** "Orbit · Risky action". */
export const fromLine = (row: Pick<InboxRow, 'from' | 'kind'>) => (KIND[row.kind] ? `${row.from} · ${KIND[row.kind]}` : row.from);

/** Newest first, under a heading per India day. */
export function inboxDays<T extends Pick<InboxRow, 'at'>>(items: readonly T[], now: number): { day: string; items: T[] }[] {
  const days: { day: string; items: T[] }[] = [];
  for (const item of [...items].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const day = dayLabel(item.at, now);
    const last = days.at(-1);
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }
  return days;
}

/** The rows and the count after marking `ids` read (none: all). The count is the API's for the whole inbox, pages not
 * read in yet too, so it drops by the rows that turned read here, never below 0; all read is 0. */
export function markedRead<T extends Pick<InboxRow, 'id' | 'read'>>(items: readonly T[], unread: number, ids?: readonly string[]) {
  const hit = (x: T) => !x.read && (!ids || ids.includes(x.id));
  const fresh = items.filter(hit).length;
  return { items: items.map((x) => (hit(x) ? { ...x, read: true } : x)), unread: ids ? Math.max(0, unread - fresh) : 0 };
}
