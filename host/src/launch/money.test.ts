import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { HostEventMoney, HostMoney, HostPayout } from '@orbit/contract';
import { feeTerms } from '@orbit/contract';

import { addsUp, askOf, dayLabel, istDate, momentLabel, payoutRows, planLine, whereItIs } from './money.ts';

const NOW = Date.parse('2026-12-10T12:00:00+05:30');
const ev = (over: Partial<HostEventMoney> = {}): HostEventMoney => ({
  eventId: 'e1', eventTitle: 'Comedy Potluck', hostId: 'h', hostName: 'Punchline', endsAt: '2026-12-01T23:00:00+05:30', opensAt: '2026-12-04T23:00:00+05:30',
  salesPaise: 0, commissionPaise: 0, includedPaise: 0, refundedPaise: 0, earningsPaise: 0, paidOutPaise: 0, requestedPaise: 0, availablePaise: 0,
  ...over,
});
// As the API sends an event: earnings from its sales, available = earnings − paid out − asked, floored at 0.
const sold = (sales: number, refunded: number, plan: '3+2' | '5+0', included: boolean, paid: number, asked: number, over: Partial<HostEventMoney> = {}) => {
  const t = feeTerms(sales, 1, plan, included);
  const inc = included ? t.buyerFeePaise : 0;
  const commission = refunded ? 0 : t.commissionPaise;
  const earnings = sales - commission - inc - refunded;
  return ev({ salesPaise: sales, refundedPaise: refunded, commissionPaise: commission, includedPaise: inc, earningsPaise: earnings, paidOutPaise: paid, requestedPaise: asked, availablePaise: Math.max(0, earnings - paid - asked), ...over });
};
const money = (events: HostEventMoney[], over: Partial<HostMoney> = {}): HostMoney => ({
  plan: '3+2', feeIncluded: false, events, readyPaise: 0, venue: null, payouts: [],
  account: { kind: 'bank', bankName: 'HDFC Bank', last4: '4821', holder: 'Punchline Comedy LLP', state: 'verified', reason: null, until: null },
  ...over,
});
const sumParts = (m: HostMoney) => whereItIs(m, NOW).reduce((n, p) => n + p.paise, 0);
const earned = (m: HostMoney) => m.events.reduce((n, e) => n + e.earningsPaise, 0);

test('the split adds up to the earnings: in the bank, asked, ready, opens later', () => {
  const paid = sold(1_000_000, 0, '3+2', false, 980_000, 0, { eventId: 'a' }); // paid out in full
  const ready = sold(500_000, 0, '3+2', false, 0, 0, { eventId: 'b' }); // open, nothing asked: ready
  const later = sold(800_000, 29_900, '3+2', true, 0, 0, { eventId: 'c', opensAt: '2026-12-14T23:00:00+05:30' });
  const asked = sold(300_000, 0, '5+0', false, 0, 300_000, { eventId: 'd' });
  const m = money([paid, ready, later, asked], { readyPaise: ready.availablePaise });
  const parts = whereItIs(m, NOW);
  assert.deepEqual(parts.map((p) => p.part), ['paid', 'asked', 'ready', 'waiting']);
  assert.equal(sumParts(m), earned(m));
  assert.equal(parts.find((p) => p.part === 'ready')!.paise, 490_000);
  assert.equal(parts.find((p) => p.part === 'waiting')!.note, '1 event, 3 days after each ends');
});

test('an event floored at 0 after refunds came past a payout: the gap is its own part, below 0, and the parts still add up', () => {
  // ₹10,000 paid out, then ₹2,000 refunded: earnings ₹8,000 − ₹10,000 paid = −₹2,000, which the API sends as available 0.
  const short = ev({ eventId: 'a', salesPaise: 1_000_000, refundedPaise: 200_000, earningsPaise: 800_000, paidOutPaise: 1_000_000, availablePaise: 0 });
  const ready = sold(500_000, 0, '5+0', false, 0, 0, { eventId: 'b' });
  const m = money([short, ready], { readyPaise: 500_000 });
  const parts = whereItIs(m, NOW);
  assert.deepEqual(parts.map((p) => [p.part, p.paise]), [['paid', 1_000_000], ['ready', 500_000], ['back', -200_000]]);
  assert.equal(sumParts(m), earned(m));
});

test('what is ready is the API’s readyPaise; the rest of available opens later, so a phone clock never moves money', () => {
  const open = sold(500_000, 0, '5+0', false, 0, 0, { eventId: 'b' });
  const m = money([open], { readyPaise: 0 }); // the server's clock says not yet
  const parts = whereItIs(m, NOW);
  assert.deepEqual(parts.map((p) => [p.part, p.paise]), [['waiting', 500_000]]);
  assert.equal(sumParts(m), earned(m));
});

test('how it adds up: sales − refunded − commission − included fee = your earnings', () => {
  const m = money([sold(1_200_000, 0, '3+2', true, 0, 0, { eventId: 'a' }), sold(299_000, 29_900, '3+2', true, 0, 0, { eventId: 'b' })], { feeIncluded: true });
  const s = addsUp(m);
  assert.equal(s.rows.reduce((n, r) => n + r.paise, 0), s.total);
  assert.equal(s.total, earned(m));
  assert.equal(s.rows[0]!.note, '2 events');
  const plain = money([sold(1_200_000, 0, '5+0', false, 0, 0)], { plan: '5+0' });
  assert.deepEqual(addsUp(plain).rows.map((r) => r.note), ['1 event', null, '0% on your plan', '5%, paid by buyers on top']);
});

test('coupons are said beside the events, already off the sales, and the rows still add up', () => {
  const m = money([sold(1_181_040, 0, '5+0', false, 0, 0, { eventId: 'a', couponPaise: 95_760, tickets: 32 }), sold(299_000, 0, '5+0', false, 0, 0, { eventId: 'b' })], { plan: '5+0' });
  const s = addsUp(m);
  assert.equal(s.rows[0]!.note, '2 events, after ₹957.60 in coupons');
  assert.equal(s.rows[0]!.paise, 1_480_040);
  // Every event that sold sends its count: the tickets, summed; one with no sale has none to count.
  const known = { ...m, events: [...m.events.map((e) => ({ ...e, tickets: e.tickets ?? 1 })), ev({ eventId: 'c' })] };
  assert.equal(addsUp(known).rows[0]!.note, '33 tickets, after ₹957.60 in coupons');
  assert.equal(s.rows.reduce((n, r) => n + r.paise, 0), earned(m));
});

test('Request asks for the API’s readyPaise, and is off once nothing more is ready (Q2)', () => {
  const ready = sold(500_000, 0, '5+0', false, 0, 0);
  assert.deepEqual(askOf(money([ready], { readyPaise: 500_000 }), NOW), { ready: 500_000, line: 'Ready to ask · to HDFC Bank ••4821', label: 'Request ₹5,000', go: 'payout', byEvent: null });
  const after = askOf(money([sold(500_000, 0, '5+0', false, 0, 500_000), sold(100_000, 0, '5+0', false, 0, 0, { eventId: 'n', opensAt: '2026-12-11T23:00:00+05:30' })], { readyPaise: 0 }), NOW);
  assert.deepEqual(after, { ready: 0, line: 'Ready to ask · next opens Fri 11 Dec', label: 'Nothing to ask for yet', go: null, byEvent: null });
  assert.equal(askOf(money([], { account: null }), NOW).go, 'bank');
});

test('one ask across events reads as one payout row; paid ones keep the event and the UTR', () => {
  const p = (over: Partial<HostPayout>): HostPayout => ({ id: 'x', eventId: 'a', eventTitle: 'Comedy Potluck', amountPaise: 100, status: 'requested', utr: null, reason: null, askedAt: '2026-12-10T10:00:00+05:30', at: '2026-12-10T10:00:00+05:30', heldPaise: 0, heldFor: [], ...over });
  const rows = payoutRows(
    [p({ id: '1', amountPaise: 300_000 }), p({ id: '2', eventId: 'b', eventTitle: 'Stand-up Saturday', amountPaise: 200_000 }), p({ id: '3', status: 'paid', utr: '433104512876', amountPaise: 980_000, at: '2026-11-30T10:00:00+05:30' })],
    money([]).account,
    NOW,
  );
  assert.deepEqual(rows.map((r) => [r.title, r.line, r.paise]), [
    ['Asked today', '2 events · to HDFC Bank ••4821', 500_000],
    ['Paid 30 Nov', 'Comedy Potluck · UTR 433104512876', 980_000],
  ]);
});

test('the fee plan row reads a ₹1,200 ticket off feeTerms', () => {
  assert.deepEqual(planLine('5+0', false), { label: '5% from buyers, 0% from you', note: 'On ₹1,200 you keep ₹1,200' });
  assert.deepEqual(planLine('3+2', false), { label: '3% from buyers, 2% from you', note: 'On ₹1,200 you keep ₹1,176' });
});

test('days read as "Mon 18 Jan"', () => {
  assert.equal(dayLabel('2027-01-18'), 'Mon 18 Jan');
  assert.equal(dayLabel('2026-11-23'), 'Mon 23 Nov');
});

test('days turn at midnight India time, and moments read with their hour', () => {
  assert.equal(istDate(Date.parse('2026-12-31T18:29:59Z')), '2026-12-31');
  assert.equal(istDate(Date.parse('2026-12-31T18:30:00Z')), '2027-01-01');
  assert.equal(momentLabel(Date.parse('2026-11-23T23:00:00+05:30')), 'Mon 23 Nov, 11 PM');
  assert.equal(momentLabel(Date.parse('2026-11-24T00:30:00+05:30')), 'Tue 24 Nov, 12:30 AM');
});

test('a refund after an ask still open (nothing paid out) is named for the ask', () => {
  const short = ev({ salesPaise: 1_000_000, refundedPaise: 200_000, earningsPaise: 800_000, requestedPaise: 1_000_000, availablePaise: 0 });
  const m = money([short], { readyPaise: 0 });
  assert.deepEqual(whereItIs(m, NOW).map((p) => [p.label, p.paise]), [['Asked, on its way', 1_000_000], ['Refunded after an ask', -200_000]]);
  assert.equal(sumParts(m), earned(m));
});

test('money left on an event whose ask is open, and an event with no end yet, open later', () => {
  const held = sold(500_000, 0, '5+0', false, 0, 300_000, { eventId: 'a' }); // ₹2,000 left after a part ask
  const noEnd = sold(100_000, 0, '5+0', false, 0, 0, { eventId: 'b', endsAt: null, opensAt: null });
  const m = money([held, noEnd], { readyPaise: 0 });
  const later = whereItIs(m, NOW).find((p) => p.part === 'waiting')!;
  assert.deepEqual([later.paise, later.note], [300_000, '2 events, 3 days after each ends, or once its ask is paid']);
  assert.equal(sumParts(m), earned(m));
});

test('a Venue host (readyPaise null) asks event by event; its split has no ready part and still adds up', () => {
  const open = sold(500_000, 0, '5+0', false, 0, 0, { eventId: 'a', eventTitle: 'Quiz night' });
  const asked = sold(400_000, 0, '5+0', false, 0, 100_000, { eventId: 'b', eventTitle: 'Open mic' });
  const soon = sold(200_000, 0, '5+0', false, 0, 0, { eventId: 'c', eventTitle: 'Retro night', opensAt: '2026-12-11T23:00:00+05:30' });
  const noEnd = sold(100_000, 0, '5+0', false, 0, 0, { eventId: 'd', eventTitle: 'Draft', endsAt: null, opensAt: null });
  const m = money([open, asked, soon, noEnd], { readyPaise: null });
  const parts = whereItIs(m, NOW);
  assert.deepEqual(parts.map((p) => [p.label, p.paise]), [['Asked, on its way', 100_000], ['Not asked for yet', 1_100_000]]);
  assert.equal(sumParts(m), earned(m));
  const ask = askOf(m, NOW);
  assert.deepEqual(ask.byEvent, [
    { eventId: 'a', title: 'Quiz night', note: 'Ready to ask', paise: 500_000, go: true },
    { eventId: 'b', title: 'Open mic', note: 'Once its ask is paid', paise: 300_000, go: false },
    { eventId: 'c', title: 'Retro night', note: 'Opens Fri 11 Dec', paise: 200_000, go: false },
    { eventId: 'd', title: 'Draft', note: 'Opens 3 days after it ends', paise: 100_000, go: false },
  ]);
  assert.equal(askOf(money([open], { readyPaise: null, account: null }), NOW).byEvent![0]!.go, false); // Add where you get paid first
  assert.equal(askOf(money([open]), NOW).byEvent, null); // an event host asks once, across events
});

test('Request is live with an account still being checked: the payout sheet says what waits (MoneySign)', () => {
  const checking = { kind: 'bank' as const, bankName: 'ICICI Bank', last4: '0193', holder: 'Laugh Lab', state: 'checking' as const, reason: null, until: '2026-12-11T12:00:00+05:30' };
  const a = askOf(money([sold(538_200, 0, '5+0', false, 0, 0)], { readyPaise: 538_200, account: checking }), NOW);
  assert.deepEqual([a.line, a.label, a.go], ['Ready to ask · to ICICI Bank ••0193', 'Request ₹5,382', 'payout']);
  assert.equal(askOf(money([], { readyPaise: 538_200, account: { ...checking, state: 'rejected' } }), NOW).go, 'bank');
});

test('how it adds up shows the rate when it gives the API’s commission exactly, else says it’s per ticket', () => {
  const exact = money([sold(1_200_000, 0, '3+2', false, 0, 0)]);
  assert.equal(addsUp(exact).rows[2]!.note, '2% of ₹12,000, after refunds');
  // ₹598 of sales whose commission, summed per ticket, is ₹11.98: 2% of ₹598 in one go (₹11.96) isn't the API's figure.
  const perTicket = money([ev({ salesPaise: 59_800, commissionPaise: 1_198, earningsPaise: 58_602, availablePaise: 58_602 })]);
  assert.equal(addsUp(perTicket).rows[2]!.note, 'On each ticket, after refunds');
});

test('a Venue host’s slot payouts stay out of Event Partner’s split notes and Payouts', () => {
  const p = (over: Partial<HostPayout>): HostPayout => ({ id: 'x', eventId: null, eventTitle: null, amountPaise: 100, status: 'paid', utr: 'SLOT000001', reason: null, askedAt: '2026-12-01T10:00:00+05:30', at: '2026-12-02T10:00:00+05:30', heldPaise: 0, heldFor: [], ...over });
  const payouts = [
    p({ id: 's2', status: 'requested', utr: null, askedAt: '2026-12-09T10:00:00+05:30' }), // slot money, asked
    p({ id: 'e1', eventId: 'a', eventTitle: 'Quiz night', amountPaise: 500_000, utr: '433104512876', askedAt: '2026-12-05T10:00:00+05:30', at: '2026-12-06T10:00:00+05:30' }),
    p({ id: 's1' }), // slot money, paid
  ];
  const m = money([sold(500_000, 0, '5+0', false, 500_000, 0, { eventId: 'a' })], { readyPaise: null, payouts });
  const parts = whereItIs(m, NOW);
  assert.deepEqual(parts.map((x) => [x.label, x.note]), [['In your bank', 'Paid out in 1 payout']]); // no slot ask, no slot payout
  assert.deepEqual(payoutRows(payouts, m.account, NOW).map((r) => r.key), ['e1']);
});

test('a rejected account’s line doesn’t name it', () => {
  const rejected = { kind: 'bank' as const, bankName: 'ICICI Bank', last4: '0193', holder: 'Laugh Lab', state: 'rejected' as const, reason: 'Name differs', until: null };
  assert.equal(askOf(money([], { readyPaise: 538_200, account: rejected }), NOW).line, 'Ready to ask');
});

// B50, the boards' sample (event-partner-canvas MoneyOwes, MoneyNetted; owner's Choice 2): Punchline on 5% + 0%, The
// Late Show cancelled, ₹38,114 back to buyers and its ₹1,905.70 charge off the earnings: ₹2,44,849 − ₹39,611 − ₹1,905.70.
const OPENS_LATER = '2026-12-11T23:00:00+05:30'; // Fri 11 Dec
const punchline = (asked: boolean, cancelledAs: 'host' | 'orbit' = 'host') => [
  sold(980_000, 0, '5+0', false, 980_000, 0, { eventId: 'a' }),
  sold(1_250_000, 0, '5+0', false, 1_250_000, 0, { eventId: 'b' }),
  // ₹51,458 ready, asked this morning (owes) or ready, less the charge (netted: the API took it off the newest)
  sold(3_000_000, 0, '5+0', false, 0, asked ? 3_000_000 : 0, { eventId: 'c', availablePaise: asked ? 0 : 3_000_000 - 190_570 }),
  sold(2_145_800, 0, '5+0', false, 0, asked ? 2_145_800 : 0, { eventId: 'd' }),
  sold(5_000_000, 0, '5+0', false, 0, 0, { eventId: 'e', opensAt: OPENS_LATER }),
  sold(4_000_000, 0, '5+0', false, 0, 0, { eventId: 'f', opensAt: '2026-12-14T23:00:00+05:30' }),
  sold(4_297_700, 149_700, '5+0', false, 0, 0, { eventId: 'g', opensAt: '2026-12-15T23:00:00+05:30' }),
  ev({ eventId: 'late', eventTitle: 'The Late Show', opensAt: '2026-12-20T23:00:00+05:30', salesPaise: 3_811_400, refundedPaise: 3_811_400, earningsPaise: -190_570, chargePaise: 190_570, cancelledAs }),
];

test('B50 owing (MoneyOwes): asked this morning, then the cancel: − ₹1,905.70 owed, off what opens Fri 11 Dec; the split adds up to ₹2,03,332.30', () => {
  const m = money(punchline(true), { plan: '5+0', readyPaise: 0, heldPaise: 0, owesPaise: 190_570 });
  assert.equal(earned(m), 20_333_230);
  assert.deepEqual(whereItIs(m, NOW).map((p) => [p.part, p.paise, p.note]), [
    ['paid', 2_230_000, 'Paid out in 0 payouts'],
    ['asked', 5_145_800, 'By bank transfer'],
    ['waiting', 13_148_000, '3 events, 3 days after each ends'],
    ['owes', -190_570, 'The Late Show’s cancel charge'],
  ]);
  assert.equal(sumParts(m), 20_333_230);
  const ask = askOf(m, NOW);
  assert.deepEqual([ask.owes, ask.line, ask.label, ask.go], [190_570, 'You owe Orbit · comes off what opens Fri 11 Dec', 'Nothing to ask for yet', null]);
});

test('B50 netted (MoneyNetted): ready covers it, ₹51,458 − ₹1,905.70 = ₹49,552.30 to ask, the math in the ready note', () => {
  const m = money(punchline(false), { plan: '5+0', readyPaise: 4_955_230, heldPaise: 190_570, owesPaise: 0 });
  const parts = whereItIs(m, NOW);
  assert.deepEqual(parts.map((p) => [p.part, p.paise]), [['paid', 2_230_000], ['ready', 4_955_230], ['waiting', 13_148_000]]);
  assert.equal(parts[1]!.note, 'Less ₹1,905.70 for The Late Show');
  assert.equal(sumParts(m), 20_333_230);
  const ask = askOf(m, NOW);
  assert.deepEqual([ask.owes, ask.line, ask.label], [undefined, 'Ready to ask · to HDFC Bank ••4821', 'Request ₹49,552.30']);
});

test('B50 How it adds up: the cancel charge is its own line, so sales − refunded − commission − fee − charge = earnings', () => {
  for (const [as, note] of [['host', 'The Late Show, cancelled'], ['orbit', 'The Late Show, cancelled by Orbit']] as const) {
    const sum = addsUp(money(punchline(true, as), { plan: '5+0', owesPaise: 190_570 }));
    assert.deepEqual(sum.rows.map((r) => r.paise), [24_484_900, -3_961_100, -0, -0, -190_570]);
    assert.deepEqual(sum.rows[4], { label: 'Cancel charge', note, paise: -190_570 });
    assert.equal(sum.total, 20_333_230);
    assert.equal(sum.rows.reduce((n, r) => n + r.paise, 0), sum.total);
  }
});

test('B50 a charged event below 0 after a payout: owed, the refunds past the payout, and slot money each a part; still adds up', () => {
  // ₹1,000 paid out, then cancelled: ₹1,000 refunded and ₹50 charged, earnings − ₹50; nothing covers it: owes ₹50.
  const x = ev({ eventId: 'x', eventTitle: 'Gig', salesPaise: 100_000, refundedPaise: 100_000, earningsPaise: -5_000, paidOutPaise: 100_000, chargePaise: 5_000, cancelledAs: 'host' });
  const m = money([x], { readyPaise: 0, owesPaise: 5_000, heldPaise: 0 });
  assert.deepEqual(whereItIs(m, NOW).map((p) => [p.part, p.label, p.paise]), [
    ['paid', 'In your bank', 100_000],
    ['back', 'Refunded after a payout', -100_000],
    ['owes', 'You owe Orbit', -5_000],
  ]);
  assert.equal(sumParts(m), earned(m));
  // A Venue host, as API2 sends it: the hold took the due event's ₹1,000 first (its available 0, not in heldPaise), then
  // ₹905.70 of slot money (heldPaise), which isn't in these events.
  const late = ev({ eventId: 'late', eventTitle: 'The Late Show', salesPaise: 3_811_400, refundedPaise: 3_811_400, earningsPaise: -190_570, chargePaise: 190_570 });
  const v = money([late, sold(100_000, 0, '5+0', false, 0, 0, { eventId: 'y', availablePaise: 0 })], { readyPaise: null, heldPaise: 90_570, owesPaise: 0 });
  assert.deepEqual(whereItIs(v, NOW).map((p) => [p.part, p.paise, p.note]), [['slot', -90_570, 'The Late Show’s cancel charge']]);
  assert.equal(sumParts(v), earned(v));
});

test('B50 fields absent or 0: Money reads exactly as before', () => {
  const evs = [sold(1_000_000, 0, '3+2', false, 980_000, 0, { eventId: 'a' }), sold(500_000, 0, '3+2', false, 0, 0, { eventId: 'b' })];
  const before = money(evs, { readyPaise: 490_000 });
  const after = money(evs.map((e) => ({ ...e, chargePaise: 0, cancelledAs: null })), { readyPaise: 490_000, heldPaise: 0, owesPaise: 0 });
  assert.deepEqual(whereItIs(after, NOW), whereItIs(before, NOW));
  assert.deepEqual(addsUp(after), addsUp(before));
  assert.deepEqual(askOf(after, NOW), askOf(before, NOW));
  assert.equal(addsUp(before).rows.length, 4);
});

test('B50 two charged events: the notes name them as two, never “events’s”', () => {
  const a = ev({ eventId: 'l1', eventTitle: 'The Late Show', salesPaise: 100_000, refundedPaise: 100_000, earningsPaise: -5_000, chargePaise: 5_000, cancelledAs: 'host' });
  const b = ev({ eventId: 'l2', eventTitle: 'Open Mic', salesPaise: 60_000, refundedPaise: 60_000, earningsPaise: -3_000, chargePaise: 3_000, cancelledAs: 'orbit' });
  const m = money([a, b], { readyPaise: 0, heldPaise: 0, owesPaise: 8_000 });
  assert.deepEqual(whereItIs(m, NOW).map((p) => [p.part, p.paise, p.note]), [['owes', -8_000, '2 cancelled events’ charges']]);
  assert.equal(sumParts(m), earned(m));
  assert.deepEqual(addsUp(m).rows[4], { label: 'Cancel charge', note: '2 events cancelled, 1 by Orbit', paise: -8_000 });
});

test('B50 partly covered: ₹500 ready held, ₹200 still owed; Ready shows nothing, Request off, everything adds up', () => {
  // Ready event ₹500, then a ₹700 charge: the API holds all ₹500 (its available 0, heldPaise 500) and the host owes ₹200.
  const c = sold(50_000, 0, '5+0', false, 0, 0, { eventId: 'c', availablePaise: 0 });
  const late = ev({ eventId: 'late', eventTitle: 'The Late Show', opensAt: OPENS_LATER, salesPaise: 1_400_000, refundedPaise: 1_400_000, earningsPaise: -70_000, chargePaise: 70_000, cancelledAs: 'host' });
  const m = money([c, late], { plan: '5+0', readyPaise: 0, heldPaise: 50_000, owesPaise: 20_000 });
  assert.deepEqual(whereItIs(m, NOW).map((p) => [p.part, p.paise]), [['owes', -20_000]]);
  assert.equal(sumParts(m), -20_000);
  assert.equal(earned(m), -20_000);
  const sum = addsUp(m);
  assert.equal(sum.rows.reduce((n, r) => n + r.paise, 0), sum.total);
  const ask = askOf(m, NOW);
  assert.deepEqual([ask.owes, ask.line, ask.label, ask.go], [20_000, 'You owe Orbit · comes off what opens next', 'Nothing to ask for yet', null]);
});

test('B50 the ready note has no count with a hold: one can swallow a whole ready event', () => {
  // A ₹500 and B ₹10,000 ready, ₹700 charged: the API holds ₹500 of A and ₹200 of B; ₹9,800 to ask.
  const late = ev({ eventId: 'late', eventTitle: 'The Late Show', salesPaise: 1_400_000, refundedPaise: 1_400_000, earningsPaise: -70_000, chargePaise: 70_000 });
  const m = money([sold(50_000, 0, '5+0', false, 0, 0, { eventId: 'a', availablePaise: 0 }), sold(1_000_000, 0, '5+0', false, 0, 0, { eventId: 'b', availablePaise: 980_000 }), late], { readyPaise: 980_000, heldPaise: 70_000, owesPaise: 0 });
  assert.deepEqual(whereItIs(m, NOW).map((p) => [p.part, p.paise, p.note]), [['ready', 980_000, 'Less ₹700 for The Late Show']]);
  assert.equal(sumParts(m), earned(m));
});
