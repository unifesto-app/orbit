import assert from 'node:assert/strict';
import { test } from 'node:test';

import { answered, answersOf, answerTo, type Asked, cleanNames, fixAt, held, holdLeft, holdSaid, liveTiers, mmss, nameSlots, namesReady, slotLine, slotPrice, slotWhat, slotWhen, stepTo, teamLine, teamNameOf, withAnswer } from './booking.ts';

const at = (iso: string) => Date.parse(`${iso}+05:30`);
const respawn = { kind: 'gaming' as const };
const kickoff = { kind: 'turf' as const };
const pc = { name: 'Gaming PC', unit: ['PC', 'PCs'], pricePaise: 16200, offPeak: { pricePaise: 12000, from: 11, to: 16, weekdays: true } };
const ps5 = { pricePaise: 25000, coopPaise: 35000 };
const court = { pricePaise: 50000, offPeak: { pricePaise: 35000, from: 10, to: 16, weekdays: false } };
const pitch = { name: '5-a-side football', unit: ['pitch', 'pitches'] };

test('each hour has its own rate: off-peak only in its window, and weekdays only where it says so', () => {
  assert.equal(slotPrice(pc, at('2026-11-20T14:00:00'), 2, 3), 12000 * 2 * 3); // Friday, both hours off-peak
  assert.equal(slotPrice(pc, at('2026-11-20T15:00:00'), 2, 3), (12000 + 16200) * 3); // the second hour is past 4 PM
  assert.equal(slotPrice(pc, at('2026-11-21T14:00:00'), 1, 1), 16200); // Saturday: no off-peak
  assert.equal(slotPrice(court, at('2026-11-21T11:00:00'), 1), 35000); // every day 10 to 4
  assert.equal(slotPrice(ps5, at('2026-11-21T18:00:00'), 2, 1, true), 35000 * 2); // two on one PS5
  assert.equal(slotPrice(pc, at('2026-11-20T15:30:00'), 1, 1), 12000 / 2 + 16200 / 2); // half before 4 PM, half after
});

test("the ticket's line: a count of stations for gaming, the pitch alone for a turf", () => {
  assert.equal(slotLine(respawn, pc, at('2026-11-21T18:30:00'), 2, 3), '3 × PC, Sat 21 Nov, 6:30 to 8:30 PM');
  // The sheet draws the halves apart (the when in figures): they must add up to the line.
  assert.equal(slotLine(respawn, pc, at('2026-11-21T18:30:00'), 2, 3), `${slotWhat(respawn, pc, 3)}, ${slotWhen(at('2026-11-21T18:30:00'), 2)}`);
  assert.equal(slotLine(kickoff, pitch, at('2026-11-21T19:00:00'), 1), '5-a-side football, Sat 21 Nov, 7:00 to 8:00 PM');
  // Across noon or midnight the start keeps its AM or PM.
  assert.equal(slotLine(kickoff, pitch, at('2026-11-21T11:00:00'), 2), '5-a-side football, Sat 21 Nov, 11:00 AM to 1:00 PM');
  assert.equal(slotLine(respawn, pc, at('2026-11-21T23:00:00'), 2, 1), '1 × PC, Sat 21 Nov, 11:00 PM to 1:00 AM');
});

test('the hold counts down from ten minutes and stops at nothing', () => {
  assert.equal(mmss(holdLeft(0, 30_000)), '9:30');
  assert.equal(holdLeft(0, 11 * 60_000), 0);
  assert.equal(mmss(0), '0:00');
  assert.equal(holdSaid(299_000), 'less than 5 minutes');
  assert.equal(holdSaid(60_000), 'less than 2 minutes');
  assert.equal(holdSaid(59_000), 'less than a minute');
  assert.equal(holdSaid(5_000), 'less than a minute');
});

test('liveTiers: why a type is off, the first that holds, and the most one booking takes', () => {
  const now = Date.parse('2026-11-24T09:00:00+05:30');
  const base = { id: 't', name: 'General', pricePaise: 0, quantity: 50, left: 50, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 4 };
  const off = (t: Partial<typeof base> | Record<string, unknown>) => liveTiers([{ ...base, ...t } as typeof base], now)[0]!.off;
  const later = '2026-11-28T10:00:00+05:30';
  const before = '2026-11-20T10:00:00+05:30';
  assert.equal(off({}), undefined);
  assert.equal(off({ pricePaise: 29900 }), undefined); // paid books too (X3)
  assert.equal(off({ salesStartAt: later, left: 0 }), 'Opens Sat 28 Nov'); // not open yet beats sold out
  assert.equal(off({ salesEndAt: before, left: 0 }), 'Closed');
  assert.equal(off({ left: 0 }), 'Sold out');
  const max = (t: Record<string, unknown>) => liveTiers([{ ...base, ...t } as typeof base], now)[0]!.max;
  assert.equal(max({}), 4); // the per-person limit
  assert.equal(max({ left: 2 }), 2); // the seats left
  assert.equal(max({ left: null, quantity: null, perPersonLimit: 10 }), 10); // no limit: 10, a booking's most
  assert.equal(max({ left: -1 }), 0);
  // 18+ and 21+ events are one ticket each.
  for (const age of [18, 21]) assert.equal(liveTiers([base as never], now, age)[0]!.max, 1);
  assert.equal(liveTiers([{ ...base, left: 0 } as never], now, 21)[0]!.max, 0);
  assert.equal(liveTiers([base as never], now, null)[0]!.max, 4);
});

test('a team ticket: from the smallest team up, at 18+ too, and 0 clears', () => {
  const now = Date.parse('2026-11-24T09:00:00+05:30');
  const base = { id: 't', name: 'Team', pricePaise: 20000, quantity: 50, left: 50, salesStartAt: null, salesEndAt: null, note: null, perPersonLimit: 4, team: { min: 2, max: 4 } };
  const tier = (o = {}, age: number | null = null) => liveTiers([{ ...base, ...o } as never], now, age)[0]!;
  assert.deepEqual([tier().min, tier().max, tier().off], [2, 4, undefined]);
  assert.equal(tier({}, 18).max, 4);
  assert.equal(tier({ left: 3 }).max, 3);
  assert.equal(tier({ team: undefined }).min, 1);
  assert.deepEqual([stepTo(0, 1, 2), stepTo(2, 3, 2), stepTo(3, 2, 2), stepTo(2, 1, 2)], [2, 3, 2, 0]);
  assert.deepEqual([stepTo(0, 1, 1), stepTo(1, 0, 1)], [1, 0]); // an ordinary ticket
  assert.equal(held(1, tier()), 2); // picked for you
  assert.deepEqual([held(0, tier()), held(4, tier({ left: 3 })), held(3, tier({ left: 0 })), held(2, tier({ left: 1 }))], [0, 3, 0, 0]);
  assert.equal(held(3, tier({ team: undefined, left: 2 })), 2);
  assert.deepEqual([teamLine({ min: 2, max: 4 }), teamLine({ min: 3, max: 3 })], ['Team of 2 to 4', 'Team of 3']);
});

test('a team’s name goes trimmed, and only one the API takes', () => {
  assert.equal(teamNameOf(' Bit\tHappens '), 'Bit Happens');
  assert.equal(teamNameOf('404'), '404');
  for (const no of ['', '  ', '!!', 'x'.repeat(41)]) assert.equal(teamNameOf(no), undefined, no);
});

test('a fest’s names: a field for everyone but the booker, kept when the count changes, sent trimmed', () => {
  const typed = ['Asha ', 'Ravi', undefined];
  assert.deepEqual(nameSlots(typed, 1), []);
  assert.deepEqual(nameSlots(typed, 0), []);
  assert.deepEqual(nameSlots(typed, 2), ['Asha ']); // fewer...
  assert.deepEqual(nameSlots(typed, 4), ['Asha ', 'Ravi', '']); // ...and more again
  assert.equal(namesReady(nameSlots(typed, 3)), true);
  assert.equal(namesReady(nameSlots(typed, 4)), false);
  assert.equal(namesReady(['Asha', '  ']), false);
  assert.equal(namesReady(['x'.repeat(60)]), true);
  assert.equal(namesReady(['x'.repeat(61)]), false);
  assert.deepEqual(cleanNames([' Asha\tRao\n', 'Ravi']), ['Asha Rao', 'Ravi']); // pasted
});

test('a host’s questions: kept as typed, sent clean, dropped once the words or the choice go', () => {
  const food: Asked = { id: 'food', kind: 'choice', ask: 'Veg or non-veg?', choices: ['Veg', 'Non-veg'], must: true, tickets: null };
  const heard: Asked = { id: 'heard', kind: 'text', ask: 'How did you hear?', must: false, tickets: null };
  const lift: Asked = { id: 'lift', kind: 'yesno', ask: 'Need a lift?', must: true, tickets: null };
  const all = [food, heard, lift];
  assert.deepEqual([answersOf(all, []), answered(all, []), answered([heard], []), answered([], [])], [[], false, true, true]);
  let typed = withAnswer(withAnswer(withAnswer([], lift, 'yes'), heard, ' A friend\n\u200b'), food, 'Veg');
  assert.equal(answerTo(heard, typed), ' A friend\n\u200b'); // the field keeps what's typed
  assert.deepEqual(answersOf(all, typed), [
    { q: 'food', ask: food.ask, answer: 'Veg' },
    { q: 'heard', ask: heard.ask, answer: 'A friend' },
    { q: 'lift', ask: lift.ask, answer: 'yes' },
  ]);
  assert.equal(answered(all, typed), true);
  assert.deepEqual(answersOf([lift], typed).map((a) => a.q), ['lift']); // another ticket type asks less, and the rest is kept
  // The host changed one: its answer goes, unless the choice is still there.
  assert.equal(answerTo({ ...food, ask: 'Food?' }, typed), '');
  assert.equal(answerTo({ ...food, choices: ['Jain', 'Vegan'] }, typed), '');
  assert.equal(answerTo({ ...food, choices: ['Veg', 'Jain'] }, typed), 'Veg');
  typed = withAnswer(typed, food, ''); // tapped again
  assert.deepEqual([answered(all, typed), answersOf(all, typed).length], [false, 2]);
  assert.equal(answered([{ ...heard, must: true }], withAnswer([], heard, '  ')), false);
});

test('a refusal goes back to where it’s put right', () => {
  const food: Asked = { id: 'food', kind: 'choice', ask: 'Veg?', choices: ['Veg', 'Jain'], must: false, tickets: null };
  const heard: Asked = { id: 'heard', kind: 'text', ask: 'How did you hear?', must: false, tickets: null };
  const [picked, typed] = [[{ q: 'food', ask: 'Veg?', answer: 'Veg' }], [{ q: 'heard', ask: heard.ask, answer: 'A friend' }]];
  assert.equal(fixAt('answers', [food], picked, true), 'questions');
  assert.equal(fixAt('notAllowed', [food, heard], typed, true), 'questions'); // a name or the answer: the answer's shown
  assert.equal(fixAt('notAllowed', [food, heard], picked, true), 'pick'); // a choice is the host's own words
  assert.equal(fixAt('notAllowed', [food, heard], typed), 'questions');
  assert.equal(fixAt('notAllowed', [], undefined, true), 'pick');
  assert.equal(fixAt('fewLeft', [heard], typed), 'pick');
});
