import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AuthStep, InviteState, Me, MyStaffInvite } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';

import { gateOf, joinAfter, stepBack, withEmail } from './signinSteps.ts';

const PHONE = '+919876543210';

test('Join, new number: the email code asks for a number, Join’s gets its code with that sign-up, then About you', () => {
  assert.deepEqual(joinAfter({ step: 'phone', signup: 's' }, PHONE), { send: PHONE, signup: 's' });
  assert.deepEqual(joinAfter({ step: 'aboutYou', signup: 's', name: null }, null), { at: 'aboutYou', signup: 's', name: null });
});

test('Join, number already on an account: "Is this you?" keeps its ticket, name and year', () => {
  assert.deepEqual(joinAfter({ step: 'confirm', ticket: 't', name: 'A••• R•••', since: 2026 }, null), { at: 'confirm', ticket: 't', name: 'A••• R•••', since: 2026 });
});

test('a number in hand but not asked for goes to About you', () => {
  assert.deepEqual(joinAfter({ step: 'aboutYou', signup: 's', name: null }, PHONE), { at: 'aboutYou', signup: 's', name: null });
});

test('a number asked for without Join’s in hand opens the WhatsApp number step', () => {
  assert.deepEqual(joinAfter({ step: 'phone', signup: 's' }, null), { at: 'phone', signup: 's' });
});

test('Back: Join to the start, Join’s email code to Join, a WhatsApp code with a sign-up to its number, else the start', () => {
  assert.deepEqual(stepBack({ at: 'join' }), { at: 'contact' });
  assert.deepEqual(stepBack({ at: 'code', to: 'a@b.in', shown: 'x', until: 0, join: PHONE }), { at: 'join' });
  assert.deepEqual(stepBack({ at: 'code', to: PHONE, shown: 'x', signup: 's', until: 0 }), { at: 'phone', signup: 's' });
  assert.deepEqual(stepBack({ at: 'code', to: 'a@b.in', shown: 'x', until: 0 }), { at: 'contact' });
  assert.deepEqual(stepBack({ at: 'aboutYou', signup: 's', name: null }), { at: 'contact' });
  assert.deepEqual(stepBack({ at: 'phone', signup: 's' }), { at: 'contact' });
});

test('the gate: papers for an open invite, a wait once signed (or started), else No access', () => {
  const invite = (state: InviteState): MyStaffInvite => ({ id: 'i', state, roles: [], invitedBy: null, expiresAt: '2026-12-21T00:00:00Z', papers: [] });
  assert.equal(gateOf(null), 'noAccess');
  assert.equal(gateOf(invite('invited')), 'papers');
  assert.equal(gateOf(invite('accepted')), 'papers');
  assert.equal(gateOf(invite('waiting')), 'waiting');
  assert.equal(gateOf(invite('active')), 'waiting'); // /me read just before access started
  for (const s of ['lapsed', 'ended', 'withdrawn', 'declined', 'deleted'] as const) assert.equal(gateOf(invite(s)), 'noAccess', s);
});

// The email to add after a WhatsApp number matched an account without one.
const me = { id: 'u', email: null } as unknown as Me;
const withMail = { ...me, email: 'a@b.in' } as Me;
const signed = (addEmail?: { email: string; token: string }): Result<AuthStep> => ({ ok: true, data: { step: 'signedIn', access: 'a', refresh: 'r', device: 'd', expiresIn: 900, me, ...(addEmail && { addEmail }) } });
const fail = (status: number): Result<Me> => ({ ok: false, status, error: { error: 'x', message: 'x' } as never });
function fakes(answers: Result<Me>[]) {
  const calls = { start: 0, tokens: [] as string[] };
  return { calls, start: () => void calls.start++, add: async (t: string) => (calls.tokens.push(t), answers.shift()!) };
}

test('an email to add: started once, posted with its token, and the account after it signs in', async () => {
  const f = fakes([{ ok: true, data: withMail }]);
  const r = await withEmail(signed({ email: 'a@b.in', token: 'tok' }), f.start, f.add);
  assert.deepEqual(f.calls, { start: 1, tokens: ['tok'] });
  assert.equal(r.ok && r.data.step === 'signedIn' && r.data.me.email, 'a@b.in');
});

test('a refused email signs in as it was, with no second try', async () => {
  const f = fakes([fail(409)]);
  const answer = signed({ email: 'a@b.in', token: 'tok' });
  assert.equal(await withEmail(answer, f.start, f.add), answer);
  assert.deepEqual(f.calls.tokens, ['tok']);
});

test('a lost answer or a busy API tries once more', async () => {
  for (const status of [0, 503]) {
    const ok = fakes([fail(status), { ok: true, data: withMail }]);
    const r = await withEmail(signed({ email: 'a@b.in', token: 'tok' }), ok.start, ok.add);
    assert.deepEqual(ok.calls.tokens, ['tok', 'tok']);
    assert.equal(r.ok && r.data.step === 'signedIn' && r.data.me.email, 'a@b.in');
    const twice = fakes([fail(status), fail(status)]);
    const answer = signed({ email: 'a@b.in', token: 'tok' });
    assert.equal(await withEmail(answer, twice.start, twice.add), answer);
    assert.equal(twice.calls.tokens.length, 2);
  }
});

test('no email to add: nothing started, nothing posted', async () => {
  const f = fakes([]);
  const answer = signed();
  assert.equal(await withEmail(answer, f.start, f.add), answer);
  const refused: Result<AuthStep> = { ok: false, status: 400, error: { error: 'x', message: 'x' } as never };
  assert.equal(await withEmail(refused, f.start, f.add), refused);
  assert.deepEqual(f.calls, { start: 0, tokens: [] });
});
