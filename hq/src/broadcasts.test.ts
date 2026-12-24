import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Broadcast, Staff } from '@orbit/contract';

import { audienceLine, BLANK, broadcastActs, MAYBE_SAVED, saveFailed, broadcastLines, broadcastPath, broadcastRow, canSave, countBody, type Counted, countFor, type Draft, preview, saveBody, segmentKey } from './broadcasts.ts';
import { boxMoment, momentBox } from './lists.ts';
import { allowed, target } from './routes.ts';

const HOST = '6f1c2b1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const staff = (pages: string[]) => ({ owner: false, pages, features: [], confirmed: true }) as unknown as Staff;
const notif = staff(['notifications']);
const restore = (zone: string | undefined) => {
  if (zone === undefined) delete process.env.TZ;
  else process.env.TZ = zone;
};
const draft = (x: Partial<Draft> = {}): Draft => ({ ...BLANK, title: 'Pay by UPI is back', text: 'UPI works again.', ...x });
const counted = (d: Draft, n = 1880): Counted => ({ key: segmentKey(d), n });

test('Save stays off until the audience is counted, and goes off again when the audience changes', () => {
  const d = draft({ by: 'city', city: 'Hyderabad' });
  assert.equal(canSave(d, null), false);
  const c = counted(d);
  assert.equal(countFor(d, c), 1880);
  assert.equal(canSave(d, c), true);
  // Another city, another kind of audience, or a host id typed: counted no more.
  assert.equal(canSave({ ...d, city: 'Mumbai' }, c), false);
  assert.equal(canSave({ ...d, by: 'all' }, c), false);
  const h = draft({ by: 'host', hostId: HOST });
  const hc = counted(h, 12);
  assert.equal(canSave(h, hc), true);
  assert.equal(canSave({ ...h, hostId: `${HOST}0` }, hc), false);
  const e = draft({ by: 'event', eventId: HOST });
  const ec = counted(e, 40);
  assert.equal(canSave(e, ec), true);
  assert.equal(canSave({ ...e, eventId: HOST.replace('6f', '7f') }, ec), false);
  // A city kept from before doesn't count for another kind: Everyone counted stays counted when only the city box moves.
  const all = draft();
  assert.equal(canSave({ ...all, city: 'Pune' }, counted(all)), true);
  // Wording and channels don't change the audience.
  assert.equal(canSave({ ...d, push: false, title: 'Other' }, c), true);
  // A title, the text and, for later, a time are needed too.
  assert.equal(canSave({ ...d, title: '  ' }, c), false);
  assert.equal(canSave({ ...d, text: '' }, c), false);
  assert.equal(canSave({ ...d, later: true }, c), false);
  assert.equal(canSave({ ...d, later: true, at: '2026-12-25T18:30' }, c), true);
  assert.deepEqual(countBody(d), { segment: { city: 'Hyderabad' } });
  assert.deepEqual(countBody(h), { segment: { hostId: HOST } });
  assert.deepEqual(countBody(draft({ by: 'event', eventId: ` ${HOST} ` })), { segment: { eventId: HOST } });
  assert.deepEqual(countBody(draft()), { segment: { all: true } });
});

test('the save body is Galaxy’s; a later time carries +05:30 whatever the phone’s zone', () => {
  assert.deepEqual(saveBody(draft({ title: ' Hi ', text: ' There ' })), { type: 'news', segment: { all: true }, channels: ['push', 'email'], title: 'Hi', text: 'There' });
  assert.deepEqual(saveBody(draft({ push: false, email: false })).channels, []);
  // Once confirmed: no time, even one picked before.
  assert.equal('sendAt' in saveBody(draft({ at: '2026-12-25T18:30' })), false);
  const zone = process.env.TZ;
  try {
    for (const tz of ['America/Los_Angeles', 'Pacific/Kiritimati', 'Asia/Kolkata', 'UTC']) {
      process.env.TZ = tz;
      // The picker's moment: 6:30 PM on 25 Dec in India is 13:00 UTC.
      const box = momentBox(new Date('2026-12-25T13:00:00Z'), false);
      assert.equal(box, '2026-12-25T18:30', tz);
      assert.equal(boxMoment(box).toISOString(), '2026-12-25T13:00:00.000Z', tz);
      const body = saveBody(draft({ later: true, at: box, type: 'notice' }));
      assert.equal(body.sendAt, '2026-12-25T18:30:00+05:30', tz);
      assert.equal(Date.parse(body.sendAt!), Date.parse('2026-12-25T13:00:00Z'), tz);
      assert.equal(body.type, 'notice');
    }
  } finally {
    restore(zone);
  }
});

const b = (x: Partial<Broadcast> = {}): Broadcast => ({
  id: HOST,
  type: 'notice',
  segment: { city: 'Hyderabad' },
  channels: ['push'],
  title: 'Pay by UPI is back',
  text: 'UPI works again.',
  status: 'waiting',
  author: { id: 'a', name: 'Karthik M.' },
  confirmer: null,
  sendAt: null,
  audienceCount: 1880,
  sent: 0,
  failed: 0,
  reason: null,
  createdAt: '2026-12-24T04:35:00Z',
  autoAt: null,
  autoSent: false,
  canConfirm: true,
  ...x,
});

test('Confirm shows only when the API says canConfirm; Cancel while waiting, scheduled or part sent', () => {
  assert.deepEqual(broadcastActs(b()), { cancel: true, confirm: true, otherConfirms: false });
  assert.deepEqual(broadcastActs(b({ canConfirm: false })), { cancel: true, confirm: false, otherConfirms: true });
  assert.deepEqual(broadcastActs(b({ status: 'scheduled', canConfirm: false })), { cancel: true, confirm: false, otherConfirms: false });
  assert.deepEqual(broadcastActs(b({ status: 'sending', canConfirm: false })), { cancel: true, confirm: false, otherConfirms: false });
  for (const status of ['sent', 'cancelled'] as const) assert.deepEqual(broadcastActs(b({ status, canConfirm: false })), { cancel: false, confirm: false, otherConfirms: false });
  assert.equal(preview(b()), 'Goes to 1,880 people by push');
  assert.equal(preview(b({ channels: ['push', 'email'], audienceCount: 1 })), 'Goes to 1 person by push and email');
  assert.equal(preview(b({ channels: [] })), 'Goes to 1,880 people in their inbox only');
});

test('rows and lines as the boards draw them, in India time', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'America/Los_Angeles';
  try {
    assert.deepEqual(broadcastRow(b()), { title: 'Pay by UPI is back', sub: 'Service notice · Hyderabad · Karthik M.', tag: { text: 'To confirm', tone: 'act' } });
    assert.equal(broadcastRow(b({ status: 'scheduled', segment: { eventId: HOST }, sendAt: '2026-12-25T12:30:00Z' })).sub, 'Service notice · event guests · Fri 25 Dec · 6:00 PM');
    assert.deepEqual(broadcastRow(b({ type: 'news', status: 'sent', segment: { all: true }, sent: 4612, audienceCount: 4812 })), {
      title: 'Pay by UPI is back',
      sub: 'News · everyone · 4,612 of 4,812',
      tag: { text: 'Sent', tone: 'plain' },
    });
    assert.deepEqual(broadcastRow(b({ type: 'news', status: 'cancelled', segment: { hostId: HOST } })).sub, 'News · host followers');
    assert.deepEqual(broadcastRow(b({ status: 'cancelled' })).tag, { text: 'Cancelled', tone: 'bad' });
    assert.deepEqual(broadcastLines(b(), notif), [
      { label: 'Audience', value: 'Hyderabad' },
      { label: 'People', value: '1,880', figure: true },
      { label: 'Channels', value: 'Push' },
      { label: 'When', value: 'Once confirmed' },
      { label: 'Written by', value: 'Karthik M. · Thu 24 Dec · 10:05 AM' },
    ]);
    const done = broadcastLines(b({ status: 'cancelled', confirmer: { id: 'c', name: 'Asha' }, sent: 900, failed: 3, reason: 'Wrong city', channels: [] }), notif);
    assert.deepEqual(done.slice(2, 3), [{ label: 'Channels', value: 'Inbox only' }]);
    assert.deepEqual(done.slice(5), [
      { label: 'Confirmed by', value: 'Asha' },
      { label: 'Sent', value: '900', figure: true },
      { label: 'Failed', value: '3', figure: true },
      { label: 'Why cancelled', value: 'Wrong city' },
    ]);
    assert.deepEqual(broadcastLines(b({ status: 'sent', autoSent: true }), notif).at(-2), { label: 'Confirmed by', value: 'Sent after the 24 h wait' });
  } finally {
    restore(zone);
  }
});

test('the Audience line opens the host or event when this person may; else the id shows', () => {
  const both = staff(['notifications', 'hosts', 'events']);
  assert.deepEqual(audienceLine({ hostId: HOST }, both), { label: 'Audience', value: 'Host followers', open: `/hosts/${HOST}` });
  assert.deepEqual(audienceLine({ eventId: HOST }, both), { label: 'Audience', value: 'Event guests', open: `/events/${HOST}` });
  assert.deepEqual(audienceLine({ hostId: HOST }, notif), { label: 'Audience', value: `Followers of host ${HOST}` });
  assert.deepEqual(audienceLine({ eventId: HOST }, notif), { label: 'Audience', value: `Guests of event ${HOST}` });
  assert.deepEqual(audienceLine({ city: 'Pune' }, both), { label: 'Audience', value: 'Pune' });
  assert.deepEqual(audienceLine({ all: true }, null), { label: 'Audience', value: 'Everyone' });
});

test('a Save with no answer or a server error may have landed: say so before a second Save', () => {
  assert.equal(saveFailed(0), MAYBE_SAVED);
  assert.equal(saveFailed(500), MAYBE_SAVED);
  assert.equal(saveFailed(502), MAYBE_SAVED);
  assert.equal(saveFailed(201), MAYBE_SAVED); // a success whose body couldn't be read
  assert.equal(saveFailed(200), MAYBE_SAVED);
  assert.equal(saveFailed(400), null);
  assert.equal(saveFailed(403), null);
});

test('the three pages are Notifications’; a holder of Users alone opens none of them', () => {
  const users = staff(['users']);
  for (const path of ['/notifications/broadcasts', '/notifications/broadcasts/new', `/notifications/broadcasts/${HOST}`]) {
    assert.equal(allowed(notif, path), true, path);
    assert.equal(allowed(users, path), false, path);
  }
});

test('paths are encoded; the three pages open here', () => {
  assert.equal(broadcastPath('a/b', 'cancel'), '/galaxy/notifications/broadcasts/a%2Fb/cancel');
  assert.equal(broadcastPath(HOST), `/galaxy/notifications/broadcasts/${HOST}`);
  assert.deepEqual(target('/notifications/broadcasts'), { native: { pathname: '/notify/broadcasts', params: {} } });
  assert.deepEqual(target('/notifications/broadcasts/new'), { native: { pathname: '/notify/broadcasts/new', params: {} } });
  assert.deepEqual(target(`/notifications/broadcasts/${HOST}`), { native: { pathname: '/notify/broadcasts/[id]', params: { id: HOST } } });
});
