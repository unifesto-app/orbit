import assert from 'node:assert/strict';
import { test } from 'node:test';

import { HTTP_REFUSED, type HostForm, hostChanges, NAME_TICK, pageSays } from './hostEdit.ts';

test('edit host sends only what changed, with the website made https', () => {
  const was: HostForm = { name: 'Pixel Lounge', about: 'Games ', website: 'https://pixel.in', city: 'Hyderabad', visibility: 'public' };
  assert.deepEqual(hostChanges(was, { ...was, about: 'Games' }), { changes: {}, why: undefined }); // trimmed, so unchanged
  assert.deepEqual(hostChanges(was, { ...was, name: ' Pixel ', about: '', website: 'pixel.co' }).changes, { name: 'Pixel', about: null, website: 'https://pixel.co' });
  assert.deepEqual(hostChanges(was, { ...was, website: '  ' }).changes, { website: null });
  assert.deepEqual(hostChanges(was, { ...was, website: 'http://pixel.in' }), { changes: {}, why: HTTP_REFUSED });
});

test('the venue page: a missing name or an http:// site is wrong; a verified venue’s new name warns of the tick', () => {
  const was: HostForm = { name: 'Respawn Zone', about: '', website: '', city: 'Hyderabad', visibility: 'public' };
  assert.deepEqual(pageSays(was, was, true), { changes: {}, wrong: null, says: null });
  assert.deepEqual(pageSays(was, { ...was, name: ' ' }, true).wrong, 'Give it a name.');
  assert.deepEqual(pageSays(was, { ...was, website: 'http://rz.in' }, false).says, HTTP_REFUSED);
  assert.deepEqual(pageSays(was, { ...was, name: 'Respawn' }, true), { changes: { name: 'Respawn' }, wrong: null, says: NAME_TICK });
  assert.equal(pageSays(was, { ...was, name: 'Respawn' }, false).says, null); // no tick to lose
  assert.deepEqual(pageSays(was, { ...was, about: 'PCs', website: 'rz.in' }, true).changes, { about: 'PCs', website: 'https://rz.in' });
});
