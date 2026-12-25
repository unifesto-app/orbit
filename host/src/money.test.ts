import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { AccountState, HostAgreement, HostEventMoney, HostMoney, HostPayout, PayoutAccount, PayoutStatus } from '@orbit/contract';

import { TICKET } from './launch/money.ts';
import { askEnd, askKey, askSpent, askTarget, bankBody, dropAskKey, bankCheck, canSign, landed, newAsks, onPrice, paiseFrom, payoutAsk, payoutView, planName, prefill, refusedAfter, rupees, twoPart, UNSURE } from './money.ts';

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
  assert.deepEqual(payoutAsk(1824000, prefill(1824000)), { amount: 1824000, ok: true, left: 0 }); // Change starts at all of it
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

test('Change starts at all that’s ready in plain rupees, and it reads back to the paisa', () => {
  assert.deepEqual([1824000, 1824050, 1824001, 5, 0].map(prefill), ['18240', '18240.5', '18240.01', '0.05', '0']);
  for (let p = 1; p <= 300000; p++) if (payoutAsk(p, prefill(p)).amount !== p) assert.fail(`${p} → ${prefill(p)}`);
  for (const p of [999999999, 1234567890123, 2 ** 40 + 7, 9e14 + 99]) assert.equal(payoutAsk(p, prefill(p)).amount, p, prefill(p));
});

// The payout sheet on Wed 23 Dec 2026, 11:30 AM India: Respawn's ₹18,240 of slot money to ICICI ••5678, agreement signed.
const NOW = Date.parse('2026-12-23T06:00:00Z');
const account = (state: AccountState, until: string | null = null): PayoutAccount => ({ kind: 'bank', bankName: 'ICICI Bank', last4: '5678', holder: 'Respawn Zone', state, reason: null, until });
const slots = (o: Partial<NonNullable<HostMoney['venue']>> = {}): HostMoney['venue'] => ({
  hostId: 'h1', hostName: 'Respawn Zone', bookings: 12, salesPaise: 1900000, commissionPaise: 38000, includedPaise: 0, refundedPaise: 38000, earningsPaise: 1824000,
  paidOutPaise: 0, requestedPaise: 0, waitingPaise: 0, opensAt: null, availablePaise: 1824000, nextAskAt: null, days: [], cash: { from: '2026-12-21T00:00:00+05:30', walkIns: 0, totalPaise: 0 }, ...o,
});
const gig = (o: Partial<HostEventMoney> = {}): HostEventMoney => ({
  eventId: 'e1', eventTitle: 'Open mic night', hostId: 'h1', hostName: 'Respawn Zone', salesPaise: 1000000, commissionPaise: 0, includedPaise: 0, refundedPaise: 0,
  earningsPaise: 1000000, paidOutPaise: 0, requestedPaise: 0, availablePaise: 1000000, endsAt: '2026-12-18T18:00:00Z', opensAt: '2026-12-21T18:00:00Z', ...o,
});
const money = (o: Partial<HostMoney> = {}): HostMoney => ({ plan: '3+2', feeIncluded: false, account: null, events: [], readyPaise: null, venue: slots(), payouts: [], ...o });
const deal = (o: Partial<HostAgreement> = {}): HostAgreement => ({ current: true, owner: true, version: 1, signed: { version: 1, signedAt: '2026-12-20T06:00:00Z' }, paper: null, ...o });
const view = (o: Partial<Parameters<typeof payoutView>[0]> = {}) =>
  payoutView({ m: money(), account: account('verified'), deal: deal(), unsigned: false, typed: null, sent: null, armed: false, busy: false, said: null, now: NOW, ...o });

test('a payout: all that’s ready to a verified account, the next ask a week on, and the button sends what it shows', () => {
  const v = view();
  assert.deepEqual([v.title, v.big, v.under, v.says, v.change, v.wait], ['Request a payout', '₹18,240', 'All that’s ready', null, true, false]);
  assert.deepEqual(v.rows, [{ label: 'To', value: 'ICICI Bank ••5678' }, { label: 'Next ask', value: 'From Wed 30 Dec' }]);
  assert.deepEqual([v.ask.amount, v.label, v.disabled], [1824000, 'Request ₹18,240', false]);
  assert.equal(view({ armed: true }).label, 'Request ₹18,240? Tap again');
  assert.deepEqual([view({ busy: true }).label, view({ busy: true }).disabled], ['Sending…', true]);
});

test('a part with Change: what stays ready, and a line instead of a dead button', () => {
  const v = view({ typed: '12000.50' });
  assert.deepEqual([v.changing, v.ask.amount, v.label, v.disabled, v.says], [true, 1200050, 'Request ₹12,000.50', false, null]);
  assert.deepEqual(v.rows[1], { label: 'Stays ready', value: '₹6,239.50' });
  for (const typed of ['', 'abc', '1000,50', '0', '12.345'])
    assert.deepEqual([view({ typed }).says, view({ typed }).disabled, view({ typed }).label], [{ text: 'Type an amount, like 12000.50', amber: false }, true, 'Request'], typed);
  assert.deepEqual([view({ typed: '18240.01' }).says, view({ typed: '18240.01' }).disabled], [{ text: 'Ask for up to ₹18,240.', amber: false }, true]);
  assert.equal(view({ typed: '18240' }).rows.some((r) => r.label === 'Stays ready'), false); // all of it: nothing stays
});

test('while the account waits, Request is off and the rows say which', () => {
  const checking = view({ account: account('checking', '2026-12-26T06:00:00Z') });
  assert.deepEqual([checking.wait, checking.disabled, checking.change], [true, true, false]);
  assert.deepEqual(checking.rows, [
    { label: 'Host agreement', value: 'Signed 20 Dec' },
    { label: 'Bank account', value: 'ICICI Bank ••5678', note: 'Checking, by Sat 26 Dec' },
  ]);
  assert.deepEqual(checking.says, { text: 'You can ask once your bank is checked.', amber: false });
  assert.equal(checking.replace, false);
  const rejected = view({ account: account('rejected') });
  assert.deepEqual([rejected.says?.text, rejected.rows[1]?.note, rejected.replace], ['Orbit pays once your bank account is verified.', 'Not verified', true]);
  assert.equal(view({ account: account('rejected'), said: { text: 'Something else.', amber: false } }).replace, false); // an answer is over it
});

test('while the agreement waits: Sign for the owner, Read for an Admin, and Request off', () => {
  const own = view({ deal: deal({ current: false, signed: null }) });
  assert.deepEqual([own.wait, own.disabled, own.rows[0]], [true, true, { label: 'Host agreement', value: null, sign: 'Sign' }]);
  assert.equal(own.says?.text, 'Orbit pays once you sign.');
  const admin = view({ deal: deal({ current: false, owner: false }), account: account('checking') });
  assert.deepEqual([admin.rows[0]?.sign, admin.rows[1]?.note, admin.says?.text], ['Read', 'Checking', 'Orbit pays once the owner signs and your bank is checked.']);
  const told = view({ unsigned: true }); // the API said agreementNeeded, the read before it said current
  assert.deepEqual([told.wait, told.rows[0]?.sign], [true, 'Sign']);
  assert.equal(view({ deal: null, unsigned: true }).says?.text, 'Orbit pays once the agreement is signed.'); // the agreement didn't load
});

test('the Money tab’s limits: a venue once a week, an event not while an ask is open; an unlisted event has nothing', () => {
  const week = view({ m: money({ venue: slots({ nextAskAt: '2026-12-29T18:30:00Z' }) }) });
  assert.deepEqual([week.says, week.disabled, week.change], [{ text: 'Next ask from Wed 30 Dec.', amber: false }, true, false]);
  assert.deepEqual(week.rows, [{ label: 'To', value: 'ICICI Bank ••5678' }]); // said once, in the line
  const ev = view({ m: money({ venue: null, events: [gig()] }), eventId: 'e1' });
  assert.deepEqual([ev.ask.amount, ev.disabled, ev.says], [1000000, false, null]);
  assert.deepEqual(ev.rows, [{ label: 'Event', value: 'Open mic night', words: true }, { label: 'To', value: 'ICICI Bank ••5678' }]);
  const open = view({ m: money({ venue: null, events: [gig({ requestedPaise: 500000, availablePaise: 500000 })] }), eventId: 'e1' });
  assert.deepEqual([open.says, open.disabled, open.change], [{ text: 'An ask for this event is on its way.', amber: false }, true, false]);
  const gone = view({ eventId: 'e9' }); // not the venue's slot money
  assert.deepEqual([gone.available, gone.ask.amount, gone.says?.text, gone.label, gone.disabled, gone.change], [0, 0, 'Nothing to ask for yet.', 'Request', true, false]);
  assert.equal(view({ m: money({ venue: slots({ nextAskAt: '2026-12-29T18:30:00Z' }) }), account: account('checking') }).says?.text, 'You can ask once your bank is checked.'); // the wait first
});

test('asked: the API’s figure, where it goes, and the next ask', () => {
  const v = view({ sent: 1200050, typed: '12000.50', m: money({ venue: slots({ nextAskAt: '2026-12-29T18:30:00Z' }) }) });
  assert.deepEqual([v.title, v.big, v.under, v.says, v.changing, v.change], ['Payout asked', '₹12,000.50', 'On its way to ICICI Bank ••5678', null, false, false]);
  assert.deepEqual(v.rows, [{ label: 'UTR', value: 'In Payouts, once paid' }, { label: 'Next ask', value: 'From Wed 30 Dec' }]);
});

test('an ask with no answer: sent if the money read again has it for this pot, else the sheet can’t tell', () => {
  const po = (id: string, eventId: string | null, amountPaise: number, status: PayoutStatus = 'requested'): HostPayout => ({
    id, eventId, eventTitle: null, amountPaise, status, utr: null, reason: null, askedAt: '2026-12-23T06:00:00Z', at: '2026-12-23T06:00:00Z', heldPaise: 0, heldFor: [],
  });
  const before = ['p1'];
  assert.equal(landed(before, [po('p2', null, 1824000), po('p1', null, 50000)]), 1824000); // the slot money's new ask
  assert.equal(landed(before, [po('p2', 'e1', 1000000), po('p1', null, 50000)], 'e1'), 1000000);
  assert.equal(landed(before, [po('p2', 'e1', 1000000)]), null); // an event's, not the slot money
  assert.equal(landed(before, [po('p2', null, 1824000)], 'e1'), null);
  assert.equal(landed(before, [po('p1', null, 1824000)]), null); // there before
  assert.equal(landed(before, [po('p2', null, 1824000, 'cancelled')]), null);
  assert.equal(landed(before, null), null); // the read failed too
  assert.equal(landed(before, [po('p1', null, 1)]), null);
  const v = view({ said: UNSURE });
  assert.deepEqual([v.says, v.disabled], [{ text: 'Close this and check Payouts before asking again.', amber: true }, false]); // never "Try again"; asking again is the Admin's call
});

test('Sign: a name, 6 digits, and never the code the API just refused until it changes or a new one comes', () => {
  assert.equal(canSign('Riya Kapoor', '123456', null), true);
  assert.deepEqual([canSign('R', '123456', null), canSign('Riya Kapoor', '12345', null)], [false, false]);
  let refused = refusedAfter('wrongCode', '123456', null);
  assert.deepEqual([refused, canSign('Riya Kapoor', '123456', refused)], ['123456', false]);
  assert.equal(canSign('Riya Kapoor', '123457', refused), true); // changed
  assert.equal(canSign('Riya Kapoor', '123456', refused), false); // changed back
  assert.equal(refusedAfter('codeExpired', '654321', refused), '654321');
  assert.equal(refusedAfter('tryLater', '654321', refused), '123456'); // not the code's fault: it may go again
  refused = null; // a new code came
  assert.equal(canSign('Riya Kapoor', '123456', refused), true);
});

// Event Partner (EVENT7): no event and no venue, with the API's readyPaise, is one ask across the host's ready events.
test('an event host’s one ask: the API’s readyPaise, no next-ask row, and after it how many events it took from', () => {
  const host = money({ venue: null, readyPaise: 5145800, events: [gig({ availablePaise: 3000000 }), gig({ eventId: 'e2', availablePaise: 2145800 })] });
  const v = view({ m: host });
  assert.deepEqual([v.across, v.available, v.label, v.says, v.change], [true, 5145800, 'Request ₹51,458', null, true]);
  assert.deepEqual(v.rows, [{ label: 'To', value: 'ICICI Bank ••5678' }]);
  const sent = view({ m: host, sent: 5145800, from: 2 });
  assert.deepEqual(sent.rows, [{ label: 'From', value: '2 events' }, { label: 'UTR', value: 'In Payouts, once paid' }]);
  const none = view({ m: money({ venue: null, readyPaise: 0 }) });
  assert.deepEqual([none.says?.text, none.disabled], ['Nothing to ask for yet.', true]); // after an ask, off till more is ready (Q2)
  // The venue and the per-event cases are as before: a Venue host's readyPaise is null.
  assert.equal(view().across, false);
  assert.equal(view({ m: money({ events: [gig()] }), eventId: 'e1' }).across, false);
});

test('an ask’s end: made → sent; no answer or a 5xx and nothing seen → unsure, Request off; a 4xx refusal → Request stays', () => {
  const po = (id: string, eventId: string | null, amountPaise: number): HostPayout => ({
    id, eventId, eventTitle: null, amountPaise, status: 'requested', utr: null, reason: null, askedAt: '2026-12-23T06:00:00Z', at: '2026-12-23T06:00:00Z', heldPaise: 0, heldFor: [],
  });
  // What landed on any of an event host's events counts, each payout an event it took from.
  const made = newAsks(['p1'], [po('p3', 'e2', 2145800), po('p2', 'e1', 3000000), po('p1', 'e0', 1)], undefined, true);
  assert.deepEqual(made.map((p) => p.id), ['p3', 'p2']);
  assert.equal(landed(['p1'], [po('p2', 'e1', 3000000)], undefined, true), 3000000);
  assert.deepEqual(askEnd({ status: 200, made, across: true }), { sent: 5145800, from: 2 });
  assert.deepEqual(askEnd({ status: 0, made, across: true }), { sent: 5145800, from: 2 }); // no answer, but the read again has it
  assert.deepEqual(askEnd({ status: 502, made: [], across: false }), { says: UNSURE, stuck: true });
  assert.deepEqual(askEnd({ status: 0, made: [], across: true }), { says: UNSURE, stuck: true });
  assert.deepEqual(askEnd({ status: 200, made: [], across: true }), { says: UNSURE, stuck: true }); // an answer that didn't read
  assert.deepEqual(askEnd({ status: 409, error: 'agreementNeeded', message: 'Sign first.', made: [], across: true }), { agreement: true });
  const no = askEnd({ status: 400, error: 'tooMuch', message: 'At most ₹100.00 is available.', made: [], across: true });
  assert.deepEqual(no, { says: { text: 'At most ₹100.00 is available.', amber: true }, stuck: false });
  assert.equal(view({ m: money({ venue: null, readyPaise: 100000 }), said: (no as { says: { text: string; amber: boolean } }).says }).disabled, false); // Request stays
  const stuck = view({ m: money({ venue: null, readyPaise: 100000 }), stuck: true });
  assert.deepEqual([stuck.says, stuck.disabled, stuck.change], [UNSURE, true, false]); // off for this sheet
});

test('across events a part ask shows no "Stays ready": what stays ready is the server’s to say', () => {
  const v = view({ m: money({ venue: null, readyPaise: 5145800 }), typed: '10000' });
  assert.deepEqual([v.ask.amount, v.label, v.rows], [1000000, 'Request ₹10,000', [{ label: 'To', value: 'ICICI Bank ••5678' }]]);
  assert.ok(view({ typed: '10000' }).rows.some((r) => r.label === 'Stays ready')); // a venue's, as before
  assert.ok(!view({ m: money({ events: [gig()] }), eventId: 'e1', typed: '5000' }).rows.some((r) => r.label === 'Stays ready')); // an event takes no second ask while one is open
});

test('the fee plan sheet’s ₹1,200 ticket, off feeTerms: buyers pay ₹1,236 or ₹1,260, you get ₹1,176 or ₹1,200', () => {
  assert.equal(TICKET, 120000);
  const a = onPrice(TICKET, '3+2', false);
  const b = onPrice(TICKET, '5+0', false);
  assert.deepEqual([a.pays, a.gets, b.pays, b.gets].map(rupees), ['₹1,236', '₹1,176', '₹1,260', '₹1,200']);
  assert.deepEqual([a.paysSum, a.getsSum, b.getsSum], ['₹1,200 + ₹36 buyer fee, 3%', '₹1,200 − ₹24 commission, 2%', 'No commission']);
});

test('B50: the payout sheet says what a cancel’s charge holds back, on the slot money and across ready events; nothing without heldPaise', () => {
  const late = gig({ eventId: 'late', eventTitle: 'The Late Show', salesPaise: 3811400, refundedPaise: 3811400, earningsPaise: -190570, availablePaise: 0, chargePaise: 190570, cancelledAs: 'host' });
  const venue = view({ m: money({ events: [late], venue: slots({ availablePaise: 1824000 - 190570 }), heldPaise: 190570 }) });
  assert.deepEqual([venue.big, venue.under], ['₹16,334.30', 'All that’s ready, less ₹1,905.70 for The Late Show']);
  const across = view({ m: money({ venue: null, readyPaise: 4955230, heldPaise: 190570, events: [late, gig()] }) });
  assert.deepEqual([across.across, across.big, across.under], [true, '₹49,552.30', 'All that’s ready, less ₹1,905.70 for The Late Show']);
  assert.equal(view({ eventId: 'e1', m: money({ events: [late, gig()], heldPaise: 190570 }) }).under, 'All that’s ready'); // one event's ask
  assert.equal(view({ m: money({ heldPaise: 0 }) }).under, 'All that’s ready');
});

test('API33: an ask\'s key is kept by its target (host, event or all, amount, what was ready) till spent; a repeat says so', () => {
  const t = askTarget('h1', undefined, 50_000, 50_000);
  assert.equal(t, 'ask:h1:all:50000:50000');
  const k = askKey(t);
  assert.match(k, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(askKey(t), k); // a press after a lost answer, or the sheet opened again
  assert.notEqual(askKey(askTarget('h1', undefined, 50_000, 20_000)), k); // read again after it landed: less ready
  assert.notEqual(askKey(askTarget('h1', 'e1', 50_000, 50_000)), k);
  dropAskKey(t);
  assert.notEqual(askKey(t), k);
  assert.equal(view({ sent: 50_000 }).under.startsWith('On its way to'), true);
  assert.equal(view({ sent: 50_000, repeat: true }).under, 'Already done. Nothing new was sent.');
  // Spent by an answer that read, an ask the money read again shows, or keyUsed; kept on anything else.
  assert.equal(askSpent({ read: true, made: 1 }), true);
  assert.equal(askSpent({ read: false, made: 1 }), true); // no answer, but the read again has it
  assert.equal(askSpent({ read: false, made: 0, error: 'keyUsed' }), true);
  for (const error of ['server', 'tooMuch', undefined]) assert.equal(askSpent({ read: false, made: 0, error }), false);
});
