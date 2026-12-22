// Company (hq-canvas/Company.dc.html): staff, tickets opened and closed a day, and what waits in Team. Applicants, Your
// papers and Documents have no numbers in the dashboard yet, so they're left out.
import type { DashboardStats, DayCount } from '@orbit/contract';
import { plural, whole } from '@orbit/mobile/format';

import type { SectionModel } from './model.ts';
import { drawn, factsBlock } from './parts.ts';

/** Two series over the same last 14 days, matched by day; a day missing from one counts 0 there. */
export function pairDays(a: DayCount[], b: DayCount[]): { days: DayCount[]; pair: DayCount[] } {
  const all = [...new Set([...a, ...b].map((x) => x.day))].sort().slice(-14);
  const on = (s: DayCount[]) => {
    const by = new Map(s.map((x) => [x.day, x.count]));
    return all.map((day) => ({ day, count: by.get(day) ?? 0 }));
  };
  return { days: on(a), pair: on(b) };
}

export function company(d: DashboardStats): SectionModel {
  const { staff, tickets, waiting } = d;
  const mine = waiting?.tickets;
  const papers = waiting?.papers;
  const invites = staff?.invites;
  const pairs = tickets && pairDays(tickets.opened, tickets.closed);
  return {
    ...(staff && {
      hero: { value: whole(staff.active), sub: !invites ? 'Staff' : `Staff · ${whole(invites)} ${plural(invites, 'invite')} open` },
    }),
    ...(tickets && pairs && drawn(pairs.days) && {
      graph: {
        title: 'Tickets',
        right: { text: `${whole(tickets.open)} open` },
        ...pairs,
        label: `Tickets opened and closed a day for the last 14 days, ${whole(tickets.open)} still open`,
      },
    }),
    blocks: factsBlock('Team', [
      tickets && { value: whole(tickets.open), key: 'Tickets', words: mine === undefined ? 'open' : `open, ${whole(mine)} yours` },
      papers !== undefined && { value: whole(papers), key: 'Papers', words: 'out for signing' },
    ]),
    pages: {
      ...(staff && { Staff: whole(staff.active) }),
      ...(tickets && { Tickets: `${whole(tickets.open)} open` }),
    },
  };
}
