import assert from 'node:assert/strict';
import { test } from 'node:test';

import { landing } from './landing.ts';
import type { Place } from './layout.ts';

const at = (area: string): Place => ({ area, city: '', nearAreas: [] });
function home(first: Place | null) {
  let chosen = first;
  const l = landing({ chosen: () => chosen, choose: (p) => void (chosen = p) });
  return { ...l, pick: (p: Place) => void (chosen = p), chosen: () => chosen?.area };
}

test('a place that doesn’t load goes back to the one before, and says so', () => {
  const h = home(at('Gachibowli'));
  h.landed(at('Gachibowli'));
  h.pick(at('Kochi'));
  h.notLanded(at('Kochi'));
  assert.deepEqual([h.chosen(), h.missed()], ['Gachibowli', { place: 'Kochi', now: 'Gachibowli' }]);
  h.landed(at('Gachibowli')); // read again, now it's back: the line stays
  assert.ok(h.missed());
  h.pick(at('Pune'));
  h.landed(at('Pune'));
  assert.equal(h.missed(), null);
});

test('a late answer never undoes a newer choice', () => {
  const h = home(at('Gachibowli'));
  h.landed(at('Gachibowli'));
  h.pick(at('Kochi'));
  h.pick(at('Pune'));
  h.notLanded(at('Kochi')); // after Pune was picked
  assert.deepEqual([h.chosen(), h.missed()], ['Pune', null]);
  h.landed(at('Kochi')); // nor is a place they've left somewhere to go back to
  h.notLanded(at('Pune'));
  assert.equal(h.chosen(), 'Gachibowli');
});

test('the first place ever has nothing to go back to', () => {
  const h = home(at('Kochi'));
  h.notLanded(at('Kochi'));
  assert.deepEqual([h.chosen(), h.missed()], ['Kochi', null]);
});
