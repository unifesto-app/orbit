import assert from 'node:assert/strict';
import { test } from 'node:test';

import { afterSecurity, asSent, backFrom, blockerLine, day, dueOf, footOf, GRACE_MS, waysToConfirm } from './deleteSteps.ts';
import type { Blocker, Deletion, Step } from './deleteSteps.ts';

const sec = (o: Record<string, unknown> = {}) => ({ fresh: true, heldUntil: null, phone: '+919876543210', email: 'asha@example.com', ...o }) as never;
const del = (o: Partial<Deletion> = {}): Deletion => ({ deleted: [], scrubbed: [], kept: [], blockers: [], dueAt: null, ...o });
const HELD = '2027-01-08T00:00:00.000Z';

test('afterSecurity: fresh phone, no hold, goes straight to remove', () => {
  assert.equal(afterSecurity(sec()), 'remove');
});
test('afterSecurity: stale session needs confirming', () => {
  const s = sec({ fresh: false });
  assert.deepEqual(afterSecurity(s), { at: 'confirm', sec: s });
});
test('afterSecurity: a hold needs confirming even when fresh', () => {
  const s = sec({ heldUntil: HELD });
  assert.deepEqual(afterSecurity(s), { at: 'confirm', sec: s });
});

test('waysToConfirm: no hold offers phone then email, masked', () => {
  const w = waysToConfirm(sec());
  assert.deepEqual(w.map((x) => x.via), ['phone', 'email']);
  for (const x of w) {
    assert.ok(!x.label.includes('9876543210') && !x.label.includes('asha@'));
    assert.ok(!x.shown.includes('9876543210') && !x.shown.includes('asha@'));
  }
  assert.equal(w[0].label, 'Code to +91 98••• ••210');
  assert.equal(w[1].label, 'Code to a•••@example.com');
});
test('waysToConfirm: hold drops the phone, keeps the email', () => {
  assert.deepEqual(waysToConfirm(sec({ heldUntil: HELD })).map((x) => x.via), ['email']);
});
test('waysToConfirm: hold with no email offers nothing', () => {
  assert.deepEqual(waysToConfirm(sec({ heldUntil: HELD, email: null })), []);
});
test('waysToConfirm: no hold, phone only / email only', () => {
  assert.deepEqual(waysToConfirm(sec({ email: null })).map((x) => x.via), ['phone']);
  assert.deepEqual(waysToConfirm(sec({ phone: null })).map((x) => x.via), ['email']);
});

test('footOf: nothing asked, list read, no blockers -> delete', () => {
  assert.equal(footOf(del(), null), 'delete');
});
test('footOf: asked -> keep', () => {
  assert.equal(footOf(del({ dueAt: HELD }), null), 'keep');
});
test('footOf: a blocker -> blocked', () => {
  assert.equal(footOf(del({ blockers: [{ kind: 'onlyStaffHolder' }] }), null), 'blocked');
});
test('footOf: list not loaded but account says one is due -> keep', () => {
  assert.equal(footOf(null, HELD), 'keep');
});
test('footOf: list not loaded, nothing due -> null', () => {
  assert.equal(footOf(null, null), null);
});
test('footOf: asked beats a blocker', () => {
  assert.equal(footOf(del({ dueAt: HELD, blockers: [{ kind: 'onlyStaffHolder' }] }), null), 'keep');
});

test("dueOf: the list's date beats a stale account date", () => {
  assert.equal(dueOf(del({ dueAt: '2027-02-01T00:00:00.000Z' }), HELD), '2027-02-01T00:00:00.000Z');
});
test("dueOf: the list's null (cancelled) beats a stale account date", () => {
  assert.equal(dueOf(del(), HELD), null);
});
test('dueOf: no list falls back to the account', () => {
  assert.equal(dueOf(null, HELD), HELD);
});

test('backFrom: every step', () => {
  assert.equal(backFrom({ at: 'delete' }), null);
  assert.deepEqual(backFrom({ at: 'confirm', sec: sec() }), { at: 'delete' });
  const code: Step = { at: 'code', via: 'email', to: 'a@b.c', shown: 'x', until: 0 };
  assert.deepEqual(backFrom(code), { at: 'delete' });
});

test('asSent: tooSoon counts as sent, with the API retryIn or 30', () => {
  assert.deepEqual(asSent({ ok: false, error: { error: 'tooSoon', retryIn: 12 } } as never), { ok: true, data: { retryIn: 12 } });
  assert.deepEqual(asSent({ ok: false, error: { error: 'tooSoon' } } as never), { ok: true, data: { retryIn: 30 } });
});
test('asSent: a real error stays an error; success passes through', () => {
  const bad = { ok: false, error: { error: 'notSent' } } as never;
  assert.equal(asSent(bad), bad);
  const good = { ok: true, data: { retryIn: 30 } } as never;
  assert.equal(asSent(good), good);
});

test('day: IST dates at the IST midnight edges', () => {
  assert.equal(day('2026-12-31T18:29:59.999Z'), '31 December 2026');
  assert.equal(day('2026-12-31T18:30:00.000Z'), '1 January 2027');
  assert.equal(day(Date.parse('2026-12-07T18:29:59Z')), '7 December 2026');
  assert.equal(day(Date.parse('2026-12-07T18:30:00Z')), '8 December 2026');
});
test('day: 30 days of grace from an IST-midnight-ish moment', () => {
  assert.equal(day(Date.parse('2026-12-08T00:00:00Z') + GRACE_MS), '7 January 2027');
});

test('blockerLine: every blocker the API returns', () => {
  const host: Blocker = { kind: 'ownsHost', hostId: 'h1', name: 'Moonlight Cafe' };
  const a = blockerLine(host);
  assert.ok(a.label.includes('Moonlight Cafe'));
  assert.match(a.note!, /Archive: Status.*Hand over: Team.*venue: the Console/);
  const b = blockerLine({ kind: 'onlyStaffHolder' });
  assert.ok(b.label.includes('Staff'));
  assert.equal(b.note, undefined);
});
