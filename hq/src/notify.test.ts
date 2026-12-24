import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DeliveryRow, GalaxyKind, Staff, WordingChannel } from '@orbit/contract';

import { allowed, target } from './routes.ts';
import { keepsRecent } from './search.ts';
import {
  afterReset, afterSave, editorOf, emptyDraft, insertVar, kindCaption, kindOk, logPath, logRow, notifyAll, notifyTabs, offLine, preview, reloaded, saveBody, stale, switchBody, switchLine, switchOf, switchPath,
  templatePath, testNote, unknownLine, unknownOf,
} from './notify.ts';

const staff = (pages: string[], owner = false) => ({ owner, pages, features: [], confirmed: true }) as unknown as Staff;
const notif = staff(['notifications']);
const users = staff(['users']);
const staffOnly = staff(['staff']);
const owner = staff([], true);

const kind = (x: Partial<GalaxyKind> = {}): GalaxyKind =>
  ({ kind: 'bookingConfirmed', group: 'booking', level: 'normal', app: 'orbit', channels: ['email', 'push', 'inbox'], off: {}, ...x }) as GalaxyKind;
const sw = { by: 'Karthik M.', at: '2026-11-21T12:30:00Z', reason: 'SES down' };

test('switches and wording are for holders of Notifications; Users holders get the log alone; Staff alone gets nothing', () => {
  assert.equal(notifyAll(notif), true);
  assert.equal(notifyAll(owner), true);
  assert.equal(notifyAll(users), false);
  assert.equal(notifyAll(staffOnly), false);
  assert.deepEqual(notifyTabs(notif).map((t) => t.label), ['Kinds', 'Delivery log', 'Broadcasts']);
  assert.deepEqual(notifyTabs(users), []);
  // The pages' guard (routes.ts): wording is Notifications'; the log opens to Users too; Staff alone opens none.
  assert.equal(allowed(users, '/notifications/log'), true);
  assert.equal(allowed(users, '/notifications/wording/bookingConfirmed'), false);
  assert.equal(allowed(notif, '/notifications/wording/bookingConfirmed'), true);
  assert.equal(allowed(staffOnly, '/notifications/log'), false);
  assert.equal(allowed(staffOnly, '/notifications'), false);
  // Built here: Kinds, the log, a kind's wording and Broadcasts (HQ43d).
  assert.deepEqual(target('/notifications'), { native: { pathname: '/notify', params: {} } });
  assert.deepEqual(target('/notifications/log'), { native: { pathname: '/notify/log', params: {} } });
  assert.deepEqual(target('/notifications/wording/eventReminder'), { native: { pathname: '/notify/wording/[kind]', params: { kind: 'eventReminder' } } });
  assert.deepEqual(target('/notifications/broadcasts'), { native: { pathname: '/notify/broadcasts', params: {} } });
});

test('a channel is off for the whole channel, always on, or its own switch, as Galaxy shows it', () => {
  assert.deepEqual(switchOf(kind(), 'push', {}), { on: true, off: undefined });
  assert.deepEqual(switchOf(kind({ off: { push: sw } }), 'push', {}), { on: false, off: sw });
  assert.deepEqual(switchOf(kind({ level: 'must' }), 'push', {}), { fixed: 'Always on' });
  assert.deepEqual(switchOf(kind({ level: 'must' }), 'push', { push: sw }), { fixed: 'Off (whole channel)' });
  // Staff emails always try.
  assert.deepEqual(switchOf(kind({ group: 'staff' }), 'email', { email: sw }), { on: true, off: undefined });
  assert.equal(kindCaption(kind(), {}), 'Push · Email · Inbox');
  assert.equal(kindCaption(kind({ off: { email: sw } }), {}), 'Push · Email · Inbox · email off');
  assert.equal(kindCaption(kind({ channels: ['inbox', 'push'] }), { push: sw }), 'Push · Inbox · push off');
  assert.equal(offLine(sw), 'Karthik M. · Sat 21 Nov · 6:00 PM · SES down');
  assert.equal(offLine({ ...sw, by: null }), 'Staff · Sat 21 Nov · 6:00 PM · SES down');
  assert.equal(switchLine({ kind: '*', channel: 'push', off: true }), 'Push · whole channel. Stops every kind on it, Must kinds too, but never HQ staff emails.');
  assert.equal(switchLine({ kind: '*', channel: 'push', off: false }), 'Push · whole channel');
  assert.equal(switchLine({ kind: 'eventReminder', channel: 'email', off: true }), 'Event reminder · Email');
  assert.equal(switchPath('*', 'email'), '/galaxy/notifications/switches/*/email');
  assert.deepEqual(switchBody(true, 'SES down'), { off: true, reason: 'SES down' });
  assert.equal(kindOk('bookingConfirmed'), true);
  assert.equal(kindOk('../me'), false);
  assert.equal(kindOk(undefined), false);
});

test('a wording save sends the fields of its channel and readAt, the time the wording was read', () => {
  const saved: WordingChannel = { channel: 'push', editable: true, code: { title: 'x', body: 'y' }, saved: { subject: null, title: 'Hi {name}', body: 'B', updatedAt: '2026-12-01T10:00:00.000Z', by: 'K' } };
  const ed = editorOf(saved);
  assert.equal(ed.readAt, '2026-12-01T10:00:00.000Z');
  assert.deepEqual(saveBody('push', ed.draft, ed.readAt), { title: 'Hi {name}', body: 'B', readAt: '2026-12-01T10:00:00.000Z' });
  // Nothing saved: an empty editor, readAt null (the API inserts).
  const fresh = editorOf({ ...saved, saved: null });
  assert.deepEqual(fresh, { draft: { subject: '', title: '', body: '' }, readAt: null });
  assert.deepEqual(saveBody('email', { subject: 'S', title: 'ignored', body: 'L' }, null), { subject: 'S', body: 'L', readAt: null });
  assert.deepEqual(saveBody('inbox', { subject: 'a', title: 'b', body: 'T' }, null), { body: 'T', readAt: null });
  // readAt moves to the saved time after a save, and clears after Use default; Reload takes that channel as saved now.
  assert.deepEqual(afterSave(ed.draft, '2026-12-02T09:00:00.000Z'), { draft: ed.draft, readAt: '2026-12-02T09:00:00.000Z' });
  assert.deepEqual(afterReset(), { draft: { subject: '', title: '', body: '' }, readAt: null });
  assert.deepEqual(reloaded([saved], 'push'), ed);
  assert.equal(reloaded([saved], 'email'), null);
  assert.equal(emptyDraft('push', { subject: '', title: 'T', body: '  ' }), true);
  assert.equal(emptyDraft('inbox', { subject: '', title: '', body: 'x' }), false);
  assert.equal(stale({ error: 'changed', message: 'Someone saved this wording since you opened the page.' }), true);
  assert.equal(stale({ error: 'invalid', message: 'x' }), false);
  assert.equal(templatePath('bookingConfirmed', 'push'), '/galaxy/notifications/templates/bookingConfirmed/push');
  assert.equal(testNote(1), 'Sent to you.');
  assert.equal(testNote(2), 'Sent to you on 2 phones.');
});

test('variables: unknown ones warned, the subject’s off ones too; the preview fills samples; insert at the cursor', () => {
  const vars = { name: 'Riya', code: '1234' };
  assert.deepEqual(unknownOf('email', { subject: 'Hi {code}', title: '', body: '{name} {who} {who}' }, vars, ['code']), ['code', 'who']);
  assert.deepEqual(unknownOf('push', { subject: '', title: '{name}', body: '{code}' }, vars, ['code']), []);
  assert.equal(unknownLine(['who']), 'Not a variable for this message: {who}.');
  assert.equal(unknownLine([]), null);
  assert.deepEqual(preview('push', { subject: '', title: 'Hi {name}', body: '' }, vars), { title: 'Hi Riya', body: '–' });
  assert.deepEqual(insertVar('Hi !', { start: 3, end: 3 }, 'name'), { text: 'Hi {name}!', at: 9 });
  assert.deepEqual(insertVar('Hi X', { start: 3, end: 4 }, 'name'), { text: 'Hi {name}', at: 9 });
  assert.deepEqual(insertVar('Hi', null, 'name'), { text: 'Hi{name}', at: 8 });
});

test('the log: one path per search, never kept in Recent; rows as DeliveryLog3', () => {
  assert.equal(logPath(''), '/galaxy/notifications/deliveries');
  assert.equal(logPath('+91 98480 22338'), '/galaxy/notifications/deliveries?q=%2B91%2098480%2022338');
  assert.equal(logPath('riya@x.com'), '/galaxy/notifications/deliveries?q=riya%40x.com');
  // Search's Recent keeps no phone or email, so a log search typed there never lands in it either.
  assert.equal(keepsRecent('+91 98480 22338'), false);
  assert.equal(keepsRecent('riya@x.com'), false);
  const row: DeliveryRow = { id: '1', kind: 'eventReminder', channel: 'push', status: 'failed', reason: 'noDevice', to: null, tries: 1, createdAt: '2026-11-21T12:30:00Z', sentAt: null };
  assert.deepEqual(logRow(row), { title: 'Event reminder', sub: 'Push · No phone signed in · Sat 21 Nov · 6:00 PM', tag: { text: 'Failed', tone: 'bad' } });
  assert.deepEqual(logRow({ ...row, channel: 'email', status: 'held', reason: null, to: 'r***@x.com', tries: 2 }).sub, 'Email · r***@x.com · tried 2 times · Sat 21 Nov · 6:00 PM');
  assert.equal(logRow({ ...row, status: 'held' }).tag.text, 'Held for quiet hours');
  assert.deepEqual(logRow({ ...row, status: 'sent' }).tag, { text: 'Sent', tone: 'plain' });
});
