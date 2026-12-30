import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { font } from '@orbit/mobile/theme';
import { alpha, palette } from '@orbit/tokens';

import { type LiveKept, liveNext, movesOff, newEnough } from './livePlan.ts';

const NOW = Date.parse('2027-01-09T18:48:00+05:30');
const DAY = 86_400_000;
const seven = { link: 'v', key: '7' };
const eight = { link: 'v', key: '8' };
const up = { id: 'A', at: NOW, ...seven };

test('the one up: taken over at a launch, moved on to the next booking, ended, or its start refused', () => {
  assert.deepEqual(liveNext({ gone: {} }, [], seven, NOW), { end: [], start: true, keep: { gone: {} } }); // no `up` before it starts, so a throw isn't a swipe
  assert.deepEqual(liveNext({ up, gone: {} }, ['A', 'Z'], seven, NOW), { end: ['Z'], update: 'A', keep: { up, gone: {} } }); // and a stray
  assert.deepEqual(liveNext({ up, gone: {} }, ['A'], eight, NOW), { end: [], update: 'A', keep: { up: { ...up, ...eight }, gone: {} } });
  const ended = liveNext({ up, gone: {} }, ['A'], null, NOW);
  assert.deepEqual(ended, { end: ['A'], keep: { gone: {} } });
  assert.equal(liveNext(ended.keep, [], seven, NOW).start, true); // ended by the app: free to come back
  const other = { link: 'w', key: '7' };
  assert.deepEqual(liveNext({ up, gone: {} }, ['A'], other, NOW), { end: ['A'], start: true, keep: { gone: {} } }); // its tap can't change, so a new one
});

test('swiped away: not back for that booking, after a relaunch too, for a day; the next one shows', () => {
  const swiped = liveNext({ up, gone: {} }, [], seven, NOW);
  assert.deepEqual(swiped, { end: [], keep: { gone: { 'v|7': NOW } } });
  const again = JSON.parse(JSON.stringify(swiped.keep)) as LiveKept;
  assert.equal(liveNext(again, [], seven, NOW + DAY - 1).start, undefined);
  assert.equal(liveNext(again, [], eight, NOW).start, true);
  assert.deepEqual(liveNext(again, [], null, NOW + DAY).keep, { gone: {} });
  assert.deepEqual(liveNext({ up, gone: {} }, [], null, NOW).keep.gone, { 'v|7': NOW }); // seen while nothing's due
  assert.equal(liveNext({ up, gone: {} }, [], seven, NOW + 8 * 3_600_000).start, true); // iOS ended it, not a swipe: an all-day door's comes back
});

test('gone once what it was for is over: the API ended it, so that isn’t a swipe', () => {
  assert.deepEqual(liveNext({ up, gone: {} }, [], null, NOW, true).keep, { gone: {} });
});

test('an answer is drawn over what’s up only when no push is likely to be newer', () => {
  assert.equal(newEnough(NOW, NOW - 30_000, NOW + 1000), true);
  assert.equal(newEnough(NOW, NOW - 30_000, NOW + 20_000), false); // read, then the app slept or the event was slow to come
  assert.equal(newEnough(NOW - 1000, NOW, NOW), false);
});

test('a pick ends it only when it takes the app to another host or venue than the one it’s about', () => {
  const about = { host: 'v' };
  assert.equal(movesOff(about, 'v', 'v'), false); // their only one, never picked by hand till a push did
  assert.equal(movesOff(about, '', 'v'), false); // the first of several, the same way
  assert.equal(movesOff(about, 'v', 'w'), true);
  assert.equal(movesOff(about, '', 'w'), true);
  assert.equal(movesOff({ host: 'crew' }, 'v', 'v'), false); // Crew's door at another host, their own picked for the first time
});

test('the layouts’ own colours and font are the tokens’ and the theme’s', () => {
  const lookIn = (file: string) => {
    const body = /const look = \{([^}]*)\}/.exec(readFileSync(new URL(file, import.meta.url), 'utf8'))![1]!;
    return Object.fromEntries([...body.matchAll(/(\w+): '([^']*)'/g)].map((m) => [m[1], m[2]]));
  };
  const island = { label: palette.stone, light: palette.stone, soft: alpha(palette.stone, 0.8), pill: alpha(palette.stone, 0.2), face: font.num };
  assert.deepEqual(lookIn('./launch/doorLayout.tsx'), { ground: palette.iris, ink: palette.charcoal, dim: alpha(palette.charcoal, 0.88), button: alpha(palette.charcoal, 0.84), ...island });
  assert.deepEqual(lookIn('./station/dueLayout.tsx'), { ground: palette.indigo, ink: palette.stone, dim: alpha(palette.stone, 0.8), fill: palette.lilac, button: alpha(palette.charcoal, 0.62), ...island });
});
