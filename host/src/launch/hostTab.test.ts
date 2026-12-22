import assert from 'node:assert/strict';
import { test } from 'node:test';

import { agreementWord, missing, newPill, teamRows } from './hostTab.ts';

test('team rows: you first, the owner safe, invites by who can do what', () => {
  const rows = teamRows(
    {
      members: [
        { id: 's1', userId: 'u2', name: 'Riya Shah', role: 'admin', owner: false },
        { id: 's0', userId: 'me', name: 'Asha', role: 'admin', owner: true },
        { id: 's3', userId: 'u3', name: null, role: 'crew', owner: false },
      ],
      invites: [
        { id: 'i1', contact: '+919848012345', accepted: false, acceptedBy: null, addedBy: 'me' },
        { id: 'i2', contact: 'a@b.in', accepted: true, acceptedBy: 'Kiran', addedBy: 'me' },
        { id: 'i3', contact: 'c@d.in', accepted: true, acceptedBy: null, addedBy: 'u2' },
      ],
    },
    'me',
  );
  assert.deepEqual(rows, [
    { id: 's0', label: 'You', value: 'Owner', acts: [] },
    { id: 's1', label: 'Riya Shah', value: 'Admin', acts: ['remove'] },
    { id: 'i1', label: '+91 98480 12345', value: 'Admin · invited', acts: ['withdraw'] },
    { id: 'i2', label: 'a@b.in', value: 'Accepted by Kiran', acts: ['confirm', 'withdraw'] },
    { id: 'i3', label: 'c@d.in', value: 'Accepted by someone', acts: ['withdraw'] },
  ]);
  // Another owner can't be removed.
  assert.deepEqual(teamRows({ members: [{ id: 's9', userId: 'u9', name: 'Owner', role: 'admin', owner: true }], invites: [] }, 'me')[0]!.acts, []);
});

test('finish your page lists the about while the host is on Orbit', () => {
  assert.deepEqual(missing({ about: null, status: 'live' }), ['about']);
  assert.deepEqual(missing({ about: '  ', status: 'paused' }), ['about']);
  assert.deepEqual(missing({ about: 'Stand-up nights', status: 'live' }), []);
  assert.deepEqual(missing({ about: null, status: 'archived' }), []);
});

test('agreement and new-count words', () => {
  assert.equal(agreementWord({ current: true, owner: false }), 'Signed');
  assert.equal(agreementWord({ current: false, owner: true }), 'Sign it');
  assert.equal(agreementWord({ current: false, owner: false }), 'Not signed');
  assert.equal(newPill(32), '+32');
  assert.equal(newPill(0), null);
});
