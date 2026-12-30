// Tickets (Tickets3, Ticket3; Galaxy's /tickets, its board and task dialog, and /tickets/activity), pure for Node's
// tests (tickets.test.ts). The staff's own work tickets on the PM board (API /galaxy/pm/*), never event tickets. Words,
// bodies and limits are Galaxy's (galaxy/src/app/(console)/tickets). Overdue goes by India's date, whatever the phone's
// zone. The board read once is held here, so a ticket opened from the list and the list itself share it.
import { type ApiError, PM_CLOSED, PM_PRIORITIES, PM_STATUSES, type PmActivity, type PmBoard, type PmPriority, type PmStatus, type PmTask, type PmTaskRow, type PmTrack, type SaveTask, toBox, indiaDay } from '@orbit/contract';

import { initials } from './account.ts';
import type { Tone } from './status.ts';

export const STATUS_NAMES: Record<PmStatus, string> = {
  PLANNED: 'Planned',
  NEXT: 'Next',
  IN_PROGRESS: 'In progress',
  BLOCKED: 'Blocked',
  IN_REVIEW: 'In review',
  DONE: 'Done',
  PARKED: 'Parked',
  DROPPED: 'Dropped',
};
export const PRIORITY_NAMES: Record<PmPriority, string> = { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' };
const FLOW: PmStatus[] = ['PLANNED', 'NEXT', 'IN_PROGRESS', 'BLOCKED', 'IN_REVIEW', 'DONE', 'PARKED', 'DROPPED'];
export const STATUS_OPTIONS = PM_STATUSES.map((s) => ({ key: s, label: STATUS_NAMES[s] }));
export const PRIORITY_OPTIONS = PM_PRIORITIES.map((p) => ({ key: p, label: PRIORITY_NAMES[p] }));

export const TITLE_MAX = 500;
export const NOTES_MAX = 20_000;
export const NOTE_MAX = 2000; // a note in the thread
export const KEY_MAX = 32;
export const TRACK_KEY_MAX = 16;
export const TRACK_NAME_MAX = 160;
const KEY = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** India's date now, "2026-12-24", whatever zone the phone is set to. */
export const indiaToday = (now: number) => toBox(new Date(now).toISOString()).slice(0, 10);

/** Past its due date by India's date, and still open. */
export const isOverdue = (t: Pick<PmTaskRow, 'dueDate' | 'status'>, today: string) => !!t.dueDate && t.dueDate < today && !PM_CLOSED.includes(t.status);

/** A due date as the boards write it: "Fri 26 Dec", with the year when it isn't India's this year. */
export const dueLabel = (due: string, today: string) => {
  const day = indiaDay(`${due}T00:00:00+05:30`);
  return due.slice(0, 4) === today.slice(0, 4) ? day : `${day} ${due.slice(0, 4)}`;
};

// ---------- The list ----------

/** Mine first, then a chip per status; open ones show their count, as Tickets3 draws them. */
export function ticketChips(tasks: readonly PmTaskRow[]) {
  return [
    { key: 'mine', label: 'Mine' },
    ...FLOW.map((s) => ({ key: s, label: STATUS_NAMES[s], ...(PM_CLOSED.includes(s) ? {} : { count: tasks.filter((t) => t.status === s).length }) })),
  ];
}

/** A chip's tickets: Mine is the open ones assigned to me. Done newest first; the rest by due date, then the tracks'
 * order, then their own (Galaxy's columns). */
export function ticketsIn(board: Pick<PmBoard, 'tasks' | 'tracks'>, chip: string, me: string): PmTaskRow[] {
  const rank = Object.fromEntries(board.tracks.map((t, i) => [t.key, i]));
  const byDue = (a: PmTaskRow, b: PmTaskRow) =>
    (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') || (rank[a.track] ?? 0) - (rank[b.track] ?? 0) || a.sortOrder - b.sortOrder || a.key.localeCompare(b.key);
  const list = board.tasks.filter((t) => (chip === 'mine' ? t.assignee?.id === me && !PM_CLOSED.includes(t.status) : t.status === chip));
  return list.sort(chip === 'DONE' ? (a, b) => b.updatedAt.localeCompare(a.updatedAt) : byDue);
}

/** A row: "HQ11 · Native Users page", "HQ · you · due Fri 26 Dec", its status, or Overdue in red. */
export function ticketRow(t: PmTaskRow, me: string, today: string): { title: string; sub: string; tag: { text: string; tone: Tone } } {
  const who = t.assignee ? (t.assignee.id === me ? 'you' : (t.assignee.name ?? 'Unnamed')) : '';
  return {
    title: `${t.key} · ${t.title}`,
    sub: [t.track, who, t.dueDate ? `due ${dueLabel(t.dueDate, today)}` : ''].filter(Boolean).join(' · '),
    tag: isOverdue(t, today) ? { text: 'Overdue', tone: 'bad' } : { text: STATUS_NAMES[t.status], tone: 'plain' },
  };
}

/** A track whose tasks are all closed is retired: the picker offers it only for a task already on it. */
export const retired = (tasks: readonly PmTaskRow[], key: string) => tasks.some((x) => x.track === key) && tasks.every((x) => x.track !== key || PM_CLOSED.includes(x.status));
export const trackOptions = (board: Pick<PmBoard, 'tasks' | 'tracks'>, current?: string) =>
  board.tracks.filter((t) => !retired(board.tasks, t.key) || t.key === current).map((t) => ({ key: t.key, label: `${t.key} · ${t.name}` }));

/** Nobody, the staff, and one no longer on the staff who is assigned now (so saving doesn't drop them). */
export const assigneeOptions = (staff: PmBoard['staff'], current: PmTaskRow['assignee']) => [
  { key: '', label: 'Nobody' },
  ...[...staff, ...(current && !staff.some((s) => s.id === current.id) ? [current] : [])].map((s) => ({ key: s.id, label: s.name ?? 'Unnamed' })),
];

/** The board with a saved or moved task in place (or added). */
export const withTask = (board: PmBoard, row: PmTaskRow): PmBoard => ({
  ...board,
  tasks: board.tasks.some((t) => t.key === row.key) ? board.tasks.map((t) => (t.key === row.key ? row : t)) : [...board.tasks, row],
});
export const withTrack = (board: PmBoard, track: PmTrack): PmBoard => ({
  ...board,
  tracks: board.tracks.some((t) => t.key === track.key) ? board.tracks.map((t) => (t.key === track.key ? track : t)) : [...board.tracks, track],
});

// ---------- New track ----------

/** Galaxy's form: a key (short, like P or WEB; an existing key renames it) and a name. */
export const trackOk = (key: string, name: string) => KEY.test(key.trim()) && key.trim().length <= TRACK_KEY_MAX && !!name.trim() && name.trim().length <= TRACK_NAME_MAX;

// ---------- A ticket ----------

/** What the ticket screen edits. Owner and team aren't on Ticket3; they go back as they were read. */
export type Draft = { key: string; track: string; title: string; status: PmStatus; priority: PmPriority; assigneeId: string; dueDate: string; labels: string; notes: string };

/** The next free key in a track: "P" with P1 to P13 taken gives "P14". */
export const nextKey = (track: string, tasks: readonly PmTaskRow[]) => {
  const n = tasks.filter((t) => t.track === track).map((t) => Number(/(\d+)$/.exec(t.key)?.[1] ?? 0));
  return `${track}${Math.max(0, ...n) + 1}`;
};

/** A task as the editor starts it; a new one on `track`, Planned and Normal, as Galaxy's dialog. */
export const draftOf = (task: PmTask | null, track = '', tasks: readonly PmTaskRow[] = []): Draft =>
  task
    ? {
        key: task.key,
        track: task.track,
        title: task.title,
        status: task.status,
        priority: task.priority,
        assigneeId: task.assignee?.id ?? '',
        dueDate: task.dueDate ?? '',
        labels: task.labels.join(', '),
        notes: task.notes ?? '',
      }
    : { key: track ? nextKey(track, tasks) : '', track, title: '', status: 'PLANNED', priority: 'normal', assigneeId: '', dueDate: '', labels: '', notes: '' };

/** After a reload: what was typed stays, every field left alone takes the fresh task's value. `both`: the fields typed
 * here that someone else changed too, which Save would replace. */
export function rebase(base: PmTask, draft: Draft, fresh: PmTask): { draft: Draft; both: (keyof Draft)[] } {
  const was = draftOf(base);
  const now = draftOf(fresh);
  const out = { ...now };
  const both: (keyof Draft)[] = [];
  for (const k of Object.keys(was) as (keyof Draft)[]) {
    if (draft[k] === was[k]) continue;
    (out as Record<keyof Draft, string>)[k] = draft[k];
    if (now[k] !== was[k] && now[k] !== draft[k]) both.push(k);
  }
  return { draft: out, both };
}

const FIELD_NAMES: Record<keyof Draft, string> = { key: 'Key', track: 'Track', title: 'Title', status: 'Status', priority: 'Priority', assigneeId: 'Assignee', dueDate: 'Due', labels: 'Labels', notes: 'Notes' };
/** The line above Save after a reload that met someone else's change: "Notes changed too. Saving replaces it." */
export function bothLine(both: readonly (keyof Draft)[]): string | null {
  if (!both.length) return null;
  const names = both.map((k, i) => (i ? FIELD_NAMES[k].toLowerCase() : FIELD_NAMES[k]));
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${list} changed too. Saving replaces ${both.length === 1 ? 'it' : 'them'}.`;
}

/** Whether Save has anything to send. */
export const edited = (task: PmTask | null, draft: Draft) => !task || JSON.stringify(draftOf(task)) !== JSON.stringify(draft);

/** Why it can't save yet: '' while a required field is empty or the key isn't one (Save stays off), Galaxy's words
 * for a key already taken, or null. */
export function cantSave(task: PmTask | null, draft: Draft, tasks: readonly PmTaskRow[]): string | null {
  if (!draft.title.trim()) return '';
  if (task) return null;
  const key = draft.key.trim();
  if (!KEY.test(key) || key.length > KEY_MAX || !draft.track) return '';
  if (tasks.some((t) => t.key.toLowerCase() === key.toLowerCase())) return `${key} already exists. Pick another key.`;
  return null;
}

/** A create's `ifUpdatedAt`: no task was ever updated then, so a key someone has taken since is refused (409) rather
 * than overwritten. The API checks it only when the key exists, so a free key still creates. */
export const CREATE_ONLY = '1970-01-01T00:00:00.000Z';

/** PUT /galaxy/pm/tasks, Galaxy's dialog's body: with `ifUpdatedAt` (when the task was read) on an edit, so a save
 * over a change made since is refused; CREATE_ONLY on a create. */
export const saveBody = (task: PmTask | null, d: Draft): SaveTask => ({
  key: task?.key ?? d.key.trim(),
  track: d.track,
  title: d.title.trim(),
  status: d.status,
  owner: (task?.owner ?? '').trim(),
  priority: d.priority,
  assigneeId: d.assigneeId,
  roleId: task?.team?.id ?? '',
  dueDate: d.dueDate,
  labels: d.labels.split(',').map((l) => l.trim()).filter(Boolean),
  notes: d.notes,
  ifUpdatedAt: task ? task.updatedAt : CREATE_ONLY,
});

/** A save refused because the task changed since it was read: keep what was typed, offer Reload. */
export const isStale = (task: PmTask | null, e: ApiError | null) => !!task && e?.error === 'changed';
/** A create refused because the key is taken: Galaxy's words for it, or null. */
export const takenOnCreate = (task: PmTask | null, e: ApiError | null, key: string) => (!task && e?.error === 'changed' ? `${key.trim()} already exists. Pick another key.` : null);

/** A row's status move, Galaxy's card picker: PUT /galaxy/pm/tasks. */
export const moveBody = (key: string, status: PmStatus) => ({ key, status });
/** The board's row for a task as read. */
export const rowOf = ({ notes: _n, activity: _a, ...row }: PmTask): PmTaskRow => row;

/** New track's button: renaming when the key is one already. */
export const trackButton = (tracks: readonly PmTrack[], key: string) => {
  const on = tracks.find((t) => t.key === key.trim());
  return on ? `Rename ${on.key}` : 'Save track';
};

// ---------- The thread and Activity ----------

/** Who did it: "HQ: Karthik M." (older "Galaxy: …") as "Karthik M.", "You" for me; Claude's as it is. */
export const actorName = (actor: string, myName: string | null) => {
  const name = actor.replace(/^(HQ|Galaxy): /, '');
  return name !== actor && myName && name === myName.trim() ? 'You' : name;
};

const MINUTE = 60_000;
/** "now", "5 min ago", "2 h ago", else India's day. */
export const agoLabel = (at: string, now: number) => {
  const m = Math.floor((now - Date.parse(at)) / MINUTE);
  if (m < 1) return 'now';
  if (m < 60) return `${m} min ago`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ago`;
  return indiaDay(at);
};

/** A thread or Activity row: a face, who, and the message with when. On a ticket, oldest first and its "HQ11: " gone. */
export const noteRow = (a: PmActivity, myName: string | null, now: number, key?: string) => {
  const who = actorName(a.actor, myName);
  const message = key && a.message.startsWith(`${key}: `) ? a.message.slice(key.length + 2) : a.message;
  return { id: a.id, face: initials(who === 'You' ? myName : who), title: who, sub: `${message} · ${agoLabel(a.at, now)}` };
};
export const threadOf = (activity: readonly PmActivity[]) => [...activity].reverse();

// ---------- The board, held ----------

let held: PmBoard | null = null;
let readAt = 0; // when the whole board was last read: a ticket changed in it since doesn't move this
const heard = new Set<() => void>();
export const board = {
  get: () => held,
  readAt: () => readAt,
  read(b: PmBoard) {
    readAt = Date.now();
    board.set(b);
  },
  set(b: PmBoard) {
    held = b;
    for (const f of heard) f();
  },
  listen(f: () => void) {
    heard.add(f);
    return () => void heard.delete(f);
  },
};
