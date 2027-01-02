import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cityLabel, eventsIn, eventsWords, isPicked, opensWide, panelEdges, panelWidth, placeOf, sayPlace, whatsOnOf } from './cities.ts';

const hyderabad = { name: 'Hyderabad', state: 'Telangana' };
const delhi = { name: 'Delhi', state: 'Delhi' };
const found = { area: 'Gachibowli', city: 'Hyderabad', state: 'Telangana', source: 'gps', nearAreas: [] } as const;

test('a found place says its city and state, a picked one its state', () => {
  assert.deepEqual(sayPlace(found), { big: 'Gachibowli', small: 'Hyderabad, Telangana' });
  assert.deepEqual(sayPlace(placeOf(hyderabad)), { big: 'Hyderabad', small: 'Telangana' });
});

test('no name is said twice, nor an empty one', () => {
  assert.deepEqual(sayPlace(placeOf(delhi)), { big: 'Delhi', small: '' });
  assert.deepEqual(sayPlace({ area: 'Delhi', city: 'Delhi', state: 'Delhi', nearAreas: [] }), { big: 'Delhi', small: '' }); // picked before this
  assert.deepEqual(sayPlace({ area: 'Gachibowli', city: 'Hyderabad', nearAreas: [] }), { big: 'Gachibowli', small: 'Hyderabad' }); // saved before states
});

test('only a picked city is marked, and its own state is known to it', () => {
  assert.equal(isPicked(placeOf(hyderabad), hyderabad), true);
  assert.equal(isPicked({ area: 'Hyderabad', city: 'Telangana', source: 'pick', nearAreas: [] }, hyderabad), true); // saved before states
  assert.equal(isPicked(placeOf(delhi), delhi), true);
  assert.equal(isPicked(placeOf(delhi), hyderabad), false);
  assert.equal(isPicked({ ...placeOf(hyderabad), source: 'gps' }, hyderabad), false);
  assert.equal(isPicked(null, hyderabad), false);
});

test('a city with nothing on is known to have nothing; without an answer nobody knows', () => {
  const on = whatsOnOf({ cities: { Hyderabad: 15 }, areas: {} });
  assert.equal(eventsIn(on, 'Hyderabad'), 15);
  assert.equal(eventsIn(on, 'Mumbai'), 0);
  assert.equal(eventsIn(whatsOnOf({}), 'Mumbai'), undefined);
  assert.equal(eventsIn(whatsOnOf({ cities: { Hyderabad: 15 } }), 'Hyderabad'), undefined); // half an answer is none
  assert.equal(eventsIn(null, 'Hyderabad'), undefined);
});

test("a city's count is found however its host wrote it", () => {
  assert.equal(eventsIn({ cities: { hyderabad: 3 }, areas: {} }, 'Hyderabad'), 3);
});

test('how wide it is, as each board has it', () => {
  assert.deepEqual([360, 402, 466, 669, 800, 1280].map(panelWidth), [336, 378, 442, 440, 480, 624]);
});

test('it opens on every city on an open Duo and a wide tablet', () => {
  assert.deepEqual([360, 402, 466, 669, 800, 1280].map(opensWide), [false, false, false, true, false, true]);
});

test('its edges stand where each board has them, clear of the phone’s own', () => {
  assert.deepEqual(panelEdges(402, { top: 62, bottom: 34 }, true), { top: 58, bottom: 12, side: 12 });
  assert.equal(panelEdges(669, { top: 52, bottom: 34 }, true).top, 52);
  assert.deepEqual(panelEdges(360, { top: 24, bottom: 48 }, false), { top: 32, bottom: 48, side: 12 }); // over three buttons
  assert.equal(panelEdges(1280, { top: 24, bottom: 24 }, false).top, 24);
});

test('the words for how many', () => {
  assert.equal(eventsWords(15), '15 events');
  assert.equal(eventsWords(1), '1 event');
  assert.equal(eventsWords(0), undefined);
  assert.equal(eventsWords(undefined), undefined);
});

test('a screen reader hears the city, its state and how many are on', () => {
  assert.equal(cityLabel(hyderabad, 15), 'Hyderabad, Telangana, 15 events');
  assert.equal(cityLabel(hyderabad, 0), 'Hyderabad, Telangana');
  assert.equal(cityLabel(delhi), 'Delhi, Delhi');
  assert.equal(cityLabel(hyderabad, 15, 'Gachibowli'), 'Hyderabad, Gachibowli, Telangana, 15 events');
});
