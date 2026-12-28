import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CLIP_WHY } from '@orbit/contract';

import { canLeave, HTTP_REFUSED, type HostForm, hostChanges, kindsFor, NAME_TICK, pageSays, SLUG_SHORT, slugWhy } from './hostEdit.ts';

const base = { slug: 'pixel-lounge', kind: 'company', clip: '' } as const;

test('edit host sends only what changed, with the website made https', () => {
  const was: HostForm = { name: 'Pixel Lounge', about: 'Games ', website: 'https://pixel.in', city: 'Hyderabad', visibility: 'public', ...base };
  assert.deepEqual(hostChanges(was, { ...was, about: 'Games' }), { changes: {}, why: undefined, linkWhy: undefined, clipWhy: undefined }); // trimmed, so unchanged
  assert.deepEqual(hostChanges(was, { ...was, name: ' Pixel ', about: '', website: 'pixel.co' }).changes, { name: 'Pixel', about: null, website: 'https://pixel.co' });
  assert.deepEqual(hostChanges(was, { ...was, website: '  ' }).changes, { website: null });
  assert.deepEqual(hostChanges(was, { ...was, website: 'http://pixel.in' }), { changes: {}, why: HTTP_REFUSED, linkWhy: undefined, clipWhy: undefined });
});

test('kind and link go only when changed; a link of the wrong shape is never sent', () => {
  const was: HostForm = { name: 'Pixel', about: '', website: '', city: 'Hyderabad', visibility: 'public', ...base };
  assert.deepEqual(hostChanges(was, { ...was, kind: 'jam-circle' }).changes, { kind: 'jam-circle' });
  assert.deepEqual(hostChanges(was, { ...was, slug: ' pixel-hq ' }).changes, { slug: 'pixel-hq' });
  assert.deepEqual(hostChanges(was, { ...was, slug: 'pixel-lounge ' }).changes, {}); // the same link
  for (const bad of ['pi', 'Pixel', 'pixel--hq', '-pixel', 'pixel-', 'pixel hq', 'a'.repeat(101)]) {
    const r = hostChanges(was, { ...was, slug: bad });
    assert.deepEqual(r.changes, {}, bad);
    assert.ok(r.linkWhy, bad);
  }
  assert.equal(slugWhy('pi'), SLUG_SHORT);
  assert.equal(slugWhy('pixel-hq-2'), undefined);
});

test('the clip goes as its plain link, on a performing kind alone; anything else is refused', () => {
  const clip = 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC';
  const was: HostForm = { name: 'Asha', about: '', website: '', city: 'Hyderabad', visibility: 'public', slug: 'asha', kind: 'performer', clip };
  assert.deepEqual(hostChanges(was, { ...was, clip: `${clip}?si=x` }).changes, {}); // the same clip
  assert.deepEqual(hostChanges({ ...was, clip: '' }, { ...was, clip: `${clip}?si=x` }).changes, { clip });
  assert.deepEqual(hostChanges(was, { ...was, clip: ' ' }).changes, { clip: null });
  const bad = hostChanges(was, { ...was, clip: 'https://example.com' });
  assert.deepEqual([bad.changes, bad.clipWhy], [{}, CLIP_WHY]);
  const off = hostChanges(was, { ...was, kind: 'company', clip: 'x' }); // its field is gone, so it neither goes nor blocks Save
  assert.deepEqual([off.changes, off.clipWhy], [{ kind: 'company' }, undefined]);
});

test('an event host picks any kind but Venue, unless it is one; the owner never sees Leave', () => {
  assert.ok(!kindsFor('company').includes('venue'));
  assert.ok(kindsFor('company').includes('college'));
  assert.ok(kindsFor('venue').includes('venue'));
  assert.equal(canLeave({ owner: true }), false);
  assert.equal(canLeave({ owner: false }), true);
});

test('the venue page: a missing name or an http:// site is wrong; a verified venue’s new name warns of the tick', () => {
  const was: HostForm = { name: 'Respawn Zone', about: '', website: '', city: 'Hyderabad', visibility: 'public', slug: 'respawn-zone', kind: 'venue', clip: '' };
  assert.deepEqual(pageSays(was, was, true), { changes: {}, wrong: null, says: null });
  assert.deepEqual(pageSays(was, { ...was, name: ' ' }, true).wrong, 'Give it a name.');
  assert.deepEqual(pageSays(was, { ...was, website: 'http://rz.in' }, false).says, HTTP_REFUSED);
  assert.deepEqual(pageSays(was, { ...was, name: 'Respawn' }, true), { changes: { name: 'Respawn' }, wrong: null, says: NAME_TICK });
  assert.equal(pageSays(was, { ...was, name: 'Respawn' }, false).says, null); // no tick to lose
  assert.deepEqual(pageSays(was, { ...was, about: 'PCs', website: 'rz.in' }, true).changes, { about: 'PCs', website: 'https://rz.in' });
});
