// Hide amounts never hides what someone is about to confirm (EVENT34). Hiding is the default (@orbit/mobile/parts), so one
// `show` lost from a sheet would mask its amount with everything else green: each is pinned here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const SHOWN: Record<string, RegExp[]> = {
  payout: [/<Amount big show/, /<Wide show label=\{v\.label\}/, /<Figures show>\{`Up to/, /<Figures show>\{v\.under\}/],
  refund: [/<Amount big show/, /<Wide\s+show\s+label=\{busy \? 'Refunding/, /<Figures show>\{r\.note\}/, /<Figures show>\{r\.amount\}/],
  cancel: [/<Wide show label=\{busy \? 'Cancelling/, /<Figures show>\{r\.note\}/, />\{r\.amount\}<\/Text>/, />\{group\.total\.amount\}<\/Text>/],
  walkin: [/figs\(cash\(paise\), true\)/],
  feeplan: [/<Figures show>\{sum\}/, />\{value\}<\/Text>/],
};

test('the amounts a sheet confirms always show', () => {
  for (const [sheet, parts] of Object.entries(SHOWN)) {
    const src = readFileSync(new URL(`app/${sheet}.tsx`, import.meta.url), 'utf8');
    for (const part of parts) assert.match(src, part, sheet);
  }
});
