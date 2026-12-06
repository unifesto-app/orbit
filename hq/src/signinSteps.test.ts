import assert from 'node:assert/strict';
import { test } from 'node:test';

import { clock, initialsOf, secondsLeft, stepAfter } from './signinSteps.ts';

test('"Is this you?" keeps the year the account began; an account to make or finish goes elsewhere', () => {
  assert.deepEqual(stepAfter({ step: 'confirm', ticket: 't', name: 'A••• R•••', since: 2026 }), { at: 'confirm', ticket: 't', name: 'A••• R•••', since: 2026 });
  assert.deepEqual(stepAfter({ step: 'phone', signup: 's' }), { at: 'elsewhere' });
  assert.deepEqual(stepAfter({ step: 'aboutYou', signup: 's', name: null }), { at: 'elsewhere' });
  assert.deepEqual(stepAfter({ step: 'aboutYou', signup: 's', name: 'Asha Rao' }), { at: 'elsewhere' }); // an account not set up yet
});

test('Resend counts down in whole seconds, never below nothing', () => {
  assert.equal(secondsLeft(30_000, 6_000), 24);
  assert.equal(secondsLeft(30_000, 29_500), 1);
  assert.equal(secondsLeft(30_000, 31_000), 0);
  assert.equal(clock(24), '0:24');
  assert.equal(clock(65), '1:05');
});

test('initials come from the masked name, and none when there is no name', () => {
  assert.equal(initialsOf('A••• R•••'), 'AR');
  assert.equal(initialsOf('r••• k••• s•••'), 'RK');
  assert.equal(initialsOf('An account'), '');
});
