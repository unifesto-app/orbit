// Venue's Busy hours (PLAY16, Take 22): the API's last 4 weeks of play (contract VenueBusy) as a week of cells, cut to
// the venue's own hours. Pure, so busyHours.test.ts runs it on Node.
import type { VenueBusy } from '@orbit/contract';

import { clockWord, DAY_NAMES, MONDAY_FIRST, weekSpan } from './venue.ts';

// Fewer claims than this, or play in only a few of the week's hours, says nothing (the Console's rule, home.ts bookHours).
const CLAIMS_MIN = 20;
const CELLS_MIN = 5;
const WEEKS_MIN = 4 * 60; // the minutes one station has in an hour, over the 4 weeks

type Cell = { day: string; hour: string; minutes: number };

/**
 * The rows, Monday first, over the columns from the week's first opening to its last close, so past midnight sits at the
 * right. `on` is a cell's share of the peak, null when the day isn't open then (play from before the hours changed isn't
 * shown). `total` is the live stations' count. Null with too little to read, or no station to count against.
 */
export function busyHours(b: VenueBusy, week: readonly (readonly [number, number] | null)[], total: number) {
  const [from, to] = weekSpan(week);
  const columns = Array.from({ length: to - from }, (_, i) => from + i);
  const rows = MONDAY_FIRST.map((d, r) => {
    const open = week[d];
    const cells = columns.map((h): Cell | null =>
      open && h >= open[0] && h < open[1] ? { day: DAY_NAMES[d]!, hour: clockWord(h, false), minutes: b.minutes[r]![h % 24]! } : null,
    );
    return { day: DAY_NAMES[d]!, cells };
  });
  const open = rows.flatMap((r) => r.cells).filter((c) => c !== null);
  if (total < 1 || b.claims < CLAIMS_MIN || open.filter((c) => c.minutes > 0).length < CELLS_MIN) return null;

  // The first, when two tie.
  const most = (cells: Cell[]) => cells.reduce((a, c) => (c.minutes > a.minutes ? c : a));
  const top = most(open);
  const low = open.reduce((a, c) => (c.minutes < a.minutes ? c : a));
  // Never above the total: a kind can have had more of them in the 4 weeks than it has now.
  const inUse = (c: Cell) => Math.min(Math.max(Math.round(c.minutes / WEEKS_MIN), c === top ? 1 : 0), total);
  const fact = (word: string, c: Cell) => ({ word, cell: c, use: inUse(c) ? `${inUse(c)} of ${total} in use` : c.minutes ? 'almost none in use' : 'none in use' });
  const facts = [fact('Busiest', top), ...(low.minutes < top.minutes ? [fact('Quietest', low)] : [])];
  const days = rows.map((r) => {
    const cells = r.cells.filter((c) => c !== null);
    const best = cells.length ? most(cells) : null;
    return `${r.day} ${!best ? 'closed' : best.minutes ? best.hour : 'no play'}`;
  });
  return {
    facts: facts.map((f) => ({ when: `${f.cell.day.slice(0, 3)}, ${f.cell.hour}`, line: `${f.word} · ${f.use}` })),
    rows: rows.map((r) => ({ day: r.day.slice(0, 3), cells: r.cells.map((c) => ({ on: c && c.minutes / top.minutes, peak: c === top })) })),
    // Four hours, the first and last columns' included; fewer when there are fewer columns.
    axis: [...new Set([0, 1, 2, 3].map((q) => Math.floor((q * (columns.length - 1)) / 3)))].map((i) => clockWord(columns[i]!, false)),
    label: `Busy hours, last 4 weeks. ${facts.map((f) => `${f.word} ${f.cell.day}, ${f.cell.hour}, ${f.use}.`).join(' ')} Busiest by day: ${days.join(', ')}.`,
  };
}
