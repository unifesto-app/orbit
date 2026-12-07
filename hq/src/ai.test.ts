import assert from 'node:assert/strict';
import { test } from 'node:test';

import { historyOf, type Message, STARTERS } from './ai.ts';

test('historyOf sends only what was said, cut to the limits, the last 20', () => {
  let id = 0;
  const m = (from: Message['from'], text: string, more?: Partial<Message>): Message => ({ id: id++, from, text, ...more });
  assert.deepEqual(
    historyOf([m('you', 'hi'), m('orbit', 'Couldn’t reach Orbit.', { aside: true }), m('orbit', ''), m('you', '  '), m('you', 'again'), m('orbit', '', { waiting: true })]),
    [{ from: 'you', text: 'hi' }, { from: 'you', text: 'again' }],
  );
  const cut = historyOf([m('you', 'a'.repeat(1200)), m('orbit', 'b'.repeat(9000)), m('you', 'q')]);
  assert.equal(cut[0]!.text.length, 1000);
  assert.equal(cut[1]!.text.length, 8000);
  // An emoji across the 8000 cut: its first half goes too, so the API doesn't refuse every later question.
  const emoji = historyOf([m('you', 'a'), m('orbit', `${'b'.repeat(7999)}😀`), m('you', 'q')]);
  assert.equal(emoji[1]!.text, 'b'.repeat(7999));
  const long = Array.from({ length: 31 }, (_, i) => m(i % 2 ? 'orbit' : 'you', `t${i}`));
  const last = historyOf(long);
  assert.equal(last.length, 20);
  assert.deepEqual(last.at(-1), { from: 'you', text: 't30' });
});

test('four starters, none asking who', () => {
  assert.equal(STARTERS.length, 4);
  assert.ok(STARTERS.every((q) => !/\bwho\b/i.test(q)));
});
