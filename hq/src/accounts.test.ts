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
  feesSet,
  feesWrite,
  masked,
  planChanged,
  planMeaning,
  PLANS,
  planTag,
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

test('fees: a plan set here holds while the row read is what it was set from, and ends by itself', () => {
  const raw = { id: ID, name: 'The Daily Grind', plan: '3+2' as const, feeIncluded: false };
  const set = { [ID]: feesSet(raw, { plan: '5+0', feeIncluded: false }) };
  const shown = withSet(raw, set);
  assert.deepEqual(shown, { ...raw, plan: '5+0' });
  // Search, then clear: PagedList shows the unsearched list again with no read, the same raw row. The change holds, so
  // flipping only the buyer fee sends 5+0, never the old 3+2.
  assert.deepEqual(withSet(raw, set), shown);
  // A read that has the change, or anyone's newer one, is the truth: the set ends.
  assert.deepEqual(withSet({ ...raw, plan: '5+0' as const }, set), { ...raw, plan: '5+0' });
  assert.deepEqual(withSet({ ...raw, feeIncluded: true }, set), { ...raw, feeIncluded: true });
  // A second save from the same raw row (the sheet opened on the shown one) still keys on the raw row.
  const again = { [ID]: feesSet(raw, { plan: '5+0', feeIncluded: true }) };
  assert.deepEqual(again[ID]!.from, { plan: '3+2', feeIncluded: false });
  assert.deepEqual(withSet(raw, again), { ...raw, plan: '5+0', feeIncluded: true });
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
