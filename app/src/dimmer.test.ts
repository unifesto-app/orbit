import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dimmer } from './dimmer.ts';

// A phone at 0.3, each step taking a moment.
function phone() {
  const p = { level: 0.3, seen: [] as number[] };
  const step = () => new Promise((r) => setTimeout(r, 1));
  const set = async (n: number) => {
    await step();
    p.level = n;
    p.seen.push(n);
  };
  return { p, bright: dimmer({ read: async () => (await step(), p.level), full: () => set(1), back: set }) };
}

test('full while a ticket shows, then exactly what it was', async () => {
  const { p, bright } = phone();
  await bright(true);
  assert.equal(p.level, 1);
  await bright(false);
  assert.equal(p.level, 0.3);
});

test('left while the brightness was still being read: never turned up', async () => {
  const { p, bright } = phone();
  const on = bright(true);
  await Promise.resolve(); // the read is out
  await Promise.all([on, bright(false)]);
  assert.deepEqual(p.seen, []);
});

test('a quick on, off, on, off still goes back to the first brightness', async () => {
  const { p, bright } = phone();
  await bright(true);
  await Promise.all([bright(false), bright(true)]);
  assert.equal(p.level, 1);
  await bright(false);
  assert.equal(p.level, 0.3);
});

test('one ticket over another keeps it bright, and a failure never throws', async () => {
  const { p, bright } = phone();
  await Promise.all([bright(true), bright(true), bright(false)]);
  assert.equal(p.level, 1);
  const broken = dimmer({ read: () => Promise.reject(new Error('no')), full: async () => {}, back: async () => {} });
  await broken(true);
  await broken(false);
});
