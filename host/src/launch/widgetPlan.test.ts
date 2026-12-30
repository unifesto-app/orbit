import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { DoorGuests } from '@orbit/contract';

import { variants } from '../../variants.ts';
import { doorIs, doorNow, isAnswer } from './widgetPlan.ts';

const at = { hostId: 'h1', eventId: 'e1', title: 'The Late Show' };
const now = Date.parse('2027-01-09T18:48:00+05:30');

test('the counts, the title and the scanner’s link', () => {
  assert.deepEqual(doorNow(at, { in: 31, booked: 186 }, 'file:///w/door.jpg', now), {
    title: 'The Late Show',
    in: 31,
    of: 186,
    photo: 'file:///w/door.jpg',
    link: 'orbitlaunch://scan?hostId=h1&eventId=e1',
    asOf: '2027-01-09T13:18:00.000Z',
  });
  assert.ok(doorNow(at, { in: 0, booked: 1 }, null, now).link.startsWith(`${variants.launch.scheme}://`));
});

test('no photo leaves the key out: iOS can’t store a null', () => {
  assert.ok(!('photo' in doorNow(at, { in: 0, booked: 1 }, null, now)));
});

test('nothing about a guest gets out, whatever the door’s read carries', () => {
  const guest = { id: 'b1', name: 'Meera Pillai', quantity: 2, admitted: 1, checkedInAt: null, names: ['Arjun Rao'], code: 'K7MP2XQ9', qr: 'orbit:qr:secret', pricePaise: 49900 };
  const door = { guests: [guest], booked: 186, in: 31, title: 'The Late Show', minAge: 18 } as DoorGuests;
  const plan = doorNow({ ...at, ...guest } as typeof at, door, null, now);
  assert.deepEqual(Object.keys(plan).sort(), ['asOf', 'in', 'link', 'of', 'title']);
  const json = JSON.stringify(plan);
  for (const secret of ['Meera', 'Arjun', 'K7MP2XQ9', 'secret', '49900', 'b1']) assert.ok(!json.includes(secret), secret);
});

test('a door opens 24 hours before the start and closes 3 hours after the end', () => {
  const e = { startsAt: '2027-01-09T20:00:00+05:30', endsAt: '2027-01-09T22:00:00+05:30' };
  const on = (iso: string) => doorIs(e, Date.parse(`${iso}+05:30`));
  assert.equal(on('2027-01-08T19:59:00'), 'early');
  assert.equal(on('2027-01-08T20:00:00'), 'open');
  assert.equal(on('2027-01-10T01:00:00'), 'open');
  assert.equal(on('2027-01-10T01:00:01'), 'closed');
  assert.equal(doorIs(null, now), 'open');
  assert.equal(doorIs({ startsAt: null, endsAt: null }, now), 'open');
});

test('only a refusal is remembered: no signal, a server fault and a rate limit are asked again', () => {
  assert.deepEqual([403, 404].map(isAnswer), [true, true]);
  assert.deepEqual([0, 401, 429, 500, 503].map(isAnswer), [false, false, false, false, false]);
});
