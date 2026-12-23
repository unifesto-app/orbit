import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bankBody, bankCheck, onPrice, paiseFrom, payoutAsk, planName, rupees, twoPart } from './money.ts';

test("the owner's ₹1,200: 3% + 2% → buyer ₹1,236, host ₹1,176; 5% + 0% → buyer ₹1,260, host ₹1,200; Orbit ₹60 either way", () => {
  const a = twoPart(120000, '3+2', false);
  const b = twoPart(120000, '5+0', false);
  assert.deepEqual(a, { buyerPays: 123600, fee: 3600, included: 0, commission: 2400, refunded: 0, earnings: 117600 });
  assert.deepEqual(b, { buyerPays: 126000, fee: 6000, included: 0, commission: 0, refunded: 0, earnings: 120000 });
  assert.deepEqual([a.fee + a.commission, b.fee + b.commission], [6000, 6000]);
});

test("an included fee: carved out of the price (× b ÷ (1 + b)), commission on what's left, and a refund still costs the fee", () => {
  assert.deepEqual(twoPart(120000, '3+2', true), { buyerPays: 120000, fee: 3495, included: 3495, commission: 2330, refunded: 0, earnings: 114175 }); // 2% of ₹1,165.05
  assert.deepEqual(twoPart(120000, '5+0', true), { buyerPays: 120000, fee: 5714, included: 5714, commission: 0, refunded: 0, earnings: 114286 });
  assert.deepEqual(twoPart(120000, '3+2', true, true), { buyerPays: 120000, fee: 3495, included: 3495, commission: 0, refunded: 120000, earnings: -3495 });
  assert.equal(twoPart(120000, '3+2', false, true).earnings, 0); // with the fee on top, the buyer bore it
});

test('amounts round half up to the paisa', () => {
  assert.equal(twoPart(125, '3+2', false).commission, 3); // 2.5 paise
  assert.equal(twoPart(50, '3+2', false).fee, 2); // 1.5 paise
});

test('a bank account: a name, 9 to 18 digits typed twice alike, and an IFSC that names the bank', () => {
  const f = { holder: ' Respawn Gaming LLP ', account: '0024 0156 5678', again: '002401565678', ifsc: 'icic0000024' };
  assert.deepEqual(bankCheck(f, 'bank'), {
    why: null,
    ok: true,
    bank: 'ICICI Bank',
    to: 'ICICI ••5678',
    body: { holder: 'Respawn Gaming LLP', account: '002401565678', ifsc: 'ICIC0000024' },
  });
  const why = (g: Partial<typeof f>) => bankCheck({ ...f, ...g }, 'bank');
  // Number again must match; while it's still being typed, nothing's wrong yet.
  assert.deepEqual([why({ again: '002401565679' }).why, why({ again: '002401565679' }).ok], ['The two account numbers don’t match.', false]);
  assert.deepEqual([why({ again: '0024015' }).why, why({ again: '0024015' }).ok], [null, false]);
  assert.equal(why({ again: '0024015656781' }).why, 'The two account numbers don’t match.');
  assert.equal(why({ holder: '' }).why, 'Add the name the bank has.');
  assert.equal(why({ account: '12345678', again: '' }).why, 'An account number is 9 to 18 digits.'); // 8, with an IFSC typed
  assert.equal(why({ account: '1234567890123456789', again: '1234567890123456789' }).why, 'An account number is 9 to 18 digits.'); // 19
  assert.equal(why({ account: '123456789012345678', again: '123456789012345678' }).ok, true); // 18
  assert.equal(why({ ifsc: 'HDFC1001234' }).why, 'An IFSC is 11 characters, like HDFC0001234.'); // the 5th isn't 0
  assert.deepEqual([why({ ifsc: 'HDFC00' }).why, why({ ifsc: 'HDFC00' }).bank], [null, null]); // on its way
  assert.equal(why({ ifsc: 'SBIN0001234' }).to, 'State Bank of India ••5678');
  assert.equal(why({ ifsc: 'ABCD0001234' }).bank, 'Your bank');
  assert.deepEqual(bankCheck({}, 'bank'), { why: null, ok: false, bank: null, to: 'Your bank ••', body: { holder: '', account: '', ifsc: '' } });
});

test("a UPI ID reads like name@bank; the holder is the host's unless typed; the bank's fields stay out", () => {
  const f = { holder: '', account: '002401565678', upi: ' respawnzone@okicici ' };
  assert.deepEqual(bankCheck(f, 'upi'), { why: null, ok: true, bank: null, to: 'UPI · okicici', body: { upi: 'respawnzone@okicici' } });
  assert.deepEqual(bankCheck({ ...f, holder: 'Respawn Zone' }, 'upi').body, { holder: 'Respawn Zone', upi: 'respawnzone@okicici' });
  assert.equal((bankCheck({ upi: 'venue@s2b' }, 'upi') as { to: string }).to, 'UPI · s2b'); // handles with digits
  assert.deepEqual([bankCheck({ upi: 'respawnzone' }, 'upi').why, bankCheck({ upi: 'respawnzone' }, 'upi').ok], [null, false]); // no @ yet
  assert.equal(bankCheck({ upi: 'respawnzone@' }, 'upi').why, 'A UPI ID reads like name@bank.');
  assert.deepEqual([bankCheck({ ...f, holder: 'R' }, 'upi').why, bankCheck({ ...f, holder: 'R' }, 'upi').ok], ['Add the name the bank has.', false]);
});

test('a payout ask: all that’s ready, or a part to the paisa, never more; what stays ready adds back to it', () => {
  assert.deepEqual(payoutAsk(1824000, null), { amount: 1824000, ok: true, left: 0 });
  assert.deepEqual(payoutAsk(1824000, rupees(1824000).replace('₹', '')), { amount: 1824000, ok: true, left: 0 }); // Change starts at all of it
  assert.deepEqual(payoutAsk(1824000, '12,000.50'), { amount: 1200050, ok: true, left: 623950 });
  assert.deepEqual(payoutAsk(1824000, '18,240.01'), { amount: 1824001, ok: false, left: 0 });
  assert.deepEqual(payoutAsk(1824000, '0'), { amount: 0, ok: false, left: 1824000 });
  assert.deepEqual(payoutAsk(1824000, '12.345'), { amount: 0, ok: false, left: 1824000 });
  assert.deepEqual(payoutAsk(0, null), { amount: 0, ok: false, left: 0 });
  for (const t of ['1', '99.99', '1,00,000.10', '1000.29', '18240'])
    for (const available of [1824000, 10000000]) {
      const a = payoutAsk(available, t);
      if (a.ok) assert.equal(a.amount + a.left, available, t);
    }
  assert.equal(payoutAsk(10000000, '1000.29').amount, 100029); // no float drift
});

test('money reads ₹0, ₹11,063 or ₹49.50; plans read 3% + 2% or 5% + 0%', () => {
  assert.deepEqual([rupees(0), rupees(1106300), rupees(4950)], ['₹0', '₹11,063', '₹49.50']);
  assert.deepEqual([planName('3+2'), planName('5+0')], ['3% + 2%', '5% + 0%']);
});

test('the ₹162 hour on each plan: 3% + 2% → players ₹166.86, you ₹158.76; 5% + 0% → ₹170.10 and ₹162', () => {
  const a = onPrice(16200, '3+2', false);
  const b = onPrice(16200, '5+0', false);
  assert.deepEqual([a.pays, a.gets, b.pays, b.gets], [16686, 15876, 17010, 16200]);
  assert.deepEqual([a.pays, a.gets, b.pays, b.gets].map(rupees), ['₹166.86', '₹158.76', '₹170.10', '₹162']);
  assert.deepEqual([a.paysSum, a.getsSum], ['₹162 + ₹4.86 buyer fee, 3%', '₹162 − ₹3.24 commission, 2%']);
  assert.deepEqual([b.paysSum, b.getsSum], ['₹162 + ₹8.10 buyer fee, 5%', 'No commission']);
  // Staff set the fee inside the price: players pay ₹162; ₹4.72 of it is the fee, and 2% of ₹157.28 is ₹3.15.
  const c = onPrice(16200, '3+2', true);
  assert.deepEqual([c.pays, c.gets, c.paysSum, c.getsSum], [16200, 15413, '₹4.72 buyer fee inside it, 3%', '₹162 − ₹4.72 buyer fee − ₹3.15 commission']);
  // And on 5% + 0%: ₹7.71 of the ₹162 is the fee (₹162 × 5 ÷ 105), no commission.
  const d = onPrice(16200, '5+0', true);
  assert.deepEqual([d.pays, rupees(d.gets), d.paysSum, d.getsSum], [16200, '₹154.29', '₹7.71 buyer fee inside it, 5%', '₹162 − ₹7.71 buyer fee']);
});


test('rupees typed for a payout: commas and spaces go, at most 2 places, anything else is nothing', () => {
  assert.deepEqual(['1,000.50', '1,00,050', ' 25 ', '25.5', '1000,50', '1.000,50', '10.999', '', 'abc'].map(paiseFrom), [100050, 10005000, 2500, 2550, undefined, undefined, undefined, undefined, undefined]);
});

test('every paisa is accounted for: fee + commission + earnings + refund back = what the buyer paid', () => {
  for (const price of [0, 1, 99, 9900, 14950, 29900, 120000, 1234567])
    for (const plan of ['3+2', '5+0'] as const)
      for (const feeIncluded of [false, true])
        for (const refunded of [false, true]) {
          const t = twoPart(price, plan, feeIncluded, refunded);
          assert.equal(t.fee + t.commission + t.earnings + t.refunded, t.buyerPays, `${price} ${plan} ${feeIncluded} ${refunded}`);
        }
});

test("the account's body for the API: spaces out, the IFSC in capitals; a UPI ID goes alone, with a name only if typed", () => {
  assert.deepEqual(bankBody({ holder: ' Riya Kapoor ', account: '1234 5678 9012', ifsc: 'hdfc 0001234' }), { holder: 'Riya Kapoor', account: '123456789012', ifsc: 'HDFC0001234' });
  assert.deepEqual(bankBody({ upi: ' riya@okhdfc ' }), { upi: 'riya@okhdfc' });
  assert.deepEqual(bankBody({ holder: 'Riya', upi: 'riya@okhdfc' }), { holder: 'Riya', upi: 'riya@okhdfc' });
});
