import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Result } from '@orbit/mobile/api';

import { type Deps, makeOpenFile, type Task } from './download.ts';

const DIR = 'file:///cache/downloads/';

// A phone's file system in a Map. `answer` is what the next download gets: a status and body, or 'hang' (only a cancel
// ends it, as a stalled download, and on Android what came stays as a part).
function phone(answer: { status: number; body: string } | 'hang', file?: Deps['file']) {
  const files = new Map<string, string>();
  const shared: string[] = [];
  const deps: Deps = {
    cache: 'file:///cache/',
    download(_url, uri): Task {
      let cancel = () => {};
      const run = () =>
        answer === 'hang'
          ? new Promise<undefined>((done) => {
              files.set(uri, '%PDF-half');
              cancel = () => done(undefined);
            })
          : Promise.resolve(files.set(uri, answer.body)).then(() => ({ status: answer.status }));
      return { run, cancel: async () => cancel() };
    },
    read: async (uri) => files.get(uri) ?? '',
    remove: async (uri) => void files.delete(uri),
    mkdir: async () => {},
    move: async (from, to) => {
      files.set(to, files.get(from)!);
      files.delete(from);
    },
    share: async (uri) => void shared.push(uri),
    file: file ?? (async (path, save) => save(`https://api.test${path}`, { authorization: 'Bearer t' })),
    now: () => 1,
    limitMs: 10,
  };
  return { files, shared, deps, openFile: makeOpenFile(deps) };
}

test('a 200 is kept as the given name and shared', async () => {
  const p = phone({ status: 200, body: '%PDF' });
  assert.deepEqual(await p.openFile('/me/papers/1/pdf', 'paper.pdf'), { ok: true, data: null });
  assert.deepEqual([...p.files], [[`${DIR}paper.pdf`, '%PDF']]);
  assert.deepEqual(p.shared, [`${DIR}paper.pdf`]);
});

test('a refusal answers the API’s own words from the body, and the part goes', async () => {
  const p = phone({ status: 403, body: JSON.stringify({ error: 'forbidden', message: 'Not yours.' }) });
  assert.deepEqual(await p.openFile('/me/papers/1/pdf', 'paper.pdf'), { ok: false, status: 403, error: { error: 'forbidden', message: 'Not yours.' } });
  assert.equal(p.files.size, 0);
  assert.equal(p.shared.length, 0);
  const html = phone({ status: 502, body: '<html>Bad gateway</html>' });
  const r = await html.openFile('/me/papers/1/pdf', 'paper.pdf');
  assert.ok(!r.ok && r.status === 502 && r.error.error === 'server');
  assert.equal(html.files.size, 0);
});

test('a download cut off at the limit answers offline and leaves nothing', async () => {
  const p = phone('hang');
  const r = await p.openFile('/me/papers/1/pdf', 'paper.pdf');
  assert.ok(!r.ok && r.status === 0 && r.error.error === 'offline');
  assert.equal(p.files.size, 0);
});

test('a 200 that lands after a sign-out is not kept', async () => {
  const signedOut = async <T,>(path: string, save: (url: string, h: Record<string, string>) => Promise<Result<T>>): Promise<Result<T>> => {
    await save(`https://api.test${path}`, {}); // the body came…
    return { ok: false, status: 401, error: { error: 'signedOut', message: 'You’re signed out.' } }; // …for the last account
  };
  const p = phone({ status: 200, body: '%PDF' }, signedOut);
  const r = await p.openFile('/me/papers/1/pdf', 'paper.pdf');
  assert.ok(!r.ok && r.error.error === 'signedOut');
  assert.equal(p.files.size, 0);
  assert.equal(p.shared.length, 0);
});

test('two downloads go one after the other, so a second of the same name never replaces the file being shared', async () => {
  let release!: () => void;
  const gate = new Promise<void>((done) => (release = done));
  const calls: string[] = [];
  const p = phone({ status: 200, body: '%PDF' }, async (path, save) => {
    calls.push(`${path} after ${p.shared.length} shared`);
    if (path === '/a') await gate;
    return save(`https://api.test${path}`, { authorization: 'Bearer t' });
  });
  const a = p.openFile('/a', 'resume.pdf');
  const b = p.openFile('/b', 'resume.pdf');
  await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(calls, ['/a after 0 shared']); // b waits for a
  release();
  assert.deepEqual([await a, await b], [{ ok: true, data: null }, { ok: true, data: null }]);
  assert.deepEqual(calls, ['/a after 0 shared', '/b after 1 shared']);
});

test('a failed move leaves no part behind', async () => {
  const p = phone({ status: 200, body: '%PDF' });
  const move = async () => {
    throw new Error('disk full');
  };
  const q = makeOpenFile({ ...p.deps, move });
  const r = await q('/me/papers/1/pdf', 'paper.pdf');
  assert.ok(!r.ok && r.error.error === 'server');
  assert.equal(p.files.size, 0);
  assert.equal(p.shared.length, 0);
});

test('only a fixed, plain PDF name is written', async () => {
  const p = phone({ status: 200, body: '%PDF' });
  for (const name of ['../x.pdf', 'a/b.pdf', 'paper', '']) assert.equal((await p.openFile('/x', name)).ok, false, name);
  assert.equal(p.files.size, 0);
});
