import assert from 'node:assert/strict';
import { test } from 'node:test';

import { barAfterScroll, barSide, lineRoom, onTabAgain, orbCentre, orbNudge, tabAgain } from './tabBar.ts';

test('the orb’s line fits its tab, the hour and the day, and varies with the roll', () => {
  const tuesdayNoon = new Date(2026, 10, 17, 13, 0); // a Tuesday afternoon: only the tab's own lines
  assert.equal(orbNudge('search', tuesdayNoon, 0), 'Can’t find it? Just ask me.');
  assert.equal(orbNudge('index', tuesdayNoon, 0.99), 'Not sure what to do? Ask me.');
  assert.equal(orbNudge('search', tuesdayNoon, 0.99), 'Comedy, runs, jams? Just ask.');
  assert.notEqual(orbNudge('index', tuesdayNoon, 0), orbNudge('index', tuesdayNoon, 0.5));
  const saturdayNight = new Date(2026, 10, 21, 22, 30); // late, on a weekend: both extra lines join
  assert.equal(orbNudge('index', saturdayNight, 0.99), 'Weekend plans? I can help.');
  assert.equal(orbNudge('index', saturdayNight, 0.75), 'Still up? Ask me what’s on late.');
  assert.equal(orbNudge('index', new Date(2026, 10, 17, 9, 0), 0.99), 'Morning! What’s the plan?');
});

test('the orb’s line never takes a third line: a small phone has the shorter ones, and none of them with large text', () => {
  const night = new Date(2026, 10, 17, 22, 0);
  const all = (most: number) => new Set([0, 0.3, 0.6, 0.99].map((roll) => orbNudge('index', night, roll, most)));
  assert.equal(all(lineRoom(402, 1)).size, 4);
  assert.ok(!all(lineRoom(360, 1)).has('Tell me your mood, I’ll find a plan.') && all(lineRoom(360, 1)).has('Still up? Ask me what’s on late.'));
  assert.deepEqual([...all(lineRoom(402, 1.41))].sort(), ['Bored? Ask me what’s on.', 'Not sure what to do? Ask me.']);
  assert.deepEqual([...all(lineRoom(360, 1.41))], [null]);
});

test('the orb stands at the far right of the bar, where the chat spreads from', () => {
  // As drawn: 330 to 382 across on an iPhone, 22 up over its home indicator; 288 to 340 and 36 up on a small Android phone.
  assert.deepEqual(orbCentre(402, 874, 34, true), { x: 356, y: 826 });
  assert.deepEqual(orbCentre(360, 760, 24, false), { x: 314, y: 698 });
  // An open Duo: the bar stops growing and is in the middle, 153 to 455, the orb from 463.
  assert.deepEqual([barSide(669), orbCentre(669, 951, 34, true).x], [154, 489]);
  // On the left edge, 16 under the tabs: both together are in the middle of the screen's height.
  assert.deepEqual(orbCentre(800, 1280, 24, false, 'portrait'), { x: 64, y: 730 });
  assert.deepEqual(orbCentre(1280, 800, 24, false, 'landscape'), { x: 64, y: 490 });
});

test('a tap on the open tab goes up to the top of the page that said so last', () => {
  const went: string[] = [];
  const off = onTabAgain('index', () => went.push('home'));
  tabAgain('index');
  tabAgain('search'); // nothing said for it
  onTabAgain('index', () => went.push('home again'));
  off(); // the page before is gone: its word goes with it, and never the new one's
  tabAgain('index');
  assert.deepEqual(went, ['home', 'home again']);
});

test('the tab bar shrinks scrolling down, opens scrolling up or at the top, and ignores jitter', () => {
  assert.equal(barAfterScroll(300, 12), true);
  assert.equal(barAfterScroll(300, -12), false);
  assert.equal(barAfterScroll(20, 12), false); // near the top it stays open
  assert.equal(barAfterScroll(300, 2), null);
  assert.equal(barAfterScroll(-30, -5), false); // the bounce past the top
});
