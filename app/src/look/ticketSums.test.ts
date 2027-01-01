import assert from 'node:assert/strict';
import { test } from 'node:test';

import { deckHeight, endWidth, guessName, holes, qrStub, sizeFor, STUB, TEAR, ticketCorner, topOf, zigzag } from './ticketSums.ts';

const one = { size: 'title', lines: 1 } as const;
const photo = (...a: Parameters<typeof topOf>) => topOf(...a).photo;

test('the photo gives way and the tear stays, as drawn', () => {
  assert.deepEqual(topOf(TEAR, one), { photo: 200, words: 196 }); // tix-first
  assert.equal(photo(TEAR, { size: 'title', lines: 2 }), 164); // tix-duo-open
  assert.equal(photo(TEAR, { size: 'big', lines: 3 }), 152); // tix-first, a very long name
  assert.equal(photo(666, one), 560); // tix-tablet
  assert.equal(photo(296, one), 190); // tix-claim
  assert.equal(photo(256, one), 150); // book-nopay
  assert.equal(photo(294, one, 1), 170); // tix-big-text
  assert.equal(photo(274, one, 1), 150); // book-big-text
  assert.equal(photo(120, one), 72); // there's always some of it
});

test('a whole ticket is as tall as it’s drawn', () => {
  assert.equal(TEAR + qrStub(168), 562); // tix-first
  assert.equal(TEAR + qrStub(200), 594); // book-free
  assert.equal(84 + qrStub(290), 462); // tix-doors
  assert.equal(666 + qrStub(240), 994); // tix-tablet
  assert.equal(TEAR + 2 * STUB.bought, 418); // book-gone
  assert.equal(84 + 3 * STUB.name, 240); // book-names
});

test('a name goes down to 26 only when 34 would take a third line', () => {
  assert.equal(sizeFor(2), 'title');
  assert.equal(sizeFor(3), 'big');
  assert.deepEqual(guessName('Friday Night Stand-up', 314), one);
  assert.deepEqual(guessName('Friday Night Stand-up', 252), { size: 'title', lines: 2 }); // on an iPhone Duo
  assert.equal(guessName('Anantharamakrishnan’s Evening of Improvised Carnatic Music, Poetry and Stories', 314).size, 'big');
  assert.equal(guessName('', 314).lines, 1);
});

test('corners: full on a tall ticket, less on a lying one', () => {
  assert.equal(ticketCorner(562), 33);
  assert.equal(ticketCorner(140), 33);
  assert.equal(ticketCorner(84), 24);
  assert.equal(ticketCorner(92, 40), 25); // a row in a list
});

test('with large text a lying ticket has room for what it says', () => {
  assert.equal(deckHeight(0), 116); // home-tickets-open
  // Two lines of 28, one of 24 and one of 20, with the gaps between them.
  assert.ok(deckHeight(1) >= 2 * 28 * 1.12 + 4 + 24 * 1.25 + 1 + 20 * 1.3 + 16);
  assert.equal(endWidth(0), 72);
  assert.equal(endWidth(1), 84);
});

test('holes are even, and start and end half a step in', () => {
  const at = holes(322);
  assert.equal(at.length, 23);
  assert.equal(at[0], 7);
  assert.equal(at.at(-1), 315);
});

test('a receipt’s foot has the drawn cuts and closes', () => {
  const cuts = (w: number) => zigzag(w).split('L').length - 2;
  assert.equal(cuts(362), 15); // acct-payments
  assert.equal(cuts(330), 13); // book-codes
  assert.ok(zigzag(362).startsWith('M0 0H362L362 7L337.87 0'));
  assert.ok(zigzag(362).endsWith('L0 0Z'));
});
