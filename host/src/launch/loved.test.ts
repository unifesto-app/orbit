import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lovedView } from './loved.ts';

const none = { crowd: 0, run: 0, value: 0, place: 0, onTime: 0, again: 0 };

test('no section without loved, or with nobody checked in', () => {
  assert.equal(lovedView(null), null);
  assert.equal(lovedView(undefined), null);
  assert.equal(lovedView({ people: 0, of: 0, tags: none }), null);
});

test('the share and its words, grouped; no reasons picked is an empty list', () => {
  assert.deepEqual(lovedView({ people: 29, of: 40, tags: none }), {
    share: '73%',
    words: 'loved it · 29 of 40 ticket holders checked in',
    spoken: '73% loved it, 29 of 40 ticket holders checked in',
    reasons: [],
  });
  assert.equal(lovedView({ people: 1200, of: 2400, tags: none })!.words, 'loved it · 1,200 of 2,400 ticket holders checked in');
});

test('100% only when everyone loved it, never 0%, and halves round up', () => {
  assert.equal(lovedView({ people: 10, of: 10, tags: none })!.share, '100%');
  assert.equal(lovedView({ people: 199, of: 200, tags: none })!.share, '99%');
  assert.equal(lovedView({ people: 10, of: 2001, tags: none })!.share, '1%');
  assert.equal(lovedView({ people: 29, of: 200, tags: none })!.share, '15%');
});

test('reasons: most picked first, ties in LOVE_TAGS order, none at 0, shares from 0 to 1', () => {
  assert.deepEqual(lovedView({ people: 20, of: 40, tags: { ...none, crowd: 5, value: 10, place: 5, again: 25 } })!.reasons, [
    { label: 'I’d go again', count: 25, share: 1 },
    { label: 'Good value', count: 10, share: 0.5 },
    { label: 'Great crowd', count: 5, share: 0.25 },
    { label: 'Lovely place', count: 5, share: 0.25 },
  ]);
});
