// Support and a thread (Support3, SupportThread3), pure for Node's tests (threads.test.ts); the screens are
// app/(in)/(staff)/support/. As Galaxy's support pages (galaxy/src/app/(console)/support/): threads by status, the
// person's name else their masked contact, and Close or Reopen. A reply's status is the API's answer, never guessed.
import { SUPPORT_APP_LABELS, SUPPORT_STATUS_WORDS, SUPPORT_STATUSES, type StaffSupportRow, type StaffSupportThread, type SupportStatus } from '@orbit/contract';

import { initials } from './account.ts';
import { dayLabel, timeLabel } from './inbox.ts';
import { showPhone } from './people.ts';
import { SUPPORT_TONES, type Tone } from './status.ts';

/** Support3's chips: Open, Answered, Closed (the first is chosen on opening, as Galaxy's default). */
export const STATUS_CHIPS = SUPPORT_STATUSES.map((s) => ({ key: s, label: SUPPORT_STATUS_WORDS[s] }));

/** The status a chip asks for; anything else reads Open, as Galaxy's page does. */
export const statusOf = (chip: string | undefined): SupportStatus => (SUPPORT_STATUSES.includes(chip as SupportStatus) ? (chip as SupportStatus) : 'open');

/** The person's name, else their masked contact (Galaxy's who()). */
export const who = (p: StaffSupportRow['person']) => p.name ?? (p.phone ? showPhone(p.phone) : p.email) ?? 'No name yet';

/** "9:58" today, "Yesterday", "Thu 4 Dec" before. */
export const whenShort = (at: string, now: number) => {
  const day = dayLabel(at, now);
  return day === 'Today' ? timeLabel(at) : day;
};

/** A Support3 row: initials, who, "App · last message", and when. */
export const threadRow = (t: StaffSupportRow, now: number) => ({
  face: initials(t.person.name),
  title: who(t.person),
  sub: [SUPPORT_APP_LABELS[t.app], t.preview].filter(Boolean).join(' · '),
  side: whenShort(t.updatedAt, now),
});

// The app tag as SupportThread3 words it ("Orbit app"); the hosts' apps by their names.
const APP_TAG: Record<StaffSupportRow['app'], string> = { ...SUPPORT_APP_LABELS, orbit: 'Orbit app' };

/** SupportThread3's head: the status and app tags, and "phone · email · since 9:40". */
export function threadHead(t: StaffSupportThread, now: number) {
  const tags: { text: string; tone: Tone }[] = [
    { text: SUPPORT_STATUS_WORDS[t.status], tone: SUPPORT_TONES[t.status] },
    { text: APP_TAG[t.app], tone: 'plain' },
  ];
  const contact = [t.person.phone && showPhone(t.person.phone), t.person.email, `since ${whenShort(t.createdAt, now)}`].filter(Boolean).join(' · ');
  return { title: who(t.person), tags, contact };
}

/** The header's pill: Close, or Reopen a closed thread, with the status POST /galaxy/support/:id/status takes. */
export const statusAction = (t: Pick<StaffSupportThread, 'status'>) =>
  t.status === 'closed' ? { label: 'Reopen', status: 'open' as const } : { label: 'Close', status: 'closed' as const };
