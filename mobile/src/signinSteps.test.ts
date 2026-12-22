import assert from 'node:assert/strict';
import { test } from 'node:test';

import { asSent, cellsAfter, clock, initialsOf, refused, secondsLeft, sendable, sentLine, stepAfter, stepBack } from './signinSteps.ts';

test('each answer opens its own screen; "Is this you?" keeps the year the account began', () => {
  assert.deepEqual(stepAfter({ step: 'confirm', ticket: 't', name: 'A••• R•••', since: 2026 }), { at: 'confirm', ticket: 't', name: 'A••• R•••', since: 2026 });
  assert.deepEqual(stepAfter({ step: 'phone', signup: 's' }), { at: 'phone', signup: 's' });
  assert.deepEqual(stepAfter({ step: 'aboutYou', signup: 's', name: null }), { at: 'aboutYou', signup: 's', name: null });
});

test('Back from a new account’s WhatsApp code keeps the sign-up; anywhere else starts again', () => {
  assert.deepEqual(stepBack({ at: 'code', to: '+919876543210', shown: 'x', signup: 's', until: 0 }), { at: 'phone', signup: 's' });
  assert.deepEqual(stepBack({ at: 'code', to: 'a@b.in', shown: 'x', until: 0 }), { at: 'contact' });
  assert.deepEqual(stepBack({ at: 'aboutYou', signup: 's', name: null }), { at: 'contact' });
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

test('a wrong or expired code stays in the cells for another go; an expired one offers a new code at once', () => {
  const code = { at: 'code', to: '+919876543210', shown: 'x', until: 30_000 } as const;
  const wrong = refused(code, 'wrongCode');
  assert.equal(wrong.keep, true);
  assert.equal(wrong.step, code); // Resend still counts down
  const expired = refused(code, 'codeExpired');
  assert.equal(expired.keep, true);
  assert.equal(secondsLeft(expired.step.until, 6_000), 0); // Send a new code, though 24 seconds were left
  assert.deepEqual({ ...expired.step, until: code.until }, code); // nothing else moves
  assert.deepEqual(refused(code, 'tooMany'), { step: code, keep: false });
  assert.deepEqual(refused(code, 'expired'), { step: code, keep: false }); // a sign-up that ran out starts again elsewhere
});

test('the code goes to a number shown but its last four, or to the email as typed', () => {
  assert.equal(sentLine({ kind: 'phone', e164: '+919876543210' }), 'Sent on WhatsApp to +91 ••••• •3210');
  assert.equal(sentLine({ kind: 'email', email: 'meera@example.com' }), 'Emailed to meera@example.com');
});

test('over a refused code, a new digit or a pasted code starts a new one; the refused code never goes again', () => {
  assert.equal(cellsAfter('482913', '4829135', true), '5'); // a digit typed after the full row
  assert.equal(cellsAfter('482913', '482913123456', true), '123456'); // the right code pasted after it
  assert.equal(cellsAfter('482913', '123456', true), '123456'); // the phone's autofill puts the new code in its place
  assert.equal(cellsAfter('482913', '48291', true), '48291'); // a backspace edits it
  assert.equal(cellsAfter('48', '48 2-9', false), '4829'); // digits only
  assert.equal(cellsAfter('48291', '4829135', false), '482913'); // at most six
});

test('Continue opens on 10 to 13 digits or an email, as the board; the API says the rest', () => {
  assert.equal(sendable('98765 43210'), true);
  assert.equal(sendable('+91 98765-43210'), true);
  assert.equal(sendable('58765 43210'), true); // not a mobile number: Continue says so
  assert.equal(sendable('98765 4321'), false);
  assert.equal(sendable('meera@example.com'), true);
  assert.equal(sendable('meera@example'), false);
  assert.equal(sendable('meera@example.com', true), false); // the WhatsApp number step takes a number only
  assert.equal(sendable('  '), false);
});

test('tooSoon on a first send goes on to the code; on Send a new code it is told, since no code went', () => {
  const soon = { ok: false as const, status: 429, error: { error: 'tooSoon', message: 'Wait 30 seconds, then send a new code.', retryIn: 30 } };
  assert.deepEqual(asSent(soon, false), { ok: true, data: { retryIn: 30 } });
  assert.equal(asSent(soon, true), soon);
  const sent = { ok: true as const, data: { retryIn: 30 } };
  assert.equal(asSent(sent, true), sent);
  const many = { ok: false as const, status: 429, error: { error: 'tooMany', message: 'Too many codes sent.' } };
  assert.equal(asSent(many, false), many);
});
