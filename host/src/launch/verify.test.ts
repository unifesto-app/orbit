import assert from 'node:assert/strict';
import { test } from 'node:test';

import { needRows, sinceLabel, withdrawLabel } from './verify.ts';

test('since when, by the India day', () => {
  assert.equal(sinceLabel('2026-12-30T10:50:00Z'), 'Wed 30 Dec 2026');
  assert.equal(sinceLabel('2026-12-31T19:00:00Z'), 'Fri 1 Jan 2027'); // past midnight in India
});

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

test('Withdraw takes two taps', () => {
  assert.equal(withdrawLabel(false), 'Withdraw');
  assert.equal(withdrawLabel(true), 'Tap again to withdraw');
});
