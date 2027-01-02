// Run with `pnpm --filter @orbit/app test`. Pins what the sign-in sheet reads from what's typed (User flow doc).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ageOn, maskName, readContact, readDob, readPhone, showPhone, type Tapped, typeDob, waiting, welcomeOf } from './signin.ts';

test('says you’re in, or welcome back, by first name', () => {
  assert.equal(welcomeOf('  Keerthi  Rao ', true), 'You’re in, Keerthi');
  assert.equal(welcomeOf('Keerthi Rao', false), 'Welcome back, Keerthi');
  assert.equal(welcomeOf(null, false), 'Welcome back');
  assert.equal(welcomeOf('   ', true), 'You’re in');
});

test('reads an Indian mobile however it is typed, and nothing else', () => {
  for (const t of ['9876543210', '98765 43210', '+91 98765-43210', '919876543210', '09876543210', '(+91) 98765 43210'])
    assert.equal(readPhone(t), '+919876543210', t);
  assert.equal(readPhone('5876543210'), null); // mobiles start 6 to 9
  assert.equal(readPhone('987654321'), null);
  assert.equal(readPhone('+1 415 555 0100'), 'abroad');
  assert.equal(readPhone('+44 7700 900123'), 'abroad');
});

test('one field takes a phone or an email', () => {
  assert.deepEqual(readContact(' Keerthi@Example.com '), { kind: 'email', email: 'keerthi@example.com' });
  assert.deepEqual(readContact('98765 43210'), { kind: 'phone', e164: '+919876543210' });
  assert.equal(readContact('keerthi@example'), null);
  assert.equal(readContact('+1 415 555 0100'), 'abroad');
  assert.equal(readContact(''), null);
});

test('shows and masks', () => {
  assert.equal(showPhone('+919876543210'), '+91 98765 43210');
  assert.equal(maskName('raghav  kumar'), 'R••• K•••');
});

test('types and reads a date of birth', () => {
  assert.equal(typeDob('1203'), '12/03');
  assert.equal(typeDob('12/03/2004x9'), '12/03/2004');
  const now = Date.parse('2026-11-16T12:00:00+05:30');
  assert.equal(readDob('12/03/2004', now), '2004-03-12');
  assert.equal(readDob('31/02/2004', now), null); // no such day
  assert.equal(readDob('01/01/2027', now), null); // not born yet
  assert.equal(readDob('12/03/04', now), null);
});

test('age turns on the birthday, in India', () => {
  // 00:30 IST on 16 Nov is still 15 Nov in UTC.
  const now = Date.parse('2026-11-16T00:30:00+05:30');
  assert.equal(ageOn('2008-11-16', now), 18);
  assert.equal(ageOn('2008-11-17', now), 17);
  assert.equal(ageOn('2004-03-12', now), 22);
});

const host: Tapped = { verb: 'follow', name: 'Charminar Founders' };

test('what was tapped waits for sign-in, is done once, and then is gone', () => {
  const w = waiting();
  let done = 0;
  w.hold(() => done++, host);
  assert.deepEqual(w.tapped(), host);
  w.run(false);
  w.run(false);
  assert.equal(done, 1);
  assert.equal(w.tapped(), undefined);
});

test('an account waiting to be deleted does nothing until it’s kept', () => {
  const w = waiting();
  let done = 0;
  w.hold(() => done++, host);
  w.run(true);
  w.run(true);
  assert.equal(done, 0);
  assert.deepEqual(w.tapped(), host); // still there for Keep my account
  w.run(false);
  assert.equal(done, 1);
});

test('closing sign-in or signing out drops it, so a later sign-in does nothing, and a second tap takes the first one’s place whole', () => {
  const w = waiting();
  const done: string[] = [];
  w.hold(() => done.push('first'), host);
  w.drop();
  w.run(false);
  assert.deepEqual(done, []);
  w.hold(() => done.push('first'), host);
  w.hold(); // Sign in, tapped on its own after closing the sheet
  assert.equal(w.tapped(), undefined);
  w.run(false);
  assert.deepEqual(done, []);
});

test('the sheet going does it if they’re signed in by then, once, and lets it go if not', () => {
  const w = waiting();
  const done: string[] = [];
  const follow = () => done.push('follow');
  w.hold(follow, host);
  w.closed(false, false); // closed without signing in
  w.closed(true, false); // later, from the icon's Sign in
  assert.deepEqual(done, []);
  w.hold(follow, host);
  w.closed(true, false); // closed at a question after signing in
  assert.deepEqual(done, ['follow']);
  w.hold(follow, host);
  w.run(false); // Done, and then the sheet goes
  w.closed(true, false);
  assert.deepEqual(done, ['follow', 'follow']);
  w.hold(follow, host);
  w.closed(true, true); // an account waiting to be deleted: kept for Keep my account
  assert.deepEqual(w.tapped(), host);
  assert.equal(done.length, 2);
});

test('what’s done can ask for an account again without being undone', () => {
  const w = waiting();
  const done: string[] = [];
  w.hold(() => w.hold(() => done.push('second'), host));
  w.run(false);
  assert.deepEqual(w.tapped(), host);
  w.run(false);
  assert.deepEqual(done, ['second']);
});
