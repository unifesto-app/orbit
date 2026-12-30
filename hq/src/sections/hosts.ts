// Hosts and events (hq-canvas/Hosts.dc.html): events to come, bookings a day, the check-in dial, hosts and requests.
// Venues and Slot holds have no numbers in the dashboard yet, so they're left out.
import type { DashboardStats } from '@orbit/contract';
import { whole } from '@orbit/mobile/format';

import type { Block, SectionModel } from './model.ts';
import { drawn, factsBlock, last14 } from './parts.ts';

export function hosts(d: DashboardStats): SectionModel {
  const { events, bookings, hosts: h, waiting } = d;
  // All the page's lists: people asking to host, hosts asking to be verified and changes of owner (an older API sends
  // neither of those counts).
  const requests = waiting?.requests === undefined ? undefined : waiting.requests + (waiting.verifyRequests ?? 0) + (waiting.ownerRequests ?? 0);
  const rate = bookings?.checkInRate;
  const pct = typeof rate === 'number' ? `${Math.round(rate * 100)}%` : null;
  const gauge: Block[] =
    typeof rate === 'number' && pct
      ? [
          {
            kind: 'gauge',
            heading: 'Check-in',
            share: rate,
            value: pct,
            words: 'scanned at the door',
            label: `${pct} of tickets scanned at the door`,
            note: 'Tickets scanned at the door, at events that ended in the last 30 days.',
          },
        ]
      : [];
  return {
    ...(events && { hero: { value: whole(events.upcoming), sub: `Events coming up · ${whole(events.drafts)} in draft` } }),
    ...(bookings && drawn(bookings.days) && {
      graph: {
        title: 'Bookings',
        right: { value: whole(bookings.week), change: { now: bookings.week, last: bookings.prevWeek } },
        days: last14(bookings.days),
        label: `Bookings a day for the last 14 days, ${whole(bookings.week)} this week`,
      },
    }),
    blocks: [
      ...gauge,
      ...factsBlock('Hosts', [
        h && { value: whole(h.total), key: 'Hosts', words: `${whole(h.verified)} verified` },
        requests !== undefined && { value: whole(requests), key: 'Requests', words: 'waiting' },
      ]),
    ],
    pages: {
      ...(requests !== undefined && { Requests: `${whole(requests)} waiting` }),
      ...(h && { Hosts: whole(h.total) }),
      ...(events && { Events: `${whole(events.upcoming)} coming up` }),
      ...(pct && { 'Check-in': pct }),
    },
  };
}
