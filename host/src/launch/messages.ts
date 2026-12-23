// An event's Messages screen (EVENT10, plan NB31; board Messages in docs/context/artifacts/event-partner-canvas,
// approved 23 Dec 2026), the parts that are rules, not drawing. Pure, so node:test runs it (messages.test.ts).
import { ANNOUNCEMENTS_A_DAY, type Announcement, type Audience, type EventAnnouncements } from '@orbit/contract';

import { timeLabel } from './inbox.ts';
import { dayLabel, istDate } from './money.ts';

const NAMES: Record<Audience, string> = { everyone: 'Everyone', notCheckedIn: 'Not in yet' };
export const AUDIENCE_CHIPS = (Object.keys(NAMES) as Audience[]).map((key) => ({ key, label: NAMES[key] }));

type Counts = Pick<EventAnnouncements, 'holders' | 'notIn'>;
/** Who a send reaches: every holder, or those with nobody on their tickets admitted. */
export const reachOf = (c: Counts, audience: Audience) => (audience === 'everyone' ? c.holders : c.notIn);

/** "Send to 71 people", "Send to 1 person". */
export const sendLabel = (n: number) => `Send to ${n} ${n === 1 ? 'person' : 'people'}`;

/** Send goes with words, someone to reach and one of today's left. */
export const canSend = (text: string, left: number, reach: number) => text.trim().length > 0 && left > 0 && reach > 0;

/** Under Send: how it goes and what's left of today's 3. */
export const leftLine = (left: number) =>
  left <= 0 ? `That’s all ${ANNOUNCEMENTS_A_DAY} for today. More tomorrow.` : `By push and inbox · ${left} of ${ANNOUNCEMENTS_A_DAY} left today`;

/** A sent row's line: "Mon 7 Dec · 6:40 PM · Everyone · 63 reached", India time. */
export const sentMeta = (a: Pick<Announcement, 'createdAt' | 'audience' | 'reached'>) =>
  `${dayLabel(istDate(Date.parse(a.createdAt)))} · ${timeLabel(a.createdAt)} · ${NAMES[a.audience]} · ${a.reached} reached`;
