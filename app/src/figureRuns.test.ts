// Run with `pnpm --filter @orbit/app test`.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { figureRuns } from './figureRuns.ts';

test('numbers fall on odd parts and the line joins back whole', () => {
  assert.deepEqual(figureRuns('1,204 followers'), ['', '1,204', ' followers']);
  assert.deepEqual(figureRuns('₹900 before 4 PM on weekdays'), ['', '₹900', ' before ', '4 PM', ' on weekdays']);
  assert.deepEqual(figureRuns('Next free 7:30 pm'), ['Next free ', '7:30 pm', '']);
  assert.deepEqual(figureRuns('See all 3'), ['See all ', '3', '']);
  assert.deepEqual(figureRuns('Show less'), ['Show less']);
  assert.deepEqual(figureRuns('Open at 5.'), ['Open at ', '5', '.']);
});

test('count keeps later numbers in the words', () => {
  const line = '12 events for “2024 fest”';
  assert.deepEqual(figureRuns(line, 1), ['', '12', ' events for “2024 fest”']);
  assert.equal(figureRuns(line, 1).join(''), line);
});
