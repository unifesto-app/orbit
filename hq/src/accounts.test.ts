import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FeePlan, type StaffPayoutAccount } from '@orbit/contract';

import {
  accountChips,
  accountLines,
  accountRow,
  accountsIn,
  checkAfter,
  checked,
  checkWrite,
  feesPath,
  feesRow,
  feesWrite,
  masked,
  planChanged,
  planMeaning,
  PLANS,
  planTag,
  setFromRead,
  swapped,
  verdicts,
  withSet,
} from './accounts.ts';

const ID = '7d3f1c2a-0b4e-4c6d-9a8b-1e2f3a4b5c6d';
const NUMBER = '50200012345678';
const bank: StaffPayoutAccount = {
  hostId: ID, hostName: 'Bean Counter Café', kind: 'bank', holder: 'Bean Counter LLP', accountNumber: NUMBER, ifsc: 'HDFC0001234', upi: null,
  bankName: 'HDFC Bank', state: 'checking', reason: null, checkedByName: null, checkedAt: null, updatedAt: '2026-12-23T05:32:00.000Z',
};
const upi: StaffPayoutAccount = { ...bank, hostId: 'b'.repeat(8) + '-0000-4000-8000-' + '0'.repeat(12), kind: 'upi', accountNumber: null, ifsc: null, upi: 'sameer@okhdfc', state: 'verified' };
const err = (error: string) => ({ ok: false as const, error: { error, message: 'm' } });

test('the full number shows only in the sheet: the row masks it, the sheet has it whole', () => {
  assert.equal(masked(NUMBER), '••••5678');
  assert.equal(masked(null), '••••');
  const row = accountRow(bank, Date.parse('2026-12-23T08:00:00Z'));
  assert.ok(!JSON.stringify(row).includes(NUMBER));
  assert.ok(!JSON.stringify(row).includes('HDFC0001234'));
  assert.equal(row.sub, 'Bean Counter LLP · HDFC Bank ••••5678 · changed 11:02');
  assert.deepEqual(row.tag, { text: 'To check', tone: 'act' });
  const u = accountRow(upi);
  assert.equal(u.sub, 'Bean Counter LLP · UPI');
  assert.ok(!JSON.stringify(u).includes('sameer@okhdfc'));
  assert.deepEqual(
    accountLines(bank).map((l) => l.value),
    ['Bean Counter LLP', NUMBER, 'HDFC0001234', 'HDFC Bank'],
  );
  assert.deepEqual(accountLines(upi).map((l) => l.value), ['Bean Counter LLP', 'sameer@okhdfc']);
});

test('chips: To check with its count, then Verified and Rejected; filtered from the one read', () => {
  const all = [bank, upi, { ...bank, hostId: 'x', state: 'rejected' as const }];
  assert.deepEqual(accountChips(all), [
    { key: 'checking', label: 'To check', count: 1 },
    { key: 'verified', label: 'Verified' },
    { key: 'rejected', label: 'Rejected' },
  ]);
  assert.deepEqual(accountsIn(all, 'verified'), [upi]);
});

test('Verify unless verified, Reject unless rejected, Reject first', () => {
  assert.deepEqual(verdicts({ state: 'checking' }), ['reject', 'verify']);
  assert.deepEqual(verdicts({ state: 'verified' }), ['reject']);
  assert.deepEqual(verdicts({ state: 'rejected' }), ['verify']);
});

test('verify and reject send the reason and seen = the updatedAt the sheet showed', () => {
  assert.deepEqual(checkWrite(bank, 'verify', 'Matches the cheque'), {
    method: 'POST',
    path: `/galaxy/money/payout-accounts/${ID}/verify`,
    body: { reason: 'Matches the cheque', seen: '2026-12-23T05:32:00.000Z' },
  });
  assert.equal(checkWrite(bank, 'reject', 'Name differs')!.path, `/galaxy/money/payout-accounts/${ID}/reject`);
  assert.equal(checkWrite({ ...bank, hostId: '../x' }, 'verify', 'abc'), null);
});

test('answers: ok done, already done and read again, changed or gone read again, the rest stay', () => {
  assert.equal(checkAfter({ ok: true }), 'done');
  assert.equal(checkAfter(err('already')), 'already');
  assert.equal(checkAfter(err('changed')), 'reread');
  assert.equal(checkAfter(err('notFound')), 'reread');
  for (const e of ['server', 'invalid', 'network', 'ownHost']) assert.equal(checkAfter(err(e)), 'stay');
});

test('a checked row, as the API leaves it', () => {
  const v = checked({ ...bank, state: 'rejected', reason: 'old' }, 'verify', 'ok now', 'Asha', '2026-12-23T06:00:00.000Z');
  assert.equal(v.state, 'verified');
  assert.equal(v.reason, null);
  assert.equal(v.updatedAt, bank.updatedAt);
  assert.equal(v.checkedByName, 'Asha');
  assert.equal(checked(bank, 'reject', 'Name differs', null, 'x').reason, 'Name differs');
});

test('fees: only the contract plans, each with its real rates', () => {
  assert.deepEqual(PLANS, FeePlan.options);
  assert.deepEqual(PLANS, ['3+2', '5+0']);
  assert.equal(planTag('3+2'), '3% + 2%');
  assert.equal(planTag('5+0'), '5% + 0%');
  assert.equal(planMeaning('3+2', false), '3% on top, 2% from the host');
  assert.equal(planMeaning('3+2', true), '3% in the price, 2% from the host');
  assert.equal(planMeaning('5+0', false), '5% on top, nothing from the host');
  assert.equal(planMeaning('5+0', true), '5% in the price, nothing from the host');
});

test('fees: the path, the row and the body exactly as Galaxy', () => {
  assert.equal(feesPath('', 1), '/galaxy/money/fees?q=&page=1');
  assert.equal(feesPath('Bean & Co', 2), '/galaxy/money/fees?q=Bean%20%26%20Co&page=2');
  const h = { id: ID, name: 'The Daily Grind', plan: '3+2' as const, feeIncluded: false };
  assert.deepEqual(feesRow(h), { face: 'TG', title: 'The Daily Grind', sub: 'Buyer fee on top', tag: { text: '3% + 2%' } });
  assert.equal(feesRow({ ...h, feeIncluded: true }).sub, 'Buyer fee in the price');
  assert.deepEqual(feesWrite(ID, { plan: '5+0', feeIncluded: true }, 'Asked by host'), {
    method: 'PUT',
    path: `/galaxy/money/fees/${ID}`,
    body: { plan: '5+0', feeIncluded: true, reason: 'Asked by host' },
  });
  assert.equal(feesWrite('nope', { plan: '5+0', feeIncluded: true }, 'abc'), null);
  assert.equal(withSet(h, {}), h);
});

test('fees: a plan set here holds over rows read before it, and a row read after it is the truth', () => {
  const row = (plan: '3+2' | '5+0', feeIncluded: boolean, readAt: number) => ({ id: ID, name: 'The Daily Grind', plan, feeIncluded, readAt });
  // Search, then clear: PagedList shows the kept list again with no read. The save holds, so flipping only the buyer
  // fee sends 5+0, never the old 3+2.
  const kept = row('3+2', false, 1);
  const set = { [ID]: { at: 2, to: { plan: '5+0' as const, feeIncluded: false } } };
  const shown = withSet(kept, set);
  assert.deepEqual(shown, { ...kept, plan: '5+0' });
  assert.deepEqual(withSet(kept, set), shown);
  assert.deepEqual(withSet(kept, {}), kept);
  // Path A: save 5+0 (at 2), a search reads 5+0 (3), save "in the price" from it (4), clear the box: the kept row (1)
  // shows the API's 5+0 in the price.
  const found = row('5+0', false, 3);
  assert.deepEqual(withSet(found, set), found);
  const set2 = { [ID]: { at: 4, to: { plan: '5+0' as const, feeIncluded: true } } };
  assert.deepEqual(withSet(kept, set2), { ...kept, plan: '5+0', feeIncluded: true });
  // Path B: I save 5+0 (2), a colleague puts 3+2 back, a pull (5) reads 3+2: the truth, though it equals the old row.
  assert.deepEqual(withSet(row('3+2', false, 5), set), row('3+2', false, 5));
  // L2: save 5+0 (2), a search reads 3+2 put back by a colleague (6): the kept row (1) shows 3+2, not my old save.
  const after = setFromRead(set, [row('3+2', false, 6)], 6);
  assert.deepEqual(after[ID], { at: 6, to: { plan: '3+2', feeIncluded: false } });
  assert.deepEqual(withSet(kept, after), kept);
  // A read that began before the save, or has none of its rows, leaves the set as it is.
  assert.equal(setFromRead(set, [row('3+2', false, 1)], 1), set);
  assert.equal(setFromRead(set, [{ ...row('3+2', false, 6), id: 'other' }], 6), set);
  // Change plan is ready only once something differs from what's shown.
  assert.equal(planChanged(shown, { plan: '5+0', feeIncluded: false }), false);
  assert.equal(planChanged(shown, { plan: '3+2', feeIncluded: false }), true);
  assert.equal(planChanged(shown, { plan: '5+0', feeIncluded: true }), true);
});

test('the open sheet says so once a read swapped the account under it', () => {
  assert.equal(swapped(bank.updatedAt, bank), false);
  assert.equal(swapped(bank.updatedAt, checked(bank, 'verify', 'ok', 'Asha', '2026-12-23T09:00:00.000Z')), false);
  assert.equal(swapped(bank.updatedAt, { ...bank, accountNumber: '99990000', updatedAt: '2026-12-23T06:00:00.000Z' }), true);
});
