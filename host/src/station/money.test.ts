import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Claim, HOUR, MIN, type StationType } from './day.ts';
import type { HostMoney, HostPayout } from '@orbit/contract';

import { addsUp, askOf, balance, earnedDays, numbers, type Payout, payoutRow, planLine, priceOf, sampleHour, shortDay, signed, slotPayouts, split, type Terms, type VenueMoney, whereItIs } from './money.ts';

const IST = 330 * MIN;
const india = (y: number, m: number, d: number, h = 0, min = 0) => Date.UTC(y, m - 1, d, h, min) - IST;
const ticket: StationType = { id: 'x', name: 'Ticket', count: 1, unit: ['seat', 'seats'], step: 60, whole: true, price: 29900 };
const hour = (start: number, over: Partial<Claim> = {}): Claim => ({ id: 'b', type: 'x', kind: 'booking', count: 1, start, end: start + HOUR, ...over });


test("the owner's ₹1,200 hour on each plan, from day one: 3% + 2% → ₹1,236 and ₹1,176; 5% + 0% → ₹1,260 and ₹1,200", () => {
  const court: StationType = { ...ticket, price: 120000 };
  const at = (plan: Terms['plan']) => split(court, hour(india(2026, 11, 20, 18)), { plan, feeIncluded: false });
  assert.deepEqual([at('3+2').buyerPays, at('3+2').commission, at('3+2').earnings], [123600, 2400, 117600]);
  assert.deepEqual([at('5+0').buyerPays, at('5+0').commission, at('5+0').earnings], [126000, 0, 120000]);
});


test('a fee the venue includes is carved out of the price: ₹8.71 on ₹299 at 3%, ₹14.24 at 5%', () => {
  const s = split(ticket, hour(india(2026, 1, 20, 18)), { plan: '3+2', feeIncluded: true });
  assert.deepEqual([s.buyerPays, s.included, s.commission, s.earnings], [29900, 871, 581, 28448]); // 2% of ₹290.29
  assert.equal(split(ticket, hour(india(2026, 1, 20, 18)), { plan: '5+0', feeIncluded: true }).included, 1424);
});


test('a slot is priced by the half hour, off-peak where it falls, per station', () => {
  const pc: StationType = { id: 'pc', name: 'Gaming PC', count: 12, unit: ['PC', 'PCs'], step: 30, whole: false, price: 16200, offPeak: { from: 11, to: 16, weekdays: true, price: 12000 } };
  const fri = india(2026, 11, 20); // a Friday
  assert.equal(priceOf(pc, { ...hour(fri + 15.5 * HOUR), type: 'pc', count: 2 }), (6000 + 8100) * 2); // 3:30 to 4:30 PM, half off-peak
  assert.equal(priceOf(pc, { ...hour(india(2026, 11, 22, 15)), type: 'pc' }), 16200); // Sunday: weekdays only
});


test('the seven numbers: a refund gives the price and the commission back, an included fee stays out; commission is on what is left', () => {
  const terms: Terms = { plan: '3+2', feeIncluded: true };
  const day = india(2026, 9, 20, 18);
  const sold = [{ t: ticket, c: hour(day) }, { t: ticket, c: hour(day, { refunded: true }) }, { t: ticket, c: hour(day, { kind: 'walkin' }) }];
  assert.deepEqual(numbers(sold, terms), { bookings: 2, sales: 59800, commission: 581, included: 1742, refunded: 29900, earnings: 59800 - 581 - 1742 - 29900 });
});


test('available: ended 3 days ago, less paid out and less asked for; a week between asks', () => {
  const terms: Terms = { plan: '5+0', feeIncluded: false }; // no commission: each booking earns its ₹299
  const now = india(2026, 11, 22, 18, 20);
  const sold = [
    { t: ticket, c: hour(india(2026, 11, 15, 18)) }, // 7 days ago: ready
    { t: ticket, c: hour(india(2026, 11, 19, 16)) }, // ended 5 PM on the 19th: ready at 5 PM today
    { t: ticket, c: hour(india(2026, 11, 21, 18)) }, // yesterday: opens at 7 PM on the 24th
    { t: ticket, c: hour(india(2026, 11, 22, 20)) }, // tonight: not played yet
  ];
  const paid: Payout[] = [{ id: 'p', asked: india(2026, 11, 17, 11), paise: 29900, status: 'paid', paid: india(2026, 11, 18, 12), utr: 'HDFC00001' }];
  assert.deepEqual(balance(sold, terms, paid, now), { available: 29900, waiting: 29900, opensBy: india(2026, 11, 24, 19), paidOut: 29900, asked: 0, nextAsk: india(2026, 11, 24) });
  const asked: Payout[] = [...paid, { id: 'q', asked: india(2026, 11, 21, 10), paise: 29900, status: 'requested' }];
  assert.equal(balance(sold, terms, asked, now).available, 0);
  assert.equal(balance(sold, terms, asked, now).nextAsk, india(2026, 11, 28)); // from the start of the day a week on
  // A partial ask leaves the rest available; a cancelled one gives its money back and doesn't count as an ask.
  const part: Payout[] = [...paid, { id: 'q', asked: india(2026, 11, 21, 10), paise: 10000, status: 'requested' }];
  assert.equal(balance(sold, terms, part, now).available, 19900);
  const off: Payout[] = [...paid, { id: 'q', asked: india(2026, 11, 21, 10), paise: 29900, status: 'cancelled', why: 'Wrong amount' }];
  assert.deepEqual([balance(sold, terms, off, now).available, balance(sold, terms, off, now).nextAsk], [29900, india(2026, 11, 24)]);
  // An ask still waiting after a week doesn't stop the next one.
  assert.ok(balance(sold, terms, asked, india(2026, 11, 29, 9)).nextAsk <= india(2026, 11, 29, 9));
});


test("the mock venues' money adds up: payouts never exceed what was ready", async () => {
  const { mockDay, mockMoney, venues } = await import('./fixtures.ts');
  const now = Date.UTC(2026, 10, 22, 18, 20) - IST;
  for (const v of venues) {
    const money = mockMoney(v, now, mockDay(v, now));
    const sold = money.days.flatMap((d) => d.sold);
    const b = balance(sold, money.terms, money.payouts, now);
    const ready = sold.filter((x) => x.c.end + 3 * 24 * HOUR <= now).reduce((a, x) => a + split(x.t, x.c, money.terms).earnings, 0);
    assert.ok(b.paidOut + b.asked <= ready, v.id);
    assert.ok(money.days.length > 0 && money.days.every((d) => d.day >= money.onboarded - 24 * HOUR), v.id);
  }
});


test('a refund with the fee on top leaves the venue at nothing; the player bore the fee', () => {
  const s = split(ticket, hour(india(2026, 9, 20, 18), { refunded: true }), { plan: '3+2', feeIncluded: false });
  assert.deepEqual([s.refunded, s.commission, s.earnings], [29900, 0, 0]);
});


test('off-peak ends at 4 PM sharp, and a café past midnight is priced by the hour it is', () => {
  const pc: StationType = { id: 'pc', name: 'Gaming PC', count: 12, unit: ['PC', 'PCs'], step: 30, whole: false, price: 16201, offPeak: { from: 11, to: 16, weekdays: true, price: 12000 } };
  const fri = india(2026, 11, 20);
  assert.equal(priceOf(pc, { ...hour(fri + 16 * HOUR), type: 'pc' }), 16201); // 4 PM: peak, an odd price
  assert.equal(priceOf(pc, { ...hour(fri + 25 * HOUR), type: 'pc' }), 16201); // 1 AM Saturday
});


test("an included fee: commission on what's left after it, and a cancel still costs the venue the fee (decisions 19, 13)", () => {
  const terms: Terms = { plan: '3+2', feeIncluded: true };
  const kept = split(ticket, hour(india(2026, 9, 20, 18)), terms); // 2% on ₹290.29 = ₹5.8058, to the paisa ₹5.81
  assert.deepEqual([kept.included, kept.commission, kept.earnings], [871, 581, 29900 - 871 - 581]);
  const back = split(ticket, hour(india(2026, 9, 20, 18), { refunded: true }), terms); // the player gets ₹299 back
  assert.deepEqual([back.refunded, back.commission, back.earnings], [29900, 0, -871]);
});


// ---------- Money from the API (NewMoney: Respawn Zone on Tue 8 Dec, 3% + 2%, fee on top) ----------

const tue = india(2026, 12, 8, 18);
const iso = (t: number) => new Date(t).toISOString();
const days = Array.from({ length: 30 }, (_, i) => ({ day: `2026-11-${String(i + 1).padStart(2, '0')}`, earningsPaise: [612000, 748000, 0, 1234050][i % 4]! }));
const board = (over: Partial<VenueMoney> = {}): VenueMoney => ({
  hostId: 'h', hostName: 'Respawn Zone', bookings: 312, salesPaise: 12450000, commissionPaise: 242600, includedPaise: 0, refundedPaise: 320000,
  earningsPaise: 11887400, paidOutPaise: 9413400, requestedPaise: 0, waitingPaise: 650000, opensAt: iso(india(2026, 12, 11, 2)), availablePaise: 1824000,
  nextAskAt: null, days, cash: { from: iso(india(2026, 12, 7)), walkIns: 21, totalPaise: 631800 }, ...over,
});
const out = (status: HostPayout['status'], asked: number, at: number, paise: number, extra: Partial<HostPayout> = {}): HostPayout => ({
  id: `p${asked}`, eventId: null, eventTitle: null, amountPaise: paise, status, utr: status === 'paid' ? '433612987745' : null, reason: null, askedAt: iso(asked), at: iso(at), heldPaise: 0, heldFor: [], ...extra,
});
const paid = [out('paid', india(2026, 12, 2, 11), india(2026, 12, 3, 12), 2231000), out('paid', india(2026, 11, 25), india(2026, 11, 26), 3190000), out('paid', india(2026, 11, 18), india(2026, 11, 19), 3992400)];
const hdfc = { kind: 'bank', bankName: 'HDFC Bank', last4: '4821', holder: 'Respawn Gaming LLP', state: 'verified', reason: null, until: null } as const;
const total = (parts: { paise: number }[]) => parts.reduce((s, p) => s + p.paise, 0);

test("the split's parts add up to the earnings: in your bank, ready, not open yet; then asked; and refunds after an ask", () => {
  const before = whereItIs(board(), paid, tue);
  assert.deepEqual(before.map((p) => [p.label, p.note, signed(p.paise)]), [
    ['In your bank', 'Paid out in 3 payouts', '₹94,134'],
    ['Ready to ask', 'Slots that ended 3+ days ago', '₹18,240'],
    ['Opens by Fri 11 Dec', 'Slots not yet 3 days past their end', '₹6,500'],
  ]);
  assert.equal(total(before), 11887400);
  const asked = whereItIs(board({ availablePaise: 0, requestedPaise: 1824000 }), [out('requested', tue - HOUR, tue - HOUR, 1824000), ...paid], tue);
  assert.deepEqual(asked.map((p) => [p.part, p.note]), [['paid', 'Paid out in 3 payouts'], ['asked', 'Asked today, by bank transfer'], ['waiting', 'Slots not yet 3 days past their end']]);
  assert.equal(total(asked), 11887400);
  // A refund after ₹94,134 went out: the API shows ₹0 to ask, not a debt, so what it took back is a part of its own.
  const back = whereItIs(board({ earningsPaise: 9000000, availablePaise: 0, waitingPaise: 0 }), paid, tue);
  assert.deepEqual(back.map((p) => [p.label, p.paise]), [['In your bank', 9413400], ['Refunded since you asked', -413400]]);
  assert.equal(total(back), 9000000);
});

test("the split counts only the venue's slot payouts, and no count once the API's 100 may not be all", () => {
  const ev = (status: HostPayout['status'], at: number) => out(status, at, at, 50000, { id: `e${at}`, eventId: 'e1', eventTitle: 'LAN night' });
  const mixed = [ev('requested', tue - 2 * HOUR), out('requested', india(2026, 12, 7, 10), india(2026, 12, 7, 10), 1824000), ev('paid', india(2026, 12, 1)), ...paid];
  const parts = whereItIs(board({ availablePaise: 0, requestedPaise: 1824000 }), mixed, tue);
  assert.deepEqual(parts.map((p) => [p.part, p.note]).slice(0, 2), [['paid', 'Paid out in 3 payouts'], ['asked', 'Asked 7 Dec, by bank transfer']]);
  const full = [...paid, ...Array.from({ length: 97 }, (_, i) => out('paid', india(2026, 6, 1) - i * HOUR, india(2026, 6, 1) - i * HOUR, 0))];
  assert.equal(whereItIs(board(), full, tue)[0]!.note, null);
  assert.equal(slotPayouts(mixed).length, 4);
});

test('How it adds up: slot sales less refunds, commission and the fee make the earnings, with the commission worked out', () => {
  const s = addsUp(board(), '3+2', false);
  assert.deepEqual(s.rows.map((r) => [r.label, r.note, signed(r.paise)]), [
    ['Slot sales', '312 bookings', '₹1,24,500'],
    ['Refunded', null, '− ₹3,200'],
    ['Orbit commission', '2% of ₹1,21,300, after refunds', '− ₹2,426'],
    ['Buyer fee', '3%, paid by players on top', '₹0'],
  ]);
  assert.equal(total(s.rows), s.total);
  assert.equal(s.total, 11887400);
  // Switched to 5% + 0% after those bookings: 2% of anything isn't the whole story, so it says per booking.
  assert.equal(addsUp(board(), '5+0', false).rows[2]!.note, 'On each booking, after refunds');
  assert.equal(addsUp(board({ commissionPaise: 0, earningsPaise: 12130000 }), '5+0', false).rows[2]!.note, 'None on 5% + 0%');
  // The fee inside the prices: taken off too, and the commission is on what's left.
  // 3% of ₹1,21,300 carved out (× 3 ÷ 103) is ₹3,533.01, and 2% of what's left ₹2,355.34.
  const inside = board({ includedPaise: 353301, commissionPaise: 235534, earningsPaise: 12450000 - 320000 - 235534 - 353301 });
  const r = addsUp(inside, '3+2', true);
  assert.equal(total(r.rows), r.total);
  assert.deepEqual(r.rows.slice(2).map((x) => [x.note, signed(x.paise)]), [
    ['2% of ₹1,17,766.99, after refunds and the fee', '− ₹2,355.34'],
    ['3%, out of your prices', '− ₹3,533.01'],
  ]);
  // Fee-included sales on 5% + 0% (₹5,776.19 of ₹1,21,300), then the plan went to 3% + 2%: no 3% beside them.
  const was = board({ includedPaise: 577619, commissionPaise: 0, earningsPaise: 12450000 - 320000 - 577619 });
  assert.deepEqual(addsUp(was, '5+0', true).rows[3]!.note, '5%, out of your prices');
  const now = addsUp(was, '3+2', true);
  assert.deepEqual(now.rows.slice(2).map((x) => x.note), ['On each booking, after refunds and the fee', 'Out of your prices, per booking']);
  assert.ok(now.rows.every((x) => !x.note?.includes('3%')));
});

test('Earned a day: the 30 days add up to the total shown, today last', () => {
  const e = earnedDays(days);
  assert.equal(e.bars.length, 30);
  assert.equal(e.total, days.reduce((s, d) => s + d.earningsPaise, 0));
  assert.equal(e.total, 7 * (612000 + 748000 + 0 + 1234050) + 612000 + 748000);
  assert.equal(e.today, days[29]!.earningsPaise);
  assert.deepEqual(e.bars[3], { day: '2026-11-04', count: 1234050 });
});

test('Request, or why not; and each payout as its row says it', () => {
  assert.deepEqual(askOf(board(), hdfc), { line: 'Ready to ask · to HDFC Bank ••4821', label: 'Request ₹18,240', go: 'payout' });
  assert.deepEqual(askOf(board({ availablePaise: 0, nextAskAt: iso(india(2026, 12, 15)) }), hdfc), { line: 'Ready to ask · ₹6,500 more by Fri 11 Dec', label: 'Next ask from Tue 15 Dec', go: null });
  assert.equal(askOf(board(), null).go, 'bank');
  assert.deepEqual(askOf(board(), { ...hdfc, state: 'checking' }), { line: 'Ready to ask · ₹6,500 more by Fri 11 Dec', label: 'Ask once your account is verified', go: null });
  // Rejected: the button replaces it, and the line doesn't say the money goes there.
  assert.deepEqual(askOf(board(), { ...hdfc, state: 'rejected', reason: 'Name doesn’t match' }), { line: 'Ready to ask · ₹6,500 more by Fri 11 Dec', label: 'Replace your bank account', go: 'bank' });
  assert.equal(askOf(board({ availablePaise: 0, waitingPaise: 0 }), hdfc).label, 'Nothing to ask for yet');
  assert.deepEqual(payoutRow(paid[0]!, hdfc, tue), { title: 'Paid 3 Dec', line: 'UTR 433612987745' });
  assert.deepEqual(payoutRow(out('requested', tue - HOUR, tue - HOUR, 1824000), hdfc, tue), { title: 'Asked today', line: 'On its way to HDFC Bank ••4821' });
  assert.deepEqual(payoutRow(out('cancelled', india(2026, 12, 1), india(2026, 12, 1, 9), 500, { reason: 'Wrong amount' }), hdfc, tue), { title: 'Cancelled 1 Dec', line: 'Wrong amount' });
  assert.equal(shortDay(iso(india(2025, 12, 3, 12)), tue), '3 Dec 2025');
});

test("the Fee plan row: the venue's first priced kind, an hour of it, on the plan", () => {
  const free: StationType = { ...ticket, id: 'f', price: 0 };
  const pc: StationType = { ...ticket, id: 'pc', name: 'Gaming PCs', price: 16200 };
  assert.equal(sampleHour([free, pc]), pc);
  assert.equal(sampleHour([free]), null);
  assert.deepEqual(planLine('3+2', false, pc), { label: '3% from players, 2% from you', note: 'On a ₹162 hour you keep ₹158.76' });
  assert.deepEqual(planLine('5+0', false, pc), { label: '5% from players, 0% from you', note: 'On a ₹162 hour you keep ₹162' });
  assert.equal(planLine('3+2', false, null).note, null);
  // The fee inside the venue's prices: it comes out of them, not from players on top.
  assert.deepEqual(planLine('3+2', true, pc), { label: '3% out of your prices, 2% from you', note: 'On a ₹162 hour you keep ₹154.13' });
});

test('B50: slot money a cancel’s charge holds back is “Held back”, not refunds; without heldPaise as before', () => {
  const v = board({ earningsPaise: 1824000, paidOutPaise: 0, waitingPaise: 0, availablePaise: 1824000 - 190570 });
  const late = { eventId: 'late', eventTitle: 'The Late Show', hostId: 'h', hostName: 'Respawn Zone', endsAt: null, opensAt: null, salesPaise: 3811400, commissionPaise: 0, includedPaise: 0, refundedPaise: 3811400, earningsPaise: -190570, paidOutPaise: 0, requestedPaise: 0, availablePaise: 0, chargePaise: 190570 };
  const m: HostMoney = { plan: '3+2', feeIncluded: false, account: null, events: [late], readyPaise: null, venue: v, payouts: [], heldPaise: 190570, owesPaise: 0 };
  const parts = whereItIs(v, [], tue, m);
  assert.deepEqual(parts.map((p) => [p.label, p.note, p.paise]), [['Ready to ask', 'Slots that ended 3+ days ago', 1633430], ['Held back', 'For The Late Show’s cancel charge', 190570]]);
  assert.equal(total(parts), 1824000);
  assert.deepEqual(whereItIs(board(), paid, tue, { ...m, heldPaise: undefined }), whereItIs(board(), paid, tue));
});
