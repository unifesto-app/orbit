import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { type TestContext, test } from 'node:test';

import { type DoorSale, feeTerms, qr } from '@orbit/contract';
import type { Result } from '@orbit/mobile/api';

import { cardText, toneOf } from './door.ts';
import { buzzes, closes, doorQr, doorUrl, EVERY_MS, fewest, follower, most, NO_SIGNAL, paidSays, pickNow, readAs, refusedSale, saysOf, seenSale, setPick, SLOW_MS, sold, sumOf, type Ticket, totalOf, typeLine, wentBack } from './doorSale.ts';

const type = (o: Partial<Ticket> = {}): Ticket => ({ id: 'a', name: 'General', pricePaise: 29_900, max: 10, left: 9, ...o });
const LINK = 'AbCdEfGhIjKlMnOpQrStUvWxYz012345';
const BASE = { id: 's1', link: LINK, ticketType: { id: 'a', name: 'General' }, quantity: 2, breakdown: { pricePaise: 59_800, feePaise: 2_990, feeIncluded: false, amountPaise: 62_790 } };
const guest = (admitted = 0) => ({ id: 'b1', name: 'Neha Joshi', quantity: 2, admitted, checkedInAt: null });
const waiting: DoorSale = { ...BASE, state: 'waiting' };
const ended: DoorSale = { ...BASE, state: 'ended' };
const paying = (payer: string | null = 'Neha'): DoorSale => ({ ...BASE, state: 'paying', payer });
const failed = (payer: string | null = 'Neha'): DoorSale => ({ ...BASE, state: 'failed', payer });
const paid: DoorSale = { ...BASE, state: 'paid', guest: guest() };
const refunded: DoorSale = { ...BASE, state: 'refunded', payer: 'Neha', reason: 'fewLeft' };
const ok = (data: DoorSale): Result<DoorSale> => ({ ok: true, data });
const OFF: Result<DoorSale> = { ok: false, status: 0, error: { error: 'offline', message: 'x' } };
const says = (sale: DoorSale, after = 0) => saysOf({ sale, since: 0, now: after });

test('the only type is picked with 1, and never goes to none; several start with nothing picked', () => {
  assert.deepEqual(pickNow([type()], null), { id: 'a', n: 1 });
  assert.equal(fewest([type()]), 1);
  assert.deepEqual(setPick([type()], type(), 0), { id: 'a', n: 1 });
  assert.equal(pickNow([type(), type({ id: 'b' })], null), null);
  assert.equal(fewest([type(), type({ id: 'b' })]), 0);
  assert.equal(pickNow([], null), null);
});

test('never past what a QR takes or what’s left, a fresh read included', () => {
  assert.deepEqual(setPick([type({ max: 4 })], type({ max: 4 }), 5), { id: 'a', n: 4 });
  assert.deepEqual(setPick([type({ left: 3 })], type({ left: 3 }), 5), { id: 'a', n: 3 });
  assert.equal(most(type({ left: null })), 10);
  assert.deepEqual(pickNow([type({ left: 1 })], { id: 'a', n: 4 }), { id: 'a', n: 1 });
  assert.equal(most(type({ max: 1 })), 1); // 18+ and 21+: the API's max is 1
  assert.deepEqual(setPick([type({ max: 1 })], type({ max: 1 }), 2), { id: 'a', n: 1 });
});

test('a + on another type moves the pick there; − to nothing picks none', () => {
  const [a, b] = [type(), type({ id: 'b', name: 'Front row' })];
  assert.deepEqual(setPick([a, b], b, 1), { id: 'b', n: 1 });
  assert.equal(setPick([a, b], b, 0), null);
});

test('sold out: never picked, even gone meanwhile', () => {
  assert.equal(most(type({ left: 0 })), 0);
  assert.equal(pickNow([type({ left: 0 })], null), null);
  assert.equal(pickNow([type({ left: 0 }), type({ id: 'b' })], { id: 'a', n: 2 }), null);
  assert.equal(pickNow([type({ id: 'b' }), type({ id: 'c' })], { id: 'a', n: 2 }), null); // the type went
});

test('a type’s line', () => {
  assert.equal(typeLine(type()), '₹299 · 9 left');
  assert.equal(typeLine(type({ left: null })), '₹299');
  assert.equal(typeLine(type({ left: 0 })), 'Sold out');
  assert.equal(typeLine(type({ pricePaise: 0 })), 'Free · 9 left');
  assert.equal(typeLine(type({ pricePaise: 0, left: null })), 'Free');
});

test('the sum is feeTerms’, on both plans, on top and included; none when free', () => {
  assert.deepEqual(sumOf({ feePlan: '5+0', feeIncluded: false }, type(), 2), { math: '2 × ₹299', price: '₹598', fee: { rate: '5%', amount: '₹29.90' }, total: '₹627.90' });
  assert.deepEqual(sumOf({ feePlan: '3+2', feeIncluded: false }, type(), 2)?.fee, { rate: '3%', amount: '₹17.94' });
  const paise = (s: string) => Math.round(Number(s.replace(/[₹,]/g, '')) * 100);
  for (const feePlan of ['3+2', '5+0'] as const)
    for (const feeIncluded of [false, true])
      for (const n of [1, 3]) {
        const f = feeTerms(29_900, n, feePlan, feeIncluded);
        const s = sumOf({ feePlan, feeIncluded }, type(), n)!;
        assert.equal(paise(s.total), f.amountPaise);
        assert.equal(paise(s.price), f.pricePaise);
        assert.equal(s.fee && paise(s.fee.amount), feeIncluded ? null : f.buyerFeePaise);
        if (feeIncluded) assert.equal(s.total, s.price);
      }
  assert.equal(sumOf({ feePlan: '5+0', feeIncluded: false }, type({ pricePaise: 0 }), 2), null);
});

test('a refusal goes by its status, in the API’s words: tooMany is both a 409 and a 429', () => {
  const no = (status: number, message: string, error = 'tooMany') => refusedSale({ status, error: { error, message } });
  assert.deepEqual(no(409, 'Up to 4 of these at a time.'), { why: 'Up to 4 of these at a time.', reread: true });
  assert.deepEqual(no(429, 'Too many QRs. Try again in an hour.'), { why: 'Too many QRs. Try again in an hour.', reread: true });
  assert.equal(no(409, "This ticket isn't on sale yet.", 'notOpen').why, 'This ticket isn’t on sale yet.');
  assert.deepEqual(no(0, 'x', 'offline'), { why: NO_SIGNAL, reread: false });
  assert.equal(no(502, 'Something went wrong.', 'server').reread, false);
});

test('the QR: the address, dark modules only, and four modules of quiet all round', () => {
  assert.equal(doorUrl(LINK), `https://heyorbit.in/door/${LINK}`);
  const q = doorQr(LINK);
  const n = qr(doorUrl(LINK)).length;
  assert.equal(q.at, 4);
  assert.equal(q.size, n + 8);
  assert.ok(q.path.startsWith('M0 0h7')); // the finder's corner, so the box starts 4 before it
  assert.ok(Math.min(288, 320 - 40) / q.size >= 6); // points a module on the narrowest phone
});

test('every state: its words, colour and buttons', () => {
  assert.deepEqual(says(waiting), { word: 'Waiting for them to scan', tone: 'in', qr: true });
  assert.deepEqual(says(paying()), { word: 'Neha is paying', line: 'On their own phone', tone: 'in' });
  assert.deepEqual(says(failed()), { word: 'Neha’s payment didn’t go through', line: 'They can try again on their phone.', tone: 'amber' });
  assert.deepEqual(says(ended), { word: 'This QR has run out', tone: 'amber', again: true });
  assert.equal(says(paying(null)).word, 'They’re paying');
  assert.equal(says(failed(null)).word, 'Their payment didn’t go through');
  assert.equal(says(paying(null), SLOW_MS + 1).line, 'Scan others. Their ticket works once it’s paid.');
  for (const s of [paying(), failed(), ended]) assert.ok(!says(s).qr); // the QR goes, so nobody else can use it
});

test('not paid after 60 seconds of paying, counted again after a failed try', () => {
  assert.equal(says(paying(), SLOW_MS).word, 'Neha is paying');
  assert.deepEqual(says(paying(), SLOW_MS + 1), { word: 'Not paid yet', line: 'Scan others. Neha’s ticket works once it’s paid.', tone: 'amber' });
  let s = seenSale(null, ok(waiting), 0)!;
  s = seenSale(s, ok(paying()), 500_000)!;
  assert.equal(s.since, 500_000); // not since the QR went up
  s = seenSale(s, OFF, 550_000)!;
  s = seenSale(s, ok(paying()), 561_000)!;
  assert.equal(saysOf(s).word, 'Not paid yet');
  s = seenSale(seenSale(s, ok(failed()), 562_000), ok(paying()), 564_000)!;
  assert.equal(saysOf(s).word, 'Neha is paying');
});

test('a read that fails changes nothing shown', () => assert.deepEqual(seenSale({ sale: waiting, since: 1, now: 1 }, OFF, 9), { sale: waiting, since: 1, now: 9 }));

test('X closes a QR nobody has, and only puts the rest aside', () => {
  assert.deepEqual([waiting, paying(), failed(), paid, refunded, ended].map(closes), [true, false, false, false, false, false]);
});

test('felt once, as it fails or runs out', () => {
  assert.equal(buzzes(paying(), failed()), true);
  assert.equal(buzzes(waiting, ended), true);
  assert.equal(buzzes(failed(), failed()), false);
  assert.equal(buzzes(waiting, paying()), false);
});

test('paid: the In card with what they paid, and the counts with their seats', () => {
  assert.equal(totalOf(paid), '₹627.90');
  const card = (s: DoorSale) => cardText({ kind: 'in', guest: guest(2), before: 0, paid: paidSays(s) }, String);
  assert.deepEqual(card(paid), { word: 'Neha + 1 · 2 of 2 in', line: 'Neha Joshi · paid ₹627.90' });
  assert.equal(card({ ...paid, breakdown: null }).line, 'Neha Joshi · 2 tickets');
  assert.deepEqual(sold({ booked: 33, in: 20, minAge: null }, guest()), { booked: 35, in: 20, minAge: null });
  assert.deepEqual(sold({ booked: 33, in: 20 }, guest(2)), { booked: 35, in: 22 }); // in at another door
});

test('the money went back: red, with why', () => {
  const words = ['fewLeft', 'booked', 'doorLate', 'tooYoung', undefined].map((r) => cardText(wentBack(r), String));
  assert.deepEqual(words.map((w) => w.word), ['Sold out', 'They already have a ticket', 'Paid too late', 'Not booked', 'Not booked']);
  assert.ok(words.every((w) => w.line === 'Their money is on its way back.'));
  assert.equal(toneOf(wentBack('fewLeft')), 'red');
});

// ---------- Following a sale ----------

const flush = () => new Promise<void>((r) => setImmediate(r));
/** A follower over reads answered by hand, with what it told. */
function follow(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const out: ((r: Result<DoorSale>) => void)[] = [];
  const told: string[] = [];
  let reads = 0;
  const f = follower(waiting, () => (reads++, new Promise((r) => out.push(r))), (r) => told.push(r.ok ? r.data.state : 'off'));
  return {
    f, told, reads: () => reads,
    tick: async (ms = EVERY_MS) => (t.mock.timers.tick(ms), await flush()),
    answer: async (r: Result<DoorSale>) => (out.shift()!(r), await flush()),
  };
}

test('reads 2 seconds after each answer, never two at once, and goes on after one that fails', async (t) => {
  const x = follow(t);
  x.f.start();
  x.f.start();
  await x.tick(EVERY_MS - 1);
  assert.equal(x.reads(), 0);
  await x.tick(1);
  assert.equal(x.reads(), 1);
  await x.tick(60_000); // a slow answer: no second read meanwhile
  x.f.stop();
  x.f.start(); // the app went behind and came back while it was out
  await x.tick(60_000);
  assert.equal(x.reads(), 1);
  await x.answer(OFF);
  await x.tick();
  assert.equal(x.reads(), 2);
  await x.answer(ok(failed()));
  await x.tick();
  assert.equal(x.reads(), 3); // failed: they can try again, so it goes on
  assert.deepEqual(x.told, ['off', 'failed']);
});

test('paid is told once, whatever stops and starts come after', async (t) => {
  const x = follow(t);
  x.f.start();
  await x.tick();
  await x.answer(ok(paid));
  for (let i = 0; i < 3; i++) {
    x.f.stop();
    x.f.start();
    await x.tick();
  }
  assert.deepEqual(x.told, ['paid']);
  assert.equal(x.reads(), 1);
});

test('refunded and ended stop the reads too', async (t) => {
  for (const s of [refunded, ended]) {
    const x = follow(t);
    x.f.start();
    await x.tick();
    await x.answer(ok(s));
    await x.tick();
    assert.equal(x.reads(), 1);
    t.mock.timers.reset();
  }
});

test('a sale that’s gone, or a door that’s closed, reads as run out and stops; other refusals go on', async (t) => {
  const no = (status: number): Result<DoorSale> => ({ ok: false, status, error: { error: 'x', message: 'x' } });
  assert.deepEqual(readAs(no(404), paying()), ok(ended)); // no payer left on it
  assert.equal(says(ended).word, 'This QR has run out');
  for (const r of [no(500), no(409), OFF, ok(paid)]) assert.equal(readAs(r, waiting), r);
  const x = follow(t);
  x.f.start();
  await x.tick();
  await x.answer(no(500));
  await x.tick();
  await x.answer(no(404));
  await x.tick();
  assert.deepEqual(x.told, ['off', 'ended']);
  assert.equal(x.reads(), 2);
});

test('put aside, a late paid answer lets nobody in; stopped, it’s read again once back', async (t) => {
  const x = follow(t);
  x.f.start();
  await x.tick();
  x.f.stop();
  await x.answer(ok(paid)); // the app is behind
  assert.deepEqual(x.told, []);
  x.f.start();
  await x.tick();
  x.f.drop();
  await x.answer(ok(paid)); // X
  x.f.start();
  await x.tick();
  assert.deepEqual(x.told, []);
  assert.equal(x.reads(), 2);
});

// ---------- Around it ----------

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('Play Partner’s walk-in is its own: cash at the counter, no QR and no door sale', () => {
  const walkin = src('../app/walkin.tsx');
  assert.match(walkin, /cash\(paise\)/);
  assert.match(walkin, /await place\(\{/);
  for (const theirs of ['../app/walkin.tsx', '../app/checkin.tsx']) assert.doesNotMatch(src(theirs), /doorSale|doorWalkIn|door-sales/);
});

test('the link is only ever drawn: never logged, spoken or in a route', () => {
  const screen = src('../doorWalkIn.tsx');
  assert.doesNotMatch(screen, /console\.|router\./);
  assert.equal(screen.match(/sale\.link/g)?.length, 1);
});
