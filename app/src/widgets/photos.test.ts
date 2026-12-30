import assert from 'node:assert/strict';
import { test } from 'node:test';

import { getPhotos } from './photos.ts';

// A phone whose downloads finish when told to.
function phone() {
  const folder = new Set<string>();
  const temp = new Set<string>();
  const asked: string[] = [];
  let turn = 0;
  let finish: (ok: boolean) => void = () => {};
  const get = (wanted: string[]) => {
    const mine = ++turn;
    return getPhotos(wanted, {
      make: (p) =>
        new Promise<string | null>((resolve) => {
          asked.push(p);
          finish = (ok) => (ok ? (temp.add(p), resolve(p)) : resolve(null));
        }),
      put: (p) => void folder.add(p),
      drop: (f) => void temp.delete(f),
      still: () => mine === turn,
    });
  };
  const next = async (ok = true) => (finish(ok), new Promise((r) => setImmediate(r)));
  return { folder, temp, asked, get, next, signOut: () => (turn++, folder.clear()) };
}

test('each is put as it comes, one that fails is passed over, and no working copy is left', async () => {
  const p = phone();
  const done = p.get(['a', 'b', 'c']);
  await p.next();
  await p.next(false);
  await p.next();
  assert.equal(await done, true);
  assert.deepEqual([...p.folder], ['a', 'c']);
  assert.equal(p.temp.size, 0);
});

test('signed out during a download: nothing is written back, or asked for after it', async () => {
  const p = phone();
  const done = p.get(['a', 'b', 'c']);
  await p.next();
  p.signOut(); // b is on its way
  await p.next();
  await done;
  assert.equal(p.folder.size, 0);
  assert.equal(p.temp.size, 0);
  assert.deepEqual(p.asked, ['a', 'b']);
});
