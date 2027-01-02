import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PlaceCard } from '@orbit/contract';
import { whereOf } from '../events.ts';
import { dateOf, daysAfter, forYou, holdPlaces, hostsToMeet, isFresh, isQuiet, nextLine, nightsOf, partOfDay, placeSays, placesNear, priceAloud } from './sections.ts';

const at = (s: string) => Date.parse(`${s}+05:30`);
const NOW = at('2026-12-31T18:30');
const ev = (id: string, hostId: string, when: string, category = 'comedy') => ({ id, hostId, category, startsAt: new Date(at(when)).toISOString(), endsAt: new Date(at(when) + 7_200_000).toISOString() });
const lake = ev('lake', 'mc', '2026-12-31T20:00');
const run = ev('run', 'tb', '2027-01-01T06:00', 'runs');
const brunch = ev('brunch', 'cf', '2027-01-01T11:00', 'meetups');
const pottery = ev('pottery', 'cc', '2027-01-02T10:00', 'workshops');
const fri = ev('fri', 'pc', '2027-01-02T20:00');
const fives = ev('fives', 'gb', '2027-01-03T17:00', 'sports');
const five = ev('five', 'pc', '2027-01-05T18:00');
const build = ev('build', 'mi', '2027-01-16T09:00', 'hackathons');
const all = [build, five, fives, fri, pottery, brunch, run, lake];
const ids = (l: readonly { id: string }[]) => l.map((e) => e.id);

test('next from your hosts: one each, the soonest first, and none that’s in the stack', () => {
  assert.deepEqual(ids(nightsOf(all, ['pc', 'tb'], new Set(), NOW, 3)), ['run', 'fri']);
  assert.deepEqual(ids(nightsOf(all, ['pc', 'tb'], new Set(['fri']), NOW, 3)), ['run', 'five']); // its next one after that
  assert.deepEqual(nightsOf(all, [], new Set(), NOW, 3), []);
});

test('hosts to follow: the busiest first, never one they follow or a place to play', () => {
  const says = (...shown: string[]) => hostsToMeet(all, ['tb'], new Set(['gb']), new Set(shown), NOW).map((h) => `${h.id} ${h.next.id}`);
  assert.deepEqual(says(), ['pc fri', 'mc lake', 'cf brunch', 'cc pottery', 'mi build']);
  assert.deepEqual(says('lake', 'fri'), ['cf brunch', 'cc pottery', 'pc five', 'mi build']); // what's in the stack isn't news
});

test('one event a day after tonight, of a kind they like if there’s one that day', () => {
  assert.deepEqual(ids(daysAfter(all, new Set(['run']), [], NOW)), ['brunch', 'pottery', 'fives', 'five', 'build']);
  assert.deepEqual(ids(daysAfter(all, new Set(['run', 'brunch']), ['comedy'], NOW)), ['fri', 'fives', 'five', 'build']);
  assert.equal(daysAfter(all, new Set(), [], NOW, 2).length, 2);
  assert.deepEqual(daysAfter([lake], new Set(), [], NOW), []); // tonight isn't after tonight
});

test('for you: in the API’s own order, and only when there are enough of them', () => {
  const ranked = [fives, run, pottery, fri, five, build].map((event) => ({ event }));
  const says = (shown: string[], least = 4, most = 6) => forYou(ranked, new Set(shown), least, NOW, most).map((p) => p.event.id);
  assert.deepEqual(says(['run']), ['fives', 'pottery', 'fri', 'five', 'build']);
  assert.deepEqual(says(['run', 'fives', 'fri']), []); // three isn't a list
  assert.equal(says([], 4, 2).length, 2);
});

test('what was hidden just now keeps its place till its line goes', () => {
  const [a, b, c, d] = [fives, run, pottery, fri].map((event) => ({ event }));
  assert.deepEqual(holdPlaces([a!, c!], [{ pick: d!, at: 3 }, { pick: b!, at: 1 }]).map((p) => p.event.id), ['fives', 'run', 'pottery', 'fri']);
  assert.deepEqual(holdPlaces([a!, b!], [{ pick: b!, at: 1 }]).length, 2); // the API's answer isn't here yet
});

test('a day row’s date: the weekday within a week, then the month', () => {
  assert.deepEqual(dateOf(at('2027-01-02T10:00'), NOW), { big: '2', small: 'Sat', whole: 'Sat 2 Jan' });
  assert.deepEqual(dateOf(at('2027-01-16T09:00'), NOW), { big: '16', small: 'Jan', whole: 'Sat 16 Jan' });
});

test('tonight or today, by the first event, or by the clock with none', () => {
  const morning = at('2026-12-31T08:10');
  assert.equal(partOfDay(at('2026-12-31T20:00'), NOW), 'tonight');
  assert.equal(partOfDay(at('2026-12-31T11:00'), morning), 'today');
  assert.equal(partOfDay(at('2026-12-31T20:00'), morning), 'tonight');
  assert.deepEqual([partOfDay(undefined, morning), partOfDay(undefined, NOW), partOfDay(at('2027-01-03T17:00'), NOW)], ['today', 'tonight', 'tonight']);
});

test('fewer than four near them this week is a quiet one', () => {
  assert.equal(isQuiet([lake, pottery, build], NOW), true);
  assert.equal(isQuiet(all, NOW), false);
});

const place = (o: Partial<PlaceCard>) => ({ id: 'p', stations: 'Badminton', distanceKm: 3.6, city: 'Hyderabad', ...o }) as PlaceCard;
const km = (v: number | null) => v ?? undefined;

test('a place says only what’s known: no price, no free hour, no distance, no line', () => {
  const free = new Date(at('2026-12-31T20:00')).toISOString();
  assert.deepEqual(placeSays(place({ fromPaise: 50000, freeFrom: free }), 'tonight', NOW, true, km), { what: 'Badminton, 3.6 km', free: 'Free from 8 PM', bookable: true, price: { from: false, amount: '₹500', hour: true } });
  assert.deepEqual(placeSays(place({ fromPaise: 0, freeFrom: null, stations: 'PC, Lounge, Booth' }), 'tonight', NOW, true, km), { what: 'PC and 2 more, 3.6 km', free: 'Full tonight', bookable: false, price: { from: false, amount: 'Free', hour: false } });
  assert.deepEqual(placeSays(place({ distanceKm: null }), 'tonight', NOW, true, km), { what: 'Badminton', bookable: false });
  assert.equal(placeSays(place({ freeFrom: free }), 'tonight', NOW, false, km).free, undefined); // the phone's own copy
  assert.equal(placeSays(place({ freeFrom: free }), 'tonight', at('2026-12-31T20:10'), true, km).free, undefined); // read before that hour went by
});

test('a place’s price says “from” only when another hour or station there costs more', () => {
  const says = (o: Partial<PlaceCard>) => placeSays(place(o), 'tonight', NOW, true, km).price;
  const aloud = (o: Partial<PlaceCard>) => priceAloud(says(o)!);
  assert.deepEqual(says({ fromPaise: 50000, pricesVary: true }), { from: true, amount: '₹500', hour: true });
  assert.deepEqual(says({ fromPaise: 50000, pricesVary: false }), { from: false, amount: '₹500', hour: true });
  assert.deepEqual(says({ fromPaise: 0, pricesVary: true }), { from: false, amount: 'Free and paid', hour: false });
  assert.equal(says({ pricesVary: true }), undefined);
  assert.deepEqual([{ fromPaise: 50000, pricesVary: true }, { fromPaise: 50000 }, { fromPaise: 0, pricesVary: true }, { fromPaise: 0, pricesVary: false }].map(aloud), ['from ₹500 an hour', '₹500 an hour', 'free and paid', 'free']);
});

test('the places near: within 25 km, or in the city when there’s no distance, or all of them', () => {
  const list = [place({ id: 'a' }), place({ id: 'far', distanceKm: 40 }), place({ id: 'city', distanceKm: null }), place({ id: 'pune', distanceKm: null, city: 'Pune' })];
  assert.deepEqual(placesNear(list, false, 'hyderabad').map((p) => p.id), ['a', 'city']);
  assert.equal(placesNear(list, true).length, 4);
});

test('someone found with no neighbourhood has places too: their city is what the API is asked about', () => {
  const found = { area: 'Hyderabad', city: 'Telangana', state: 'Telangana', nearAreas: [], source: 'gps' as const };
  assert.equal(placesNear([place({ id: 'city', distanceKm: null })], false, whereOf(found).city).length, 1);
});

test('free hours are said for five minutes after they’re read, and never from the phone’s own copy', () => {
  assert.deepEqual([isFresh(new Date(NOW - 60_000), NOW), isFresh(new Date(NOW - 6 * 60_000), NOW), isFresh(null, NOW)], [true, false, false]);
});

test('what’s next from a host', () => {
  assert.equal(nextLine('Founders’ Brunch', at('2027-01-01T11:00'), NOW), 'Next: Founders’ Brunch, tomorrow\u00a011\u00a0AM');
});
