import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { InviteState, MyStaffInvite } from '@orbit/contract';

import { afterFail, isPaperId, shortDay, stepOf } from './onboarding.ts';

type P = MyStaffInvite['papers'][number];
const invite = (state: InviteState, papers: P[] = []): MyStaffInvite => ({ id: 'i', state, roles: ['Support'], invitedBy: 'Asha', expiresAt: '2026-12-21T00:00:00Z', papers });
const open = (id: string | null): P => ({ id, title: `Paper ${id}`, signedAt: null });
const done = (id: string): P => ({ id, title: `Paper ${id}`, signedAt: '2026-12-07T10:00:00Z' });

test('an invite to accept', () => {
  assert.deepEqual(stepOf(invite('invited', [open(null), open(null)])), { at: 'accept' });
});

test('papers to sign: the next is the first unsigned, past the signed ones', () => {
  assert.deepEqual(stepOf(invite('accepted', [done('a'), open('b'), open('c')])), { at: 'sign', signed: 1, total: 3, next: 'b' });
  assert.deepEqual(stepOf(invite('accepted', [open('a'), done('b')])), { at: 'sign', signed: 1, total: 2, next: 'a' });
});

test('all signed: a wait, also while /me catches up and when the last was signed as it was read', () => {
  const all = [done('a'), done('b')];
  assert.deepEqual(stepOf(invite('waiting', all)), { at: 'waiting', signed: 2, total: 2 });
  assert.deepEqual(stepOf(invite('active', all)), { at: 'waiting', signed: 2, total: 2 }); // /me read just before access started
  assert.deepEqual(stepOf(invite('accepted', all)), { at: 'waiting', signed: 2, total: 2 });
});

test('No access: no invite, or one that ended, lapsed, was withdrawn, declined or deleted', () => {
  assert.deepEqual(stepOf(null), { at: 'noAccess' });
  for (const s of ['lapsed', 'ended', 'withdrawn', 'declined', 'deleted'] as const) assert.deepEqual(stepOf(invite(s, [open('a')])), { at: 'noAccess' }, s);
});

const fail = (status: number, error: string) => ({ status, error: { error, message: `${error}!` } });

test('a wrong, expired or spent code clears for the next, with the API’s word', () => {
  assert.deepEqual(afterFail(fail(400, 'wrongCode')), { do: 'retry', say: 'wrongCode!' });
  assert.deepEqual(afterFail(fail(400, 'codeExpired')), { do: 'retry', say: 'codeExpired!' });
  assert.deepEqual(afterFail(fail(429, 'tooMany')), { do: 'retry', say: 'tooMany!' });
});

test('a retry after a lost answer that comes back signed counts as signed', () => {
  assert.deepEqual(afterFail(fail(409, 'signed')), { do: 'signed' });
});

test('a paper that changed or went goes back to the invite, which lists the new one', () => {
  for (const [status, e] of [[409, 'newer'], [409, 'notOpen'], [404, 'notFound']] as const) assert.equal(afterFail(fail(status, e)).do, 'back', e);
});

test('offline, the API down or anything else keeps the name and code: just say it', () => {
  for (const [status, e] of [[0, 'offline'], [503, 'tryLater'], [429, 'tooSoon'], [503, 'paused'], [400, 'notSent'], [400, 'invalid'], [409, 'leaving']] as const)
    assert.deepEqual(afterFail(fail(status, e)), { do: 'say', say: `${e}!` }, e);
});

test('a day in India', () => {
  assert.equal(shortDay('2026-12-21T00:00:00Z'), '21 Dec');
  assert.equal(shortDay('2026-12-20T19:00:00Z'), '21 Dec'); // 00:30 the next day in India
});

test('only a paper id reaches the API path', () => {
  assert.ok(isPaperId('0b3f6c2e-4a1d-4e8b-9c7a-1f2e3d4c5b6a'));
  for (const id of ['', 'x', '../staff-invite/0b3f6c2e-4a1d-4e8b-9c7a-1f2e3d4c5b6a/accept', '0b3f6c2e-4a1d-4e8b-9c7a-1f2e3d4c5b6a/code', ['a'], undefined]) assert.equal(isPaperId(id), false, String(id));
});
