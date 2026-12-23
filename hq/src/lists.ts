// The shared parts' rules, pure for Node's tests (lists.test.ts): a paged list's pages, the search box's query, the
// reason sheet's rule, a hold-and-drag list's moves and the date fields' India time. The parts are list.tsx, sheet.tsx,
// drag.tsx and edit.tsx.
import { fromBox, toBox } from '@orbit/contract';

// ---------- Paged lists ----------
// A page as a screen hands it over: its rows, and Galaxy's paging when the list has it. GET /galaxy/people (no q) answers
// { people, total, page, pageSize }, 50 a page from page 1 (api/src/http.ts pageOf); a search, Support and the rest
// answer one whole list, which is a single page with no next.
export type PageIn<T> = { items: readonly T[]; total?: number; page?: number; pageSize?: number };
// What the list shows: every row read so far for one `key` (the chip and query it was read for), the last page read,
// and whether there is a next one.
export type Paged<T> = { key: string; items: T[]; page: number; next: boolean; total?: number };

/** Whether the API has rows past this page: only a list that says its total, page and page size has. */
export const hasNext = (p: PageIn<unknown>) => p.total !== undefined && p.page !== undefined && p.pageSize !== undefined && p.page * p.pageSize < p.total;

/** The next page to read, or null when there is none (or nothing is read yet). */
export const nextPage = (p: Paged<unknown> | null) => (p?.next ? p.page + 1 : null);

/** A page laid onto what's shown. Page 1, or a page for another key, starts the list again (a pull, a new chip or query).
 * A later page is added only when it's the one after the last (an answer out of turn is dropped), less any row already
 * shown: offset paging repeats a row when a new one lands on top between reads. */
export function mergePage<T extends { id: string }>(prev: Paged<T> | null, key: string, a: PageIn<T>): Paged<T> {
  const page = a.page ?? 1;
  const fresh = !prev || prev.key !== key || page <= 1;
  if (!fresh && page !== prev.page + 1) return prev;
  const seen = new Set(fresh ? [] : prev.items.map((x) => x.id));
  const added = a.items.filter((x) => !seen.has(x.id) && !!seen.add(x.id));
  return { key, items: fresh ? added : [...prev.items, ...added], page, next: hasNext(a), total: a.total };
}

/** What the search box asks for: '' (the whole list) when empty, the trimmed words at `min` characters or more (3 by
 * default; host searches take 2), else null (nothing is read: the API refuses shorter). */
export function queryOf(text: string, min = 3): string | null {
  const q = text.trim();
  return q === '' ? '' : q.length >= min ? q : null;
}

/** One key per chip and query, so an answer for a filter the screen has left is told apart. */
export const listKey = (chip: string | undefined, q: string) => JSON.stringify([chip ?? '', q]);

/** Whether a key is the unsearched list (no query). */
export const unsearched = (key: string) => (JSON.parse(key) as [string, string])[1] === '';

/** The unsearched rows kept while a search showed, to show again for `key` without a read when the box is cleared (the
 * same chip): a read can write an audit row, and Galaxy reads nothing on clear. Only when the list being left (`from`)
 * was a search: a chip changed and back still reads. Null: read. */
export const restore = <T>(kept: Paged<T> | null, key: string, from: string | null): Paged<T> | null =>
  kept && from !== null && !unsearched(from) && kept.key === key && unsearched(key) ? kept : null;

// ---------- The reason sheet ----------
// As Galaxy's Act (galaxy/src/app/(console)/act.tsx) and the API's reasons (contract MoneyReason): 3 to 500 characters,
// trimmed. An optional note (Reports) may be empty, up to 1000.
export const REASON_MIN = 3;
export const REASON_MAX = 500;
export const NOTE_MAX = 1000;

/** Whether the confirm button is on for what's typed. */
export function reasonOk(text: string, optional = false): boolean {
  const n = text.trim().length;
  return optional ? n <= NOTE_MAX : n >= REASON_MIN && n <= REASON_MAX;
}

// ---------- Hold and drag ----------
/** The list with the row at `from` moved to `to`, both held inside the list; the same list when nothing moves. */
export function move<T>(xs: readonly T[], from: number, to: number): T[] {
  const last = xs.length - 1;
  const f = clamp(from, 0, last);
  const t = clamp(to, 0, last);
  const out = [...xs];
  if (f === t || last < 0) return out;
  out.splice(t, 0, ...out.splice(f, 1));
  return out;
}

/** Where a row held at `from` and dragged `dy` points lands, rows `step` apart (a row's height and the gap). */
export const slotOf = (from: number, dy: number, step: number, count: number) => clamp(from + Math.round(dy / (step || 1)), 0, count - 1);

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

// ---------- Date and time, India's ----------
// The date fields hold India's box text, "2026-12-09T18:30" or "2026-12-09" for a day, as contract's ist.ts writes it.
// The picker takes and gives a moment, shown in Asia/Kolkata; nothing here reads the phone's zone.

/** The box text as the moment the picker shows; now's when empty. */
export const boxMoment = (box: string, now = Date.now()) => new Date(box ? Date.parse(fromBox(box.length === 10 ? `${box}T00:00` : box)!) : now);

/** A moment the picker gave as India's box text: the day alone for a date field. */
export const momentBox = (at: Date, day: boolean) => toBox(at.toISOString()).slice(0, day ? 10 : 16);
