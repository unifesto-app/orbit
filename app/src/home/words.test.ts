import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clock, dayWord, inWords, kmWords, placeRoom, placeWords, startWords, whenWords } from './words.ts';

const at = (s: string) => Date.parse(`${s}+05:30`);
const NOW = at('2026-12-31T18:30'); // Thursday evening, as Home is drawn

test('a time has its minutes only when there are some', () => {
  assert.deepEqual([clock(at('2026-12-31T20:00')), clock(at('2026-12-31T20:30')), clock(at('2026-12-31T00:05')), clock(at('2026-12-31T12:00'))], ['8 PM', '8:30 PM', '12:05 AM', '12 PM']);
});

test('tonight runs on to 5 in the morning, and a day is called by its name after tomorrow', () => {
  assert.equal(startWords(at('2026-12-31T20:00'), NOW), 'Tonight 8 PM');
  assert.equal(startWords(at('2027-01-01T01:00'), NOW), 'Tonight 1 AM');
  assert.equal(startWords(at('2027-01-01T06:00'), NOW), 'Tomorrow 6 AM');
  assert.equal(startWords(at('2027-01-01T20:00'), NOW), 'Tomorrow 8 PM');
  assert.equal(startWords(at('2027-01-03T17:00'), NOW), 'Sun 3 Jan, 5 PM');
  assert.equal(startWords(at('2026-12-31T11:00'), at('2026-12-31T08:10')), 'Today 11 AM');
  // At 12:40 what began at 10 is still tonight's, and what starts at 6 is today's: it's the same date.
  const late = at('2027-01-01T00:40');
  assert.equal(startWords(at('2026-12-31T22:00'), late), 'Tonight 10 PM');
  assert.equal(startWords(at('2027-01-01T06:00'), late), 'Today 6 AM');
  assert.equal(dayWord(at('2027-01-02T08:00'), late), 'Tomorrow');
});

test('until: a time, or a day for what goes on for days', () => {
  assert.deepEqual(whenWords(at('2026-12-31T20:00'), at('2027-01-01T01:00'), NOW), { start: 'Tonight 8 PM', until: 'to 1 AM' });
  assert.deepEqual(whenWords(at('2027-01-23T10:00'), at('2027-01-25T22:00'), NOW), { start: 'Sat 23 Jan, 10 AM', until: 'to Mon 25 Jan' });
  assert.deepEqual(whenWords(at('2027-01-02T10:00'), at('2027-01-03T00:00'), NOW).until, 'to 12 AM');
  assert.deepEqual(whenWords(at('2027-01-02T10:00'), undefined, NOW), { start: 'Sat 2 Jan, 10 AM' });
});

test('where it is says each name once, and the city only to someone elsewhere', () => {
  const e = { venue: 'Lakeside Dome', area: 'Gachibowli', city: 'Hyderabad' };
  assert.equal(placeWords(e, false), 'Lakeside Dome, Gachibowli');
  assert.equal(placeWords(e, true), 'Lakeside Dome, Gachibowli, Hyderabad');
  assert.equal(placeWords({ venue: 'Necklace Road', area: 'Necklace Road' }, true), 'Necklace Road');
  assert.deepEqual([kmWords(1.9), kmWords(14), kmWords(0), kmWords(undefined)], ['1.9 km', '14 km', '0.1 km', undefined]);
});

test('how long till it starts', () => {
  assert.deepEqual([inWords(NOW + 150 * 60_000, NOW), inWords(NOW + 25 * 60_000, NOW), inWords(NOW + 120 * 60_000, NOW), inWords(NOW, NOW)], ['In 2 h 30 min', 'In 25 min', 'In 2 h', undefined]);
  assert.deepEqual([inWords(at('2027-01-01T18:30'), NOW), inWords(at('2027-01-02T20:00'), NOW), inWords(at('2027-01-01T17:00'), NOW)], ['In 1 day', 'In 2 days', 'In 22 h 30 min']);
});

test('beside Sign in and Account the place says less on a narrow phone, and less again with large text', () => {
  assert.deepEqual([320, 360, 375, 390, 402, 466, 800].map((w) => placeRoom(w, 0)), ['words', 'short', 'short', 'all', 'all', 'all', 'all']);
  assert.deepEqual([320, 360, 375, 390, 402, 466, 800].map((w) => placeRoom(w, 1)), ['words', 'words', 'words', 'words', 'short', 'all', 'all']);
});
