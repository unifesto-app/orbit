import assert from 'node:assert/strict';
import { test } from 'node:test';

import { discStays } from './beside.ts';

const ROOM = 242; // on a 402 screen

test('the disc stays beside the short ones, as drawn', () => {
  assert.equal(discStays(ROOM, 126, 78), true); // Removed from saved, Undo
  assert.equal(discStays(ROOM, 110, 97), true); // A new Orbit is out, Update
  assert.equal(discStays(ROOM, 195, 0), true); // ₹1,240 is on its way back to you
});

test('it goes for a longer one, and for the Close a screen reader has', () => {
  assert.equal(discStays(ROOM, 168, 98), false); // Follow Punchline Collective?, Follow
  assert.equal(discStays(ROOM, 126, 78 + 8 + 44), false); // Removed from saved, Undo, Close
});
