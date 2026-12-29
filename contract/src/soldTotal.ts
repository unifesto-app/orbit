import type { EventStats, SalesMoment } from "./events.ts";
import { toBox } from "./ist.ts";
import { indiaDay } from "./status.ts";

// An event's running ticket total and its moments (pattern 24), as the Console's Overview and Event Partner's event page
// both draw it. Pure, so soldTotal.test.ts runs it on Node.
const MARKS = 6; // the latest days with a moment; earlier ones go unmarked
// The chart's width in px from which a label is drawn: a small phone, a phone, a narrow and a full desktop column. A label drawn at one is
// drawn at every wider one.
const WIDTHS = [240, 300, 500, 620] as const;
type Mark = { x: number; y: number; label: string; half: number; from: (typeof WIDTHS)[number] | null };
const dayKey = (at: string) => toBox(at).slice(0, 10); // India's day, "2026-11-27"
const shortDay = (day: string) => indiaDay(`${day}T12:00:00Z`); // "Fri 27 Nov"
const short = (name: string) => (name.length > 14 ? `${name.slice(0, 13).trimEnd()}…` : name);

/** Every ticket sold since sales opened, day on day, as a line in a 600 × 160 box, marked where the host sent an update or
 * a ticket type's sales ended. A day's moments are one mark; a label that would touch a later one is left off (`from`
 * null), its words staying in `label`. null when the API sends no moments, on a first day, or with no sales. */
export function soldTotal(days: EventStats["days"], moments: readonly SalesMoment[] | undefined, now: number) {
  if (!moments || days.length < 2 || !days.some((d) => d.tickets > 0)) return null;
  const all = days.reduce((s, d) => s + d.tickets, 0);
  let n = 0;
  const ys = days.map((d) => 152 - ((n += d.tickets) / all) * 140);
  const at = (i: number) => i / (days.length - 1);
  const path = "M" + ys.map((y, i) => `${(at(i) * 600).toFixed(1)},${y.toFixed(1)}`).join(" L");

  const byDay = new Map<number, SalesMoment[]>();
  for (const m of moments) {
    const i = days.findIndex((d) => d.day === dayKey(m.at));
    if (i >= 0) byDay.set(i, [...(byDay.get(i) ?? []), m]);
  }
  const marked = [...byDay].sort(([a], [b]) => a - b).slice(-MARKS).map(([i, ms]) => {
    const updates = ms.filter((m) => m.kind === "update").length;
    const names = ms.flatMap((m) => (m.kind === "ended" ? [m.name] : []));
    const sent = updates ? [updates === 1 ? "Update sent" : `${updates} updates sent`] : [];
    const words = [...sent, ...names.map((x) => `${short(x)} ended`)];
    const label = words.length > 1 ? `${words[0]} +${words.length - 1}` : words[0]!;
    // Half its width, guessed a little wide (12 px DM Sans) with the gap to the next one in it.
    return { i, label, half: label.length * 3.1 + 4, said: `${[...sent, ...names.map((x) => `${x} ended`)].join(" and ")} ${shortDay(days[i]!.day)}` };
  });
  const from = new Map<number, (typeof WIDTHS)[number]>();
  for (const width of WIDTHS) {
    const mid = (m: (typeof marked)[number]) => Math.min(width - m.half, Math.max(m.half, at(m.i) * width));
    for (const m of [...marked].reverse())
      if (!from.has(m.i) && marked.every((o) => o === m || !from.has(o.i) || Math.abs(mid(o) - mid(m)) >= o.half + m.half)) from.set(m.i, width);
  }
  const last = days.at(-1)!.day;
  const end = last === dayKey(new Date(now).toISOString()) ? "Today" : shortDay(last);
  return {
    path,
    marks: marked.map((m): Mark => ({ x: at(m.i) * 100, y: ys[m.i]!, label: m.label, half: m.half, from: from.get(m.i) ?? null })),
    first: shortDay(days[0]!.day),
    last: end,
    label: `${all.toLocaleString("en-IN")} tickets sold in all from ${shortDay(days[0]!.day)} to ${end === "Today" ? "today" : end}.${marked.map((m) => ` ${m.said}.`).join("")}`,
  };
}

export type SoldTotal = NonNullable<ReturnType<typeof soldTotal>>;
