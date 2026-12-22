// Content (hq-canvas/Content.dc.html): notifications sent this week, a day, and how many were delivered. The "In the app"
// facts (ad strips, Help answers, Ask Orbit, kinds off) have no numbers in the dashboard yet, so they're left out.
import type { DashboardStats } from '@orbit/contract';
import { short, whole } from '@orbit/mobile/format';

import type { SectionModel } from './model.ts';
import { drawn, last14 } from './parts.ts';

export function content(d: DashboardStats): SectionModel {
  const { sends } = d;
  // Floored and capped: 99.6% reads 99% while any failed, and never over 100.
  const pct = sends?.week ? `${Math.min(100, Math.floor((sends.delivered.week / sends.week) * 100))}% delivered` : null;
  return {
    ...(sends && {
      hero: { value: short(sends.week), sub: pct ? `Sent this week · ${pct}` : 'Sent this week', change: { now: sends.week, last: sends.prevWeek } },
    }),
    ...(sends && drawn(sends.days) && {
      graph: {
        title: 'Sent a day',
        right: { text: `${whole(sends.today)} today` },
        days: last14(sends.days),
        label: `Notifications sent a day for the last 14 days, ${whole(sends.today)} today`,
      },
    }),
    blocks: [],
    pages: { ...(pct && { Notifications: pct }) },
  };
}
