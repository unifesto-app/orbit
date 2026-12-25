import assert from 'node:assert/strict';
import { test } from 'node:test';

import { showsWelcome } from './welcome.ts';

const fresh = { url: 'heyorbit:///', pushed: false, keys: [], left: false };

test('the first-open screen shows on a plain open of a phone that has kept nothing', () => {
  for (const url of ['heyorbit:///', 'heyorbit://', '/', '', 'http://192.168.1.4:8081', 'http://localhost:8081/?x=1']) assert.equal(showsWelcome({ ...fresh, url }), true, url);
});

test('not over a link’s page or a tapped push’s', () => {
  for (const url of ['heyorbit://event/open-mic', 'heyorbit:///event/open-mic', 'heyorbit://google?grant=x', 'https://heyorbit.in/app', '/search'])
    assert.equal(showsWelcome({ ...fresh, url }), false, url);
  assert.equal(showsWelcome({ ...fresh, pushed: true }), false);
});

test('not once anything is kept, once left, or when the phone can’t be read', () => {
  for (const key of ['orbit.session', 'orbit.place', 'orbit.chatUsed', 'orbit.welcomed']) assert.equal(showsWelcome({ ...fresh, keys: [key] }), false, key);
  assert.equal(showsWelcome({ ...fresh, left: true }), false);
  assert.equal(showsWelcome({ ...fresh, keys: null }), false);
});
