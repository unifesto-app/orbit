import assert from 'node:assert/strict';
import { test } from 'node:test';

import { addLabel, type Authed, blockLabel, cash, counter, span } from './counter.ts';

test('each counter call sends its method, path and body', async () => {
  const sent: unknown[][] = [];
  const authed = (async (...a: unknown[]) => (sent.push(a), { ok: true, data: null })) as Authed;
  const c = counter('h1', authed);
  await c.price({ stationId: 's1', hours: 2, count: 3 });
  await c.walkIn({ stationId: 's1', hours: 2, count: 3, pricePaise: 48600 });
  await c.freeOne({ stationId: 's1' });
  await c.block({ stationId: 's1', hours: 1, count: 1, why: 'Maintenance' });
  await c.admit('c1', { total: 4 });
  await c.release('c1');
  assert.deepEqual(sent, [
    ['GET', '/venues/h1/walk-ins/price?stationId=s1&hours=2&count=3'],
    ['POST', '/venues/h1/walk-ins', { stationId: 's1', hours: 2, count: 3, pricePaise: 48600 }],
    ['POST', '/venues/h1/walk-ins/free', { stationId: 's1' }],
    ['POST', '/venues/h1/blocks', { stationId: 's1', hours: 1, count: 1, why: 'Maintenance' }],
    ['POST', '/venues/h1/claims/c1/admit', { total: 4 }],
    ['POST', '/venues/h1/claims/c1/release'],
  ]);
});

test("the sheets' words: the time, the cash, the buttons", () => {
  assert.equal(span('6:30 PM', '8:30 PM'), '6:30 to 8:30 PM');
  assert.equal(span('11:00 AM', '1:00 PM'), '11:00 AM to 1:00 PM');
  assert.equal(cash(48600), '₹486 in cash');
  assert.equal(cash(123450), '₹1,234.50 in cash');
  assert.equal(addLabel(1), 'Add 1 walk-in');
  assert.equal(addLabel(3), 'Add 3 walk-ins');
  assert.equal(blockLabel(1, ['PC', 'PCs']), 'Block 1 PC');
  assert.equal(blockLabel(2, ['PC', 'PCs']), 'Block 2 PCs');
});
