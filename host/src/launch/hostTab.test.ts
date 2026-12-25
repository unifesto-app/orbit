import assert from 'node:assert/strict';
import { test } from 'node:test';

import { agreementWord, missing, moveWord, newPill, statusCall, teamCall, teamRows } from './hostTab.ts';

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

test('team rows for an Admin who isn\'t the owner, and for someone not on the team', () => {
  const team = {
    members: [
      { id: 's0', userId: 'u0', name: 'Asha', role: 'admin' as const, owner: true },
      { id: 's1', userId: 'me', name: 'Me', role: 'admin' as const, owner: false },
      { id: 's2', userId: 'u2', name: 'Riya Shah', role: 'admin' as const, owner: false },
    ],
    invites: [{ id: 'i1', contact: 'a@b.in', accepted: true, acceptedBy: 'Kiran', addedBy: 'u0' }],
  };
  assert.deepEqual(teamRows(team, 'me'), [
    { id: 's1', label: 'You', value: 'Admin', acts: [] },
    { id: 's0', label: 'Asha', value: 'Owner', acts: [] },
    { id: 's2', label: 'Riya Shah', value: 'Admin', acts: ['remove'] },
    { id: 'i1', label: 'a@b.in', value: 'Accepted by Kiran', acts: ['withdraw'] }, // only its sender confirms
  ]);
  assert.deepEqual(
    teamRows(team, 'stranger').map((r) => r.label),
    ['Asha', 'Me', 'Riya Shah', 'a@b.in'],
  ); // no You row
});

test('each act and move goes to its route', () => {
  assert.deepEqual(teamCall('h1', 'remove', 's2'), { method: 'DELETE', path: '/hosts/h1/team/s2' });
  assert.deepEqual(teamCall('h1', 'withdraw', 'i1'), { method: 'DELETE', path: '/hosts/h1/team/i1?withdraw=1' });
  assert.deepEqual(teamCall('h1', 'confirm', 'i1'), { method: 'POST', path: '/hosts/h1/team/i1/confirm' });
  assert.deepEqual(teamCall('h1', 'add', '', ' a@b.in '), { method: 'POST', path: '/hosts/h1/team', body: { to: 'a@b.in' } });
  assert.deepEqual(statusCall('h1', 'archive'), { method: 'POST', path: '/hosts/h1/archive' });
  assert.equal(moveWord('Pause host'), 'Pause');
});
