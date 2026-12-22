// Community (hq-canvas/Community.dc.html): accounts, sign-ups a day, and what waits in Queues. Rooms and Deleted have no
// numbers in the dashboard yet, so they're left out.
import type { DashboardStats } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import type { SectionModel } from './model.ts';
import { drawn, factsBlock, last14 } from './parts.ts';

export function community(d: DashboardStats): SectionModel {
  const { people, waiting } = d;
  const support = waiting?.support;
  const reports = waiting?.reports;
  return {
    ...(people && { hero: { value: whole(people.total), sub: `Accounts · ${whole(people.today)} new today` } }),
    ...(people && drawn(people.days) && {
      graph: {
        title: 'Sign-ups',
        right: { value: whole(people.week), change: { now: people.week, last: people.prevWeek } },
        days: last14(people.days),
        label: `Sign-ups a day for the last 14 days, ${whole(people.week)} this week`,
      },
    }),
    blocks: factsBlock('Waiting', [
      support !== undefined && { value: whole(support), key: 'Support', words: 'open' },
      reports !== undefined && { value: whole(reports), key: 'Reports', words: 'open' },
    ]),
    pages: {
      ...(people && { Users: whole(people.total) }),
      ...(support !== undefined && { Support: `${whole(support)} open` }),
      ...(reports !== undefined && { Reports: `${whole(reports)} open` }),
    },
  };
}
