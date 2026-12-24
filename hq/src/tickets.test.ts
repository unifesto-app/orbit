import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PmTask, PmTaskRow } from '@orbit/contract';

import { target } from './routes.ts';
import { bothLine, CREATE_ONLY, moveBody, rowOf, takenOnCreate, trackButton } from './tickets.ts';
import { actorName, assigneeOptions, cantSave, draftOf, dueLabel, indiaToday, isOverdue, isStale, nextKey, noteRow, rebase, saveBody, threadOf, ticketChips, ticketRow, ticketsIn, trackOk, trackOptions, withTask } from './tickets.ts';

const ME = '0a1b2c3d-0000-4000-8000-000000000001';
const KM = '0a1b2c3d-0000-4000-8000-000000000002';
const row = (over: Partial<PmTaskRow> = {}): PmTaskRow => ({
  key: 'HQ11',
  track: 'HQ',
  title: 'Native Users page',
  status: 'IN_PROGRESS',
  owner: 'Abhinav',
  dueDate: null,
  labels: [],
  sortOrder: 0,
  updatedAt: '2026-12-23T10:00:00.000Z',
  assignee: null,
  team: null,
  priority: 'normal',
  ...over,
});
const task = (over: Partial<PmTask> = {}): PmTask => ({ ...row(), notes: 'List and search.', activity: [], ...over });

// Overdue by India's date, with the phone in a zone whose date differs from India's at that moment.
const withZone = (tz: string, run: () => void) => {
  const was = process.env.TZ;
  process.env.TZ = tz;
  try {
    run();
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
};
const localDay = (now: number) => {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('overdue goes by India’s date with the phone in Los Angeles', () => {
  withZone('America/Los_Angeles', () => {
    const now = Date.parse('2026-12-23T20:00:00Z'); // LA: 23 Dec, noon; India: 24 Dec, 1:30 AM
    assert.equal(localDay(now), '2026-12-23'); // the phone's own date really is a day behind
    const today = indiaToday(now);
    assert.equal(today, '2026-12-24');
    assert.ok(isOverdue(row({ dueDate: '2026-12-23' }), today)); // the phone would say not yet
    assert.equal(ticketRow(row({ dueDate: '2026-12-23' }), ME, today).tag.text, 'Overdue');
  });
});

test('overdue goes by India’s date with the phone in Kiritimati', () => {
  withZone('Pacific/Kiritimati', () => {
    const now = Date.parse('2026-12-23T12:00:00Z'); // Kiritimati: 24 Dec, 2 AM; India: 23 Dec, 5:30 PM
    assert.equal(localDay(now), '2026-12-24');
    const today = indiaToday(now);
    assert.equal(today, '2026-12-23');
    assert.ok(!isOverdue(row({ dueDate: '2026-12-23' }), today)); // due today in India: the phone would say overdue
    assert.equal(ticketRow(row({ dueDate: '2026-12-23' }), ME, today).tag.text, 'In progress');
  });
});

test('closed or undated tickets are never overdue', () => {
  for (const status of ['DONE', 'PARKED', 'DROPPED'] as const) assert.ok(!isOverdue(row({ status, dueDate: '2026-01-01' }), '2026-12-24'));
  assert.ok(!isOverdue(row(), '2026-12-24'));
});

test('a row: key and title, track, who and due; due shows its year only from another year', () => {
  const today = '2026-12-23';
  assert.deepEqual(ticketRow(row({ assignee: { id: KM, name: 'Karthik M.' }, dueDate: '2026-12-26' }), ME, today), {
    title: 'HQ11 · Native Users page',
    sub: 'HQ · Karthik M. · due Sat 26 Dec',
    tag: { text: 'In progress', tone: 'plain' },
  });
  assert.equal(ticketRow(row({ assignee: { id: ME, name: 'Abhinav' } }), ME, today).sub, 'HQ · you');
  assert.equal(dueLabel('2027-01-02', today), 'Sat 2 Jan 2027');
});

test('chips: Mine first, counts on open statuses; Mine is my open tickets; Done newest first, the rest by due', () => {
  const tasks = [
    row({ key: 'A1', status: 'PLANNED', dueDate: '2026-12-30', assignee: { id: ME, name: 'Me' } }),
    row({ key: 'A2', status: 'PLANNED', dueDate: '2026-12-20' }),
    row({ key: 'A3', status: 'PLANNED' }),
    row({ key: 'A4', status: 'DONE', assignee: { id: ME, name: 'Me' }, updatedAt: '2026-12-01T00:00:00Z' }),
    row({ key: 'A5', status: 'DONE', updatedAt: '2026-12-05T00:00:00Z' }),
  ];
  const chips = ticketChips(tasks);
  assert.deepEqual(chips[0], { key: 'mine', label: 'Mine' });
  assert.deepEqual(chips.find((c) => c.key === 'PLANNED'), { key: 'PLANNED', label: 'Planned', count: 3 });
  assert.deepEqual(chips.find((c) => c.key === 'DONE'), { key: 'DONE', label: 'Done' });
  const b = { tasks, tracks: [{ key: 'HQ', name: 'HQ app', sortOrder: 0 }] };
  assert.deepEqual(ticketsIn(b, 'mine', ME).map((t) => t.key), ['A1']);
  assert.deepEqual(ticketsIn(b, 'PLANNED', ME).map((t) => t.key), ['A2', 'A1', 'A3']);
  assert.deepEqual(ticketsIn(b, 'DONE', ME).map((t) => t.key), ['A5', 'A4']);
});

test('pickers: a retired track only for a task on it; an assignee off the staff stays', () => {
  const b = { tasks: [row({ track: 'OLD', status: 'DONE' }), row({ key: 'HQ1' })], tracks: [{ key: 'HQ', name: 'HQ app', sortOrder: 0 }, { key: 'OLD', name: 'Old', sortOrder: 1 }, { key: 'NEW', name: 'New', sortOrder: 2 }] };
  assert.deepEqual(trackOptions(b).map((o) => o.key), ['HQ', 'NEW']);
  assert.deepEqual(trackOptions(b, 'OLD').map((o) => o.key), ['HQ', 'OLD', 'NEW']);
  assert.deepEqual(assigneeOptions([{ id: ME, name: 'Me' }], { id: KM, name: null }), [
    { key: '', label: 'Nobody' },
    { key: ME, label: 'Me' },
    { key: KM, label: 'Unnamed' },
  ]);
});

test('a new ticket takes the next free key on its track; a taken key is refused in Galaxy’s words', () => {
  const tasks = [row({ key: 'P1', track: 'P' }), row({ key: 'P13', track: 'P' })];
  assert.equal(nextKey('P', tasks), 'P14');
  const d = { ...draftOf(null, 'P', tasks), title: 'New one' };
  assert.equal(d.key, 'P14');
  assert.equal(cantSave(null, d, tasks), null);
  assert.equal(cantSave(null, { ...d, key: 'p13' }, tasks), 'p13 already exists. Pick another key.');
  assert.equal(cantSave(null, { ...d, title: '  ' }, tasks), '');
  assert.equal(cantSave(null, { ...d, key: '-x' }, tasks), '');
});

test('Save sends Galaxy’s body: owner and team as read, labels split, ifUpdatedAt as read, or CREATE_ONLY on a create', () => {
  const t = task({ team: { id: KM, name: 'Ops' }, labels: ['build'] });
  const d = { ...draftOf(t), title: ' Native Users ', labels: 'build, hq-app,', dueDate: '2026-12-26' };
  assert.deepEqual(saveBody(t, d), {
    key: 'HQ11',
    track: 'HQ',
    title: 'Native Users',
    status: 'IN_PROGRESS',
    owner: 'Abhinav',
    priority: 'normal',
    assigneeId: '',
    roleId: KM,
    dueDate: '2026-12-26',
    labels: ['build', 'hq-app'],
    notes: 'List and search.',
    ifUpdatedAt: '2026-12-23T10:00:00.000Z',
  });
  // A create carries a time no task has, so a key taken since is refused (409), never overwritten.
  assert.equal(saveBody(null, { ...draftOf(null, 'HQ', []), title: 'x' }).ifUpdatedAt, CREATE_ONLY);
  assert.equal(CREATE_ONLY, '1970-01-01T00:00:00.000Z');
  const refused = { error: 'changed', message: 'HQ1 changed since you opened it. Open it again to see what changed.' };
  assert.equal(takenOnCreate(null, refused, ' HQ1 '), 'HQ1 already exists. Pick another key.');
  assert.equal(takenOnCreate(t, refused, 'HQ11'), null); // an edit's refusal is a stale save, not a taken key
});

test('a refused stale save keeps what was typed; Reload keeps it over the fresh task', () => {
  const base = task();
  const typed = { ...draftOf(base), title: 'Native Users and search', notes: 'Typed a long note.' };
  const refused = { error: 'changed', message: 'HQ11 changed since you opened it. Open it again to see what changed.' };
  assert.ok(isStale(base, refused));
  assert.ok(!isStale(null, refused)); // a create meeting a new key: no reload to offer
  assert.ok(!isStale(base, { error: 'invalid', message: 'x' }));
  const fresh = task({ status: 'IN_REVIEW', title: 'Renamed by Claude', updatedAt: '2026-12-23T11:00:00.000Z' });
  const { draft: after, both } = rebase(base, typed, fresh);
  assert.deepEqual(both, ['title']); // typed here and changed there: Save replaces it, and says so
  assert.equal(bothLine(both), 'Title changed too. Saving replaces it.');
  assert.equal(bothLine(['title', 'status', 'notes']), 'Title, status and notes changed too. Saving replaces them.');
  assert.equal(bothLine([]), null);
  assert.deepEqual(rebase(base, typed, task({ title: 'Native Users and search' })).both, []); // the same change: no clash
  assert.equal(after.title, 'Native Users and search'); // typed: kept
  assert.equal(after.notes, 'Typed a long note.');
  assert.equal(after.status, 'IN_REVIEW'); // untouched: the fresh value
  assert.equal(saveBody(fresh, after).ifUpdatedAt, '2026-12-23T11:00:00.000Z');
});

test('the thread: oldest first, its key gone, me as You, Claude as it is', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  const activity = [
    { id: '2', key: 'HQ11', actor: 'HQ: Abhinav Reddy', message: 'HQ11: Keep phone out.', at: '2026-12-23T11:00:00Z' },
    { id: '1', key: 'HQ11', actor: 'Galaxy: Karthik M.', message: 'HQ11: List and search are in.', at: '2026-12-23T10:00:00Z' },
  ];
  const rows = threadOf(activity).map((a) => noteRow(a, 'Abhinav Reddy', now, 'HQ11'));
  assert.deepEqual(rows, [
    { id: '1', face: 'KM', title: 'Karthik M.', sub: 'List and search are in. · 2 h ago' },
    { id: '2', face: 'AR', title: 'You', sub: 'Keep phone out. · 1 h ago' },
  ]);
  assert.equal(actorName('Claude (laptop)', 'Claude (laptop)'), 'Claude (laptop)');
});

test('a new track needs a key like P or WEB and a name; a saved task replaces its row or joins', () => {
  assert.ok(trackOk('WEB', 'Web'));
  assert.ok(!trackOk('-W', 'Web'));
  assert.ok(!trackOk('W'.repeat(17), 'Web'));
  assert.ok(!trackOk('W', ' '));
  const b = { tracks: [], tasks: [row()], staff: [], teams: [] };
  assert.equal(withTask(b, row({ title: 'x' })).tasks[0]!.title, 'x');
  assert.equal(withTask(b, row({ key: 'HQ12' })).tasks.length, 2);
});

test('Account’s My tickets (openPage(\'/tickets\')) and Activity open here, not on the web', () => {
  assert.deepEqual(target('/tickets'), { native: { pathname: '/tickets', params: {} } });
  assert.deepEqual(target('/tickets/activity'), { native: { pathname: '/tickets/activity', params: {} } });
  assert.deepEqual(target('/tickets/connect'), { web: 'https://hq.heyorbit.in/tickets/connect' }); // the owner's, on the web
});

test('a status move sends {key, status}; a read task becomes its board row; New track names a rename', () => {
  assert.deepEqual(moveBody('HQ11', 'DONE'), { key: 'HQ11', status: 'DONE' });
  assert.deepEqual(rowOf(task()), row());
  const tracks = [{ key: 'HQ', name: 'HQ app', sortOrder: 0 }];
  assert.equal(trackButton(tracks, ' HQ '), 'Rename HQ');
  assert.equal(trackButton(tracks, 'WEB'), 'Save track');
});
