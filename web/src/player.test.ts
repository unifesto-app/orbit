import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

// Hear them first (APP24): the privacy page says nothing loads from Spotify, YouTube or Instagram before the tap.
test("the player loads only once it's tapped, from readClip's address, and stops when its page is left", () => {
  const src = readFileSync(new URL("./app/(new)/_host/player.tsx", import.meta.url), "utf8");
  assert.match(src, /useState\(false\)/);
  assert.match(src, /\{playing && \(\s*<iframe/);
  assert.equal(src.match(/<iframe/g)?.length, 1);
  assert.match(src, /src=\{clip\.embed\}/);
  assert.match(src, /useLayoutEffect\(\(\) => \(\) => setPlaying\(false\), \[\]\)/);
});
