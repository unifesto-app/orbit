import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Claim, HOUR, MIN, admit, admitTo, byCode, dayLabel, door, due, freeOne, heldLine, hourWord, hours, nextUp, noShow, nothingBooked, numbers, openingDay, outside, scan, seenRecently, steps, stranded, taken, timeLabel, walkIn, walkInStart } from './day.ts';
import { mockDay, venues } from './fixtures.ts';

const [cafe, turf] = venues;
const pc = cafe.types[0];
const pitch = turf.types[0];
const day = Date.UTC(2026, 10, 22) - 330 * MIN; // Sun 22 Nov 2026, midnight in India
const at = (h: number, m = 0) => day + h * HOUR + m * MIN;

test('walk-ins start at the current step, floored in India time', () => {
  assert.equal(timeLabel(walkInStart(pc, at(18, 20))), '6:00 PM');
  assert.equal(timeLabel(walkInStart(pc, at(18, 40))), '6:30 PM');
  assert.equal(timeLabel(walkInStart(pitch, at(18, 40))), '6:00 PM');
});

test('days and hours read as the head says them', () => {
  assert.equal(dayLabel(at(18)), 'Sun 22 Nov');
  assert.deepEqual([26, 24, 12, 11, 23].map(hourWord), ['2 AM', 'midnight', 'noon', '11 AM', '11 PM']);
});

test('a café open till 2 AM is still on yesterday at 1 AM', () => {
  assert.equal(openingDay(cafe, at(25)), day);
  assert.equal(openingDay(cafe, at(11)), day);
  assert.equal(steps(cafe, pc, day).length, 30); // 11 AM to 2 AM in half hours
});

test('check-in opens 15 minutes early; a booking can be released 15 minutes in', () => {
  const c: Claim = { id: 'b', type: 'pc', kind: 'booking', count: 2, start: at(18, 30), end: at(20, 30) };
  assert.equal(door(c, at(18, 14)), 'soon');
  assert.equal(door(c, at(18, 15)), 'open');
  assert.equal(door(c, at(18, 40)), 'late');
  assert.equal(door(c, at(18, 45)), 'noShow');
  assert.equal(door({ ...c, checkedIn: at(18, 50) }, at(19)), 'here');
  assert.equal(door({ ...c, released: at(18, 30) }, at(19)), 'released');
  assert.equal(door(c, at(20, 30)), 'missed');
});

test('blocks and walk-ins take stations; released bookings give them back', () => {
  const claims: Claim[] = [
    { id: 'a', type: 'pc', kind: 'booking', count: 10, start: at(19), end: at(21) },
    { id: 'b', type: 'pc', kind: 'block', count: 1, start: at(18), end: at(22), why: 'Repair' },
    { id: 'c', type: 'pc', kind: 'booking', count: 3, start: at(18), end: at(19), released: at(18, 30) },
  ];
  assert.deepEqual(taken(claims, pc, at(19, 30)), { booking: 10, walkin: 0, block: 1, free: 1 });
  assert.equal(taken(claims, pc, at(18)).free, 11);
});

test('a booking beats a walk-in, and the counter says what is free', () => {
  const claims: Claim[] = [{ id: 'a', type: 'pc', kind: 'booking', count: 10, start: at(19), end: at(21) }];
  const fits = walkIn(claims, cafe, pc, at(18, 20), 1, 2);
  assert.ok(fits.ok && timeLabel(fits.claim.start) === '6:00 PM' && timeLabel(fits.claim.end) === '7:00 PM');
  assert.deepEqual(walkIn(claims, cafe, pc, at(18, 20), 2, 3), { ok: false, line: '3 free only until 7:00 PM' });
  assert.deepEqual(walkIn(claims, cafe, pc, at(19, 10), 1, 3), { ok: false, line: 'Only 2 free until 9:00 PM' });
  assert.deepEqual(walkIn(claims, cafe, pc, at(25, 40), 1, 13), { ok: false, line: 'Only 12 free till closing' });
  const full: Claim[] = [{ id: 'a', type: 'football', kind: 'booking', count: 2, start: at(18), end: at(20) }];
  assert.deepEqual(walkIn(full, turf, pitch, at(18, 20), 1, 1), { ok: false, line: 'None free until 8:00 PM' });
});

test("the mock day never oversells, and has someone late and someone due", () => {
  for (const v of venues) {
    const now = at(18, 20);
    const claims = mockDay(v, now);
    for (const t of v.types) for (const s of steps(v, t, openingDay(v, now))) assert.ok(taken(claims, t, s).free >= 0 && taken(claims, t, s).booking + taken(claims, t, s).walkin + taken(claims, t, s).block <= t.count, `${v.id} ${t.id} ${timeLabel(s)}`);
    const doors = claims.filter((c) => c.kind === 'booking').map((c) => door(c, now));
    assert.ok(doors.includes('noShow'), v.id);
    assert.ok(doors.includes('soon') || doors.includes('open'), v.id);
    assert.deepEqual(mockDay(v, now), claims); // the same day every time
  }
});

test('a walk-in freed early this step leaves its station free for the next one', () => {
  const claims: Claim[] = [{ id: 'w', type: 'football', kind: 'walkin', count: 2, start: at(18), end: at(18, 20) }];
  assert.equal(taken(claims, pitch, at(18, 20)).free, 2);
  assert.ok(walkIn(claims, turf, pitch, at(18, 20), 1, 2).ok);
});

test('a shut venue takes no walk-ins, and its mock day stays inside its hours', () => {
  const [, , courts] = venues;
  assert.deepEqual(walkIn([], cafe, pc, at(8), 1, 1), { ok: false, line: 'Opens at 11:00 AM' }); // morning, before opening
  assert.deepEqual(walkIn([], cafe, pc, at(27), 1, 1), { ok: false, line: 'Opens at 11:00 AM' }); // 3 AM, after the night
  assert.deepEqual(walkIn([], courts, courts.types[0], at(23, 30), 1, 1), { ok: false, line: 'Closed for the day' });
  const late = walkIn([], cafe, pc, at(25), 3, 1); // 1 AM: the night's opening, cut at 2 AM
  assert.ok(late.ok && timeLabel(late.claim.end) === '2:00 AM');
  assert.equal(hours(cafe, at(25)).state, 'open');
  for (const now of [at(8), at(25), at(27), at(23, 30)]) {
    for (const v of venues) {
      const { opens, closes } = hours(v, now);
      for (const c of mockDay(v, now)) assert.ok(c.start >= opens && c.end <= closes, `${v.id} at ${timeLabel(now)}`);
    }
  }
});

test('the opening flips at closing: a café at 2 AM, a turf at midnight, courts after 11 PM', () => {
  const [, , courts] = venues;
  assert.deepEqual([hours(cafe, at(25, 59)).state, openingDay(cafe, at(25, 59)) === day], ['open', true]);
  assert.deepEqual([hours(cafe, at(26)).state, openingDay(cafe, at(26)) === day + 24 * HOUR], ['before', true]);
  assert.equal(hours(turf, at(23, 59)).state, 'open');
  assert.deepEqual([hours(turf, at(24)).state, openingDay(turf, at(24)) === day + 24 * HOUR], ['before', true]);
  assert.equal(hours(courts, at(23)).state, 'after');
  assert.equal(hours(courts, at(28, 59)).state, 'before');
});

test('free one early, then a new walk-in in the same step: never more than there are', () => {
  let claims: Claim[] = [{ id: 'w', type: 'football', kind: 'walkin', count: 2, start: at(18), end: at(19) }];
  claims = freeOne(claims, 'football', at(18, 20)); // − frees one pitch at a time
  assert.equal(taken(claims, pitch, at(18, 20)).walkin, 1);
  claims = freeOne(claims, 'football', at(18, 20));
  assert.equal(taken(claims, pitch, at(18, 20)).walkin, 0);
  const again = walkIn(claims, turf, pitch, at(18, 20), 1, 2);
  assert.ok(again.ok && timeLabel(again.claim.start) === '6:20 PM' && timeLabel(again.claim.end) === '7:00 PM');
  claims = [...claims, again.claim];
  for (const s of [at(18), at(18, 20), at(18, 40)]) assert.ok(taken(claims, pitch, s).walkin <= pitch.count, timeLabel(s));
  // Of several, one splits off and the rest play on; with none on now, nothing changes.
  const three: Claim[] = [{ id: 'w', type: 'pc', kind: 'walkin', count: 3, start: at(18), end: at(19) }];
  assert.equal(taken(freeOne(three, 'pc', at(18, 20)), pc, at(18, 20)).walkin, 2);
  assert.deepEqual(freeOne(three, 'pc', at(19, 30)), three);
});

test('a block goes through the same check as a walk-in', () => {
  const claims: Claim[] = [{ id: 'a', type: 'pc', kind: 'booking', count: 12, start: at(19), end: at(20) }];
  assert.deepEqual(walkIn(claims, cafe, pc, at(18, 20), 2, 1), { ok: false, line: '1 free only until 7:00 PM' });
  assert.deepEqual(walkIn([], cafe, pc, at(25, 40), 1, 1).ok, true); // 1:40 AM: the night's last step
});

test('the scanner: one is in on the scan, several are asked how many, then Already in', () => {
  const [, , courts] = venues;
  const three: Claim = { id: 'b', type: 'pc', kind: 'booking', count: 3, start: at(18, 30), end: at(20, 30), who: 'Meera P.', code: 'RZ7Q2M9X' };
  const ours = (claim: Claim) => ({ claim, ours: true });
  assert.deepEqual(scan(ours(three), cafe, at(18, 14)), { kind: 'early', starts: at(18, 30) }); // Too early · starts 6:30 PM
  assert.deepEqual(scan(ours(three), cafe, at(18, 15)), { kind: 'ask', left: 3 });
  const two = admit(three, 2, at(18, 20), 'Ravi');
  assert.deepEqual(scan(ours(two), cafe, at(18, 40)), { kind: 'ask', left: 1 });
  const all = admit(two, 1, at(18, 50), 'Sana');
  assert.deepEqual([all.in, all.checkedIn, all.by], [3, at(18, 20), 'Ravi']); // the first time and who stay
  assert.deepEqual(scan(ours(all), cafe, at(19)), { kind: 'already', first: at(18, 20), by: 'Ravi' });
  assert.deepEqual(scan(ours(all), cafe, at(20, 30)), { kind: 'ended' }); // a late arrival still ends at the booked end
  assert.deepEqual(scan(ours({ ...three, released: at(18, 45) }), cafe, at(18, 50)), { kind: 'released', at: at(18, 45) });
  assert.deepEqual(scan(ours({ ...three, refunded: true }), cafe, at(18, 50)), { kind: 'refunded' });
  assert.deepEqual(scan({ claim: three, ours: false }, cafe, at(18, 50)), { kind: 'elsewhere' });
  assert.deepEqual(scan(undefined, cafe, at(18, 50)), { kind: 'unknown' });
  // One PS5, or a pitch or court booked whole: in on the scan, nobody counted.
  assert.deepEqual(scan(ours({ ...three, type: 'ps5', count: 1 }), cafe, at(18, 30)), { kind: 'in', n: 1 });
  assert.deepEqual(scan(ours({ ...three, type: 'football', count: 1 }), turf, at(18, 30)), { kind: 'in', n: 1 });
  assert.deepEqual(scan(ours({ ...three, type: 'badminton', count: 2 }), courts, at(18, 30)), { kind: 'in', n: 2 });
});

test('a scanned QR or a typed code finds its booking, however it is spaced', () => {
  const claims: Claim[] = [
    { id: 'a', type: 'pc', kind: 'booking', count: 1, start: at(18), end: at(19), code: 'RZ7Q2M9X' },
    { id: 'w', type: 'pc', kind: 'walkin', count: 1, start: at(18), end: at(19) },
  ];
  assert.equal(byCode(claims, 'rz7q 2m9x')?.id, 'a');
  assert.equal(byCode(claims, 'orbit:RZ7Q-2M9X')?.id, 'a'); // a QR holding more than the code
  assert.equal(byCode(claims, 'RZ7Q'), undefined); // too short to be a code
  assert.equal(byCode(claims, 'KA000000'), undefined);
});

test('letting in never goes past the booking, and a double tap counts once', () => {
  const three: Claim = { id: 'b', type: 'pc', kind: 'booking', count: 3, start: at(18, 30), end: at(20, 30) };
  assert.equal(admit(three, 5, at(18, 20), 'Ravi').in, 3);
  assert.equal(admit(three, 0, at(18, 20), 'Ravi').in, 0);
  const one = admitTo(three, 1, at(18, 20), 'Ravi');
  assert.equal(admitTo(admitTo(three, 1, at(18, 20), 'you'), 1, at(18, 20), 'you').in, 1); // "Let 1 in" tapped twice
  assert.equal(admitTo(admitTo(one, 0, at(18, 21), 'you'), 1, at(18, 21), 'you').in, 1); // never fewer than are in
});

test('the scanner checks in order: refunded, released, ended, early, already', () => {
  const c: Claim = { id: 'b', type: 'pc', kind: 'booking', count: 2, start: at(18, 30), end: at(19, 30) };
  const ours = (claim: Claim) => ({ claim, ours: true });
  assert.equal(scan(ours({ ...c, refunded: true }), cafe, at(20)).kind, 'refunded'); // refunded and ended
  assert.equal(scan(ours({ ...c, released: at(18, 45) }), cafe, at(20)).kind, 'released'); // released and ended
  assert.equal(scan(ours(admit(c, 2, at(18, 35), 'Ravi')), cafe, at(18, 14)).kind, 'early'); // early wins over in
  const pitches: Claim = { ...c, type: 'football', count: 2, in: 1 }; // a whole booking partly in: the rest, on the scan
  assert.deepEqual(scan(ours(pitches), turf, at(18, 40)), { kind: 'in', n: 1 });
});

test('a code needs a booking: walk-ins and blocks never match', () => {
  const claims: Claim[] = [{ id: 'w', type: 'pc', kind: 'walkin', count: 1, start: at(18), end: at(19), code: 'RZ7Q2M9X' }];
  assert.equal(byCode(claims, 'RZ7Q2M9X'), undefined);
});

test('the same ticket is ignored for 2.5 seconds, each code on its own clock', () => {
  const seen = new Map<string, number>();
  const t = at(18, 20);
  assert.equal(seenRecently(seen, 'A', t), false);
  assert.equal(seenRecently(seen, 'B', t + 100), false);
  assert.equal(seenRecently(seen, 'A', t + 200), true); // two held up together don't take turns
  assert.equal(seenRecently(seen, 'B', t + 300), true);
  assert.equal(seenRecently(seen, 'A', t + 2000), true); // still in view: it stays ignored
  assert.equal(seenRecently(seen, 'A', t + 4600), false); // away 2.6 seconds: seen afresh
});

test('fewer stations or shorter hours are refused while bookings stand in the way, and name them', () => {
  const claims: Claim[] = [
    { id: 'a', type: 'pc', kind: 'booking', count: 8, start: at(19), end: at(21), who: 'Meera P.' },
    { id: 'b', type: 'pc', kind: 'booking', count: 3, start: at(20), end: at(22), who: 'Rohit G.' },
    { id: 'c', type: 'pc', kind: 'booking', count: 4, start: at(23), end: at(24), who: 'Sneha J.' },
    { id: 'w', type: 'pc', kind: 'walkin', count: 4, start: at(20), end: at(21) }, // the desk can free a walk-in
    { id: 'r', type: 'pc', kind: 'booking', count: 9, start: at(20), end: at(21), released: at(19) }, // gone
  ];
  const now = at(18, 20);
  assert.deepEqual(stranded(claims, pc, 12, now).map((c) => c.id), []);
  assert.deepEqual(stranded(claims, pc, 10, now).map((c) => c.id), ['a', 'b']); // 8 + 3 at 8 PM
  assert.deepEqual(stranded(claims, pc, 3, now).map((c) => c.id), ['a', 'b', 'c']);
  assert.deepEqual(stranded(claims, pc, 12, at(22, 30)).map((c) => c.id), []); // played already: nothing in the way
  // Hours: closing at 11 PM strands the late booking; closed strands all three; the night past midnight counts too.
  assert.deepEqual(outside(claims, day, [11, 23], now).map((c) => c.id), ['c']);
  assert.deepEqual(outside(claims, day, null, now).map((c) => c.id), ['a', 'b', 'c']);
  const late: Claim[] = [{ id: 'n', type: 'pc', kind: 'booking', count: 1, start: at(25), end: at(26) }];
  assert.deepEqual(outside(late, day, [11, 25], now).map((c) => c.id), ['n']);
});

test('a hold that ended at 5 PM doesn’t stop closing at 6 PM', () => {
  const held: Claim[] = [{ id: 'h', type: 'pc', kind: 'booking', count: 12, start: at(19), end: at(20), held: true, holdEnds: at(17) }];
  assert.deepEqual(outside(held, day, [11, 18], at(16, 59)).map((c) => c.id), ['h']); // still held: in the way
  assert.deepEqual(outside(held, day, [11, 18], at(17)), []); // the API ignores a lapsed hold
  assert.deepEqual(stranded(held, pc, 1, at(17)), []);
});

test('Today’s numbers: free now per kind, then open till', () => {
  const now = at(18, 40);
  const claims: Claim[] = [
    { id: 'b', type: 'pc', kind: 'booking', count: 3, start: at(18), end: at(20) },
    { id: 'w', type: 'pc', kind: 'walkin', count: 2, start: at(18, 30), end: at(19, 30) },
    { id: 'x', type: 'vr', kind: 'block', count: 1, start: at(18), end: at(21) },
    { id: 'r', type: 'ps5', kind: 'booking', count: 1, start: at(18), end: at(20), released: at(18, 20) }, // frees its PS5
  ];
  assert.deepEqual(numbers(cafe, claims, hours(cafe, now), now), [
    { value: '7', label: 'PCs free now · of 12' },
    { value: '4', label: 'PS5s free now · of 4' },
    { value: '1', label: 'Bays free now · of 2' },
    { value: '2 AM', label: 'Open till · Mon 23 Nov' }, // past midnight: tomorrow's date
  ]);
  // Shut: each kind's count; a midnight close is today's; a single one is said once.
  assert.deepEqual(numbers(turf, [], hours(turf, at(5)), at(5)), [
    { value: '2', label: 'Pitches' },
    { value: '1', label: 'Box' },
    { value: '6 AM', label: 'Opens · Today' },
  ]);
  assert.deepEqual(numbers(turf, [], hours(turf, at(12)), at(12)).at(-1), { value: '12 AM', label: 'Open till · Today' });
  // Two kinds on one unit go by their names.
  const two = { ...turf, types: [pitch, { ...pitch, id: 'seven', name: '7-a-side football' }] };
  assert.deepEqual(numbers(two, [], hours(two, at(12)), at(12)).slice(0, 2).map((n) => n.label), ['5-a-side football free now · of 2', '7-a-side football free now · of 2']);
});

test('who is late: amber from the start, the nudge from 15 minutes in, Check in until the whole group is in', () => {
  const c: Claim = { id: 'k', type: 'pc', kind: 'booking', count: 2, start: at(18, 15), end: at(20, 15), who: 'Kabir Shah' };
  assert.deepEqual(due(c, at(17, 50)), { line: 'Check-in from 6:00', dot: 'soon', check: false });
  assert.deepEqual(due(c, at(18, 5)), { line: 'Check-in open', dot: 'soon', check: true });
  assert.deepEqual(due(c, at(18, 25)), { line: '10 min late', dot: 'late', check: true });
  assert.deepEqual(due(c, at(18, 40)), { line: '25 min late', dot: 'late', check: true });
  assert.deepEqual(due({ ...c, checkedIn: at(18, 20), in: 1 }, at(18, 40)), { line: '1 of 2 in', dot: 'in', check: true });
  assert.deepEqual(due({ ...c, held: true, holdEnds: at(18, 46), paying: true }, at(18, 40)), { line: 'Paying, 6 min left', dot: 'soon', check: false });
  // The nudge: 15 minutes in, while open, not waited on.
  assert.equal(noShow(cafe, [c], at(18, 25), true, new Set()), undefined);
  assert.equal(noShow(cafe, [c], at(18, 40), true, new Set())?.id, 'k');
  assert.equal(noShow(cafe, [c], at(18, 40), true, new Set(['k'])), undefined);
  assert.equal(noShow(cafe, [c], at(18, 40), false, new Set()), undefined);
  // Next up: soonest first, the next two hours only, a group partly in stays.
  const later: Claim = { ...c, id: 'later', start: at(21), end: at(22) };
  const soon: Claim = { ...c, id: 'soon', start: at(19), end: at(20) };
  const part: Claim = { ...c, id: 'part', start: at(18), end: at(20), checkedIn: at(18), in: 1 };
  assert.deepEqual(nextUp([later, soon, c, part], at(18, 40), at(18, 40), new Set()).map((x) => x.id), ['part', 'k', 'soon']);
});

test('a first day with nothing booked', () => {
  assert.equal(nothingBooked([]), true);
  assert.equal(nothingBooked([{ id: 'w', type: 'football', kind: 'walkin', count: 1, start: at(18), end: at(19) }]), false);
  assert.deepEqual(nextUp([], at(18), at(18), new Set()), []);
  assert.deepEqual(numbers(turf, [], hours(turf, at(18)), at(18)).map((n) => n.value), ['2', '1', '12 AM']);
});

test('a closed day says so, and a day over says when it closed', () => {
  const shut = { ...turf, open: [6, 6] as [number, number] };
  assert.deepEqual(numbers(shut, [], hours(shut, at(12)), at(12)).at(-1), { value: 'Closed', label: 'Today' });
  // The courts close at 11 PM: past it, the hours read as closed at.
  const courts = venues[2];
  assert.equal(hours(courts, at(23, 30)).state, 'after');
  assert.deepEqual(numbers(courts, [], hours(courts, at(23, 30)), at(23, 30)).at(-1), { value: '11 PM', label: 'Closed at · Today' });
});

test('Next up keeps a row touched here, and shows a hold whenever it starts', () => {
  const c: Claim = { id: 'k', type: 'pc', kind: 'booking', count: 1, start: at(16), end: at(17), who: 'Kabir Shah' };
  const now = at(18);
  assert.deepEqual(nextUp([c], now, now, new Set()), []); // ended, nobody came
  assert.deepEqual(nextUp([c], now, now, new Set(['k'])).map((x) => x.id), ['k']);
  const held: Claim = { ...c, id: 'h', start: at(23), end: at(24), held: true, holdEnds: at(18, 7) };
  assert.deepEqual(nextUp([held], now, now, new Set()).map((x) => x.id), ['h']); // past the two hours, still shown
  assert.deepEqual(nextUp([held], at(18, 8), at(18, 8), new Set()), []); // the hold lapsed
});

test('a row’s standing once it is over, and while it is held', () => {
  const c: Claim = { id: 'k', type: 'pc', kind: 'booking', count: 2, start: at(18), end: at(20), who: 'Kabir Shah' };
  assert.deepEqual(due({ ...c, checkedIn: at(18), in: 2 }, at(19)), { line: 'Here', dot: 'in', check: false });
  assert.deepEqual(due({ ...c, checkedIn: at(18), in: 2 }, at(20)), { line: 'Played', dot: 'in', check: false });
  assert.deepEqual(due(c, at(20)), { line: 'Never came', dot: 'late', check: false });
  assert.deepEqual(due({ ...c, released: at(18, 20) }, at(18, 30)), { line: 'Released', dot: 'late', check: false });
  assert.deepEqual(due({ ...c, held: true, holdEnds: at(17, 50) }, at(17, 40)), { line: 'Holding, 10 min left', dot: 'soon', check: false });
  assert.deepEqual(due({ ...c, held: true, holdEnds: at(17, 50), paying: true }, at(17, 41)), { line: 'Paying, 9 min left', dot: 'soon', check: false });
});
