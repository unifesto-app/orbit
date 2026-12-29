import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EditQuestions, type EventAnswers, type TeamQuestion } from '@orbit/contract';

import { answerRows, answersLine, applyQuestion, askedCount, askedWith, hasAnswers, listedQuestions, picksTickets, questionBody, questionDraft, questionsToSend, questionValue, sheetKeys } from './questions.ts';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const TYPES = [{ id: id(1), name: 'General' }, { id: id(2), name: 'Front row' }];
const q = (o: Partial<TeamQuestion> = {}): TeamQuestion => ({ id: id(5), kind: 'choice', ask: 'Veg or non-veg?', choices: ['Veg', 'Non-veg'], must: true, tickets: null, answered: false, ...o });
const body = (d: Partial<ReturnType<typeof questionDraft>>, was?: TeamQuestion, types = TYPES) => questionBody({ ...questionDraft(types, was), ...d }, types, was);

test('questionBody: a new one’s checks in words; blanks dropped, and all ticked goes as null', () => {
  const why = (d: Parameters<typeof body>[0]) => (body({ ask: 'Food?', kind: 'choice', choices: ['A', 'B'], ...d }) as { why?: string }).why;
  assert.equal(why({ ask: '  ' }), 'Write the question.');
  assert.equal(why({ choices: ['Veg', '', '  '] }), 'Add at least 2 choices.');
  assert.equal(why({ choices: ['Veg', 'Jain', ' veg '] }), '“veg” is there twice.');
  assert.equal(why({ choices: Array.from({ length: 11 }, (_, i) => `C${i}`) }), '10 choices at most.');
  assert.equal(why({ choices: ['A', 'b'.repeat(61)] }), 'Keep each choice to 60 characters.');
  assert.equal(why({ skip: [id(1), id(2)] }), 'Pick at least one ticket.');
  assert.deepEqual(body({ ask: ' Food? ', kind: 'choice', choices: ['A', '', ' B '] }), { set: { ask: 'Food?', kind: 'choice', choices: ['A', 'B'], must: false, tickets: null }, changed: true });
  assert.deepEqual((body({ ask: 'Food?', skip: [id(1)] }) as { set: object }).set, { ask: 'Food?', kind: 'text', choices: undefined, must: false, tickets: [id(2)] });
});

test('questionBody: an edit sends only what changed; an answered one only its new choices, Must answer and tickets', () => {
  assert.deepEqual(body({}, q()), { set: {}, changed: false });
  assert.deepEqual(body({}, q({ tickets: [id(2), id(1)] })), { set: {}, changed: false }); // every one ticked is every ticket
  assert.deepEqual(body({ must: false }, q()), { set: { must: false }, changed: true });
  assert.deepEqual(body({ kind: 'yesno' }, q()), { set: { kind: 'yesno', choices: undefined }, changed: true });
  const was = q({ answered: true });
  assert.deepEqual(questionDraft(TYPES, was).choices, []);
  assert.deepEqual(body({ choices: ['Jain', ''], ask: 'Changed' }, was), { set: {}, more: ['Jain'], changed: true });
  assert.deepEqual(body({ choices: ['veg'] }, was), { why: '“veg” is there twice.' });
});

test('No ticket never becomes every ticket by itself', () => {
  const none = q({ tickets: [] }), one = [TYPES[0]!];
  assert.equal(questionValue(none), 'No ticket');
  assert.deepEqual(questionDraft(one, none).skip, [id(1)]);
  assert.deepEqual(body({ must: false }, none, one), { why: 'Pick at least one ticket.' });
  assert.deepEqual(body({ skip: [] }, none, one), { set: { tickets: null }, changed: true });
  assert.deepEqual(body({ must: false }, none, []), { set: { must: false }, changed: true }); // no types loaded: its tickets stay as they are
  assert.deepEqual([picksTickets(one, [], none), picksTickets(one, [], q()), picksTickets(one, [id(1)]), picksTickets(TYPES, [])], [true, false, true, true]);
  assert.deepEqual([askedWith(TYPES, []), askedWith(TYPES, [id(1)]), askedWith(TYPES, [id(1), id(2)])], ['Every ticket', 'Front row', 'Pick a ticket']);
});

test('sheetKeys: what starts the sheet over; no `answered` is not answered', () => {
  const at = sheetKeys(TYPES, q());
  const { answered: _, ...bare } = q();
  assert.deepEqual(sheetKeys(TYPES, bare), at);
  for (const o of [{ ask: 'Reworded' }, { choices: ['Veg', 'Jain'] }, { tickets: [id(1)] }, { off: true }, { answered: true }]) {
    const k = sheetKeys(TYPES, q(o));
    assert.notEqual(k.question, at.question);
    assert.equal(k.types, at.types);
  }
  const fewer = sheetKeys([TYPES[0]!], q());
  assert.equal(fewer.question, at.question);
  assert.notEqual(fewer.types, at.types);
  assert.deepEqual(sheetKeys(TYPES), sheetKeys(TYPES, undefined)); // a new one
});

test('applyQuestion: one change to the list as it is now, never the list the page had', () => {
  const mine = q(), theirs = q({ id: id(6), ask: 'Added since', kind: 'text', choices: undefined });
  const now = [{ ...mine, ask: 'Reworded since' }, theirs];
  assert.deepEqual(applyQuestion(now, { id: id(5), act: 'edit', set: { must: false } }), [{ ...now[0], must: false }, theirs]);
  assert.deepEqual(applyQuestion(now, { id: id(5), act: 'remove' }), [theirs]);
  assert.deepEqual(applyQuestion(now, { id: id(5), act: 'stop' }), [{ ...now[0], off: true }, theirs]);
  // Choices added go after what's there now, one someone else added too only once.
  const more = applyQuestion([q({ choices: ['Veg', 'Non-veg', 'Jain'] })], { id: id(5), act: 'edit', set: {}, more: ['jain', 'Vegan'] }) as TeamQuestion[];
  assert.deepEqual(more[0]!.choices, ['Veg', 'Non-veg', 'Jain', 'Vegan']);
  // An add sent again is the same question once.
  const add = { id: id(7), act: 'add' as const, set: { ask: 'New', kind: 'text' as const, must: false, tickets: null } };
  const once = applyQuestion(now, add) as TeamQuestion[];
  assert.equal(once.length, 3);
  assert.deepEqual(applyQuestion(once, add), once);
  // Pick one turned into another kind loses its choices.
  assert.equal(EditQuestions.parse(applyQuestion([q()], { id: id(5), act: 'edit', set: { kind: 'yesno' } }))[0]!.choices, undefined);
});

test('questionsToSend: the whole list without `answered`, or why not', () => {
  const edit = { id: id(5), act: 'edit' as const, set: { must: false } };
  assert.deepEqual(questionsToSend([q({ answered: true })], edit), { questions: [{ id: id(5), kind: 'choice', ask: 'Veg or non-veg?', choices: ['Veg', 'Non-veg'], must: false, tickets: null }] });
  assert.deepEqual(questionsToSend(undefined, edit), { why: 'Questions can’t be changed yet.' });
  // Gone or stopped since: an edit never brings it back.
  const gone = { why: 'This question isn’t asked any more, so nothing was saved.' };
  assert.deepEqual([questionsToSend([], edit), questionsToSend([q({ off: true })], edit)], [gone, gone]);
  const five = [1, 2, 3, 4, 6].map((n) => q({ id: id(n) }));
  assert.deepEqual(questionsToSend(five, { id: id(7), act: 'add', set: { ask: 'New', kind: 'text', must: false, tickets: null } }), { why: 'Ask up to 5 questions.' });
});

test('Edit’s rows: stopped ones aren’t listed, and only the asked ones count to five', () => {
  const list = [q(), q({ off: true }), q({ tickets: [] })];
  assert.deepEqual([listedQuestions(list).length, askedCount(list)], [2, 1]);
  assert.deepEqual([questionValue(q()), questionValue(q({ must: false }))], ['Must answer', 'Optional']);
});

const TOLD: EventAnswers = {
  questions: [
    { id: 'q1', ask: 'Veg, or not?', off: false, asked: 3, answered: 2, kind: 'choice', counts: [{ answer: 'Veg', n: 2 }, { answer: 'Jain', n: 0 }], answers: [{ bookingId: 'b2', name: 'Bala', answer: 'Veg' }, { bookingId: 'b1', name: null, answer: 'Veg' }] },
    { id: 'q2', ask: 'Anything else?', off: true, asked: 1, answered: 1, kind: 'text', answers: [{ bookingId: 'b1', name: null, answer: 'No' }] },
    { id: 'q3', ask: 'Coming by car?', off: false, asked: 1, answered: 1, kind: 'yesno', counts: [{ answer: 'yes', n: 1 }, { answer: 'no', n: 0 }], answers: [{ bookingId: 'b2', name: 'Bala', answer: 'yes' }] },
    { id: 'q4', ask: 'Stopped, never answered', off: true, asked: 0, answered: 0, kind: 'text', answers: [] },
  ],
};

test('Answers: counts with their share, typed answers with names, a stopped question says so; the page’s line counts bookings once', () => {
  const [veg, more, car, none] = answerRows(TOLD);
  assert.deepEqual([veg!.line, veg!.counts, veg!.said], ['2 of 3 bookings', [{ label: 'Veg', n: '2', pct: 100 }, { label: 'Jain', n: '0', pct: 0 }], null]);
  assert.deepEqual([more!.line, more!.counts, more!.said], ['1 booking · No longer asked', null, [{ id: 'b1', text: 'No', name: 'Guest' }]]);
  assert.deepEqual([car!.line, car!.counts!.map((c) => c.label)], ['1 of 1 booking', ['Yes', 'No']]);
  assert.equal(none, undefined);
  assert.equal(answersLine(TOLD), '2 bookings answered');
  const nobody = { questions: [TOLD.questions[3]!] };
  assert.deepEqual([hasAnswers(TOLD), hasAnswers(nobody), answersLine(nobody)], [true, false, '']);
});
