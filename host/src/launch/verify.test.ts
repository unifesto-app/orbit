import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HostVerification } from '@orbit/contract';
import { asOf, type Got, nothing, settle } from '@orbit/mobile/load';

import { ARM_WAIT } from './cancel.ts';
import { needRows, sheetButton, standing, statusHint, strayTap } from './verify.ts';

test('only what’s missing, each opening the editor', () => {
  assert.deepEqual(needRows(['logo', 'about'], 'live', false), {
    rows: [
      { need: 'logo', label: 'Logo', value: 'Add', go: 'editor' },
      { need: 'about', label: 'What you do', value: 'Add', go: 'editor' },
    ],
    note: null,
  });
  assert.deepEqual(needRows(['public'], 'live', true).rows, [{ need: 'public', label: 'Public page', value: 'Turn on', go: 'editor' }]);
});

test('not live: the owner’s move, or who can make it', () => {
  const live = (status: 'paused' | 'archived' | 'suspended', owner: boolean) => {
    const { rows, note } = needRows(['live'], status, owner);
    return [rows[0]!.value, rows[0]!.go, note];
  };
  assert.deepEqual(live('paused', true), ['Resume', 'status', null]);
  assert.deepEqual(live('archived', true), ['Restore', 'status', null]);
  assert.deepEqual(live('paused', false), ['Paused', null, 'Only the owner can resume this host.']);
  assert.deepEqual(live('archived', false), ['Archived', null, 'Only the owner can restore this host.']);
  assert.match(live('suspended', true)[2]!, /^Orbit suspended this host/);
  // An archived host's editor is closed (409 hostClosed), so its rows open nothing till it's restored.
  assert.equal(needRows(['logo', 'live'], 'archived', true).rows[0]!.go, null);
});

test('a write’s answer holds till a later read, and through a reload that failed', () => {
  const v = (state: HostVerification['state']): HostVerification => ({ state, at: null, link: null, reason: null, missing: [] });
  const wrote = { at: 2000, v: v('asked') };
  const read = settle<HostVerification>(nothing as Got<HostVerification>, 'h', { ok: true, data: v('none') }, new Date(1000));
  const failed = settle<HostVerification>(read, 'h', { ok: false, status: 0, error: { error: 'offline', message: '' } }, new Date(3000));
  const later = settle<HostVerification>(read, 'h', { ok: true, data: v('verified') }, new Date(3000));
  const now = (g: Got<HostVerification>) => standing(wrote, asOf(g, 'h'), g.good?.data)?.state;
  assert.equal(now(read), 'asked');
  assert.equal(now(failed), 'asked');
  assert.equal(now(later), 'verified');
  assert.equal(standing(null, asOf(read, 'h'), read.good?.data)?.state, 'none'); // nothing written
  assert.equal(standing(null, new Date(1000), undefined), undefined); // an older API: no row
});

test('the sheet’s button, by where the host stands', () => {
  const b = (...a: Parameters<typeof sheetButton>) => [sheetButton(...a).done, sheetButton(...a).does];
  assert.deepEqual(b('none', false, false), ['Ask Orbit', 'ask']);
  assert.deepEqual(b('declined', false, false), ['Ask again', 'ask']);
  assert.equal(b('none', true, false)[0], null);
  assert.equal(b('declined', true, false)[0], null);
  assert.deepEqual(b('asked', false, false), ['Withdraw', 'withdraw']);
  assert.deepEqual(b('asked', false, true), ['Tap again to withdraw', 'withdraw']);
  assert.deepEqual(b('verified', false, false), ['Close', 'close']);
});

test('a tap just after a withdraw doesn’t ask again', () => {
  assert.equal(strayTap(null, 5000), false);
  assert.equal(strayTap(5000, 5000 + ARM_WAIT - 1), true);
  assert.equal(strayTap(5000, 5000 + ARM_WAIT), false);
});

test('the Status row’s hint names its button', () => {
  assert.equal(statusHint('paused'), 'Use Resume on the Status row');
  assert.equal(statusHint('archived'), 'Use Restore on the Status row');
});
