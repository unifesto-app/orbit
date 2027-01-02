import assert from 'node:assert/strict';
import { test } from 'node:test';

import { allCities } from '@orbit/contract';

import { placeOf } from './cities.ts';
import { cityOf, findCities, lettered, letters, lookAlikes } from './find.ts';

const on = { cities: { Hyderabad: 15 }, areas: { Gachibowli: ['Hyderabad'], 'MG Road': ['Bengaluru', 'Pune'], Andheri: ['Mumbai'], Nowhere: ['Atlantis'] } };
const names = (q: string) => findCities(q, on).map((h) => h.city.name);

test('every city is under its letter, once', () => {
  assert.equal(letters.join(''), 'ABCDEFGHIJKLMNOPRSTUVW');
  assert.equal(lettered.flatMap((l) => l.cities).length, allCities.length);
  assert.deepEqual(lettered[7]!.cities.map((c) => c.name), ['Haridwar', 'Hisar', 'Howrah', 'Hubballi', 'Hyderabad']);
});

test('the names that look alike are the four drawn with their state', () => {
  assert.deepEqual([...lookAlikes], ['Amaravati', 'Amravati', 'Kannur', 'Kanpur']);
});

test('which city the place is in', () => {
  const gps = { nearAreas: [], source: 'gps' } as const;
  assert.equal(cityOf(placeOf({ name: 'Hyderabad', state: 'Telangana' }))?.name, 'Hyderabad');
  assert.equal(cityOf({ ...gps, area: 'Gachibowli', city: 'Hyderabad', state: 'Telangana' })?.name, 'Hyderabad');
  assert.equal(cityOf({ ...gps, area: 'Hyderabad', city: 'Telangana', state: 'Telangana' })?.name, 'Hyderabad'); // no neighbourhood
  assert.equal(cityOf({ ...gps, area: 'Karol Bagh', city: 'New Delhi', state: 'Delhi' })?.name, 'Delhi'); // the phone's own name for it
  assert.equal(cityOf({ ...gps, area: 'Soho', city: 'London', state: 'England' }), undefined);
  assert.equal(cityOf(null), undefined);
});

test('typing a name lights its letters', () => {
  assert.deepEqual(findCities('hyd', on), [{ city: { name: 'Hyderabad', state: 'Telangana' }, name: [0, 3] }]);
});

test('an old name finds the city and says itself', () => {
  assert.deepEqual(findCities('bangalore', on), [{ city: { name: 'Bengaluru', state: 'Karnataka' }, also: 'Bangalore' }]);
  assert.equal(findCities('bombay', null)[0]!.city.name, 'Mumbai');
});

test('an area finds its city only when Orbit has something there', () => {
  assert.deepEqual(findCities('gachi', on), [{ city: { name: 'Hyderabad', state: 'Telangana' }, also: 'Gachibowli' }]);
  assert.deepEqual(findCities('gachi', { cities: {}, areas: {} }), []);
  assert.deepEqual(findCities('gachi', null), []);
});

test('an area two cities have finds both, and one in no city of ours finds none', () => {
  assert.deepEqual(names('mg road'), ['Bengaluru', 'Pune']);
  assert.deepEqual(names('mg road pune'), ['Pune']);
  assert.deepEqual(names('nowhere'), []);
});

test('an area is found from the start of a word, so it never crowds out names', () => {
  assert.ok(!names('owli').includes('Hyderabad'));
  assert.equal(names('and')[0], 'Mumbai'); // Andheri, before the states with "and" in them
});

test('a state lists its cities, with its own letters lit', () => {
  const tel = findCities('tel', on);
  assert.deepEqual(tel.map((h) => h.city.name), ['Adilabad', 'Hyderabad', 'Karimnagar', 'Khammam', 'Mahabubnagar', 'Nalgonda', 'Nizamabad', 'Ramagundam', 'Siddipet', 'Suryapet', 'Warangal']);
  assert.ok(tel.every((h) => h.state?.[0] === 0 && h.state[1] === 3 && !h.name));
});

test('a city and its state together', () => {
  assert.deepEqual(findCities('hyderabad, telangana', on), [{ city: { name: 'Hyderabad', state: 'Telangana' }, name: [0, 9], state: [0, 9] }]);
});

test('nothing typed finds nothing, and neither does nonsense', () => {
  assert.deepEqual(findCities('  ', on), []);
  assert.deepEqual(findCities('atlantis', on), []);
});

test('the best comes first, as Return picks it', () => {
  assert.equal(names('pun')[0], 'Pune'); // not a city of Punjab
});
