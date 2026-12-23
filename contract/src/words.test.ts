import assert from "node:assert/strict";
import { test } from "node:test";

import { kindName } from "./words.ts";

test("a notice kind reads as words", () => {
  assert.equal(kindName("hostAnnouncement"), "Host announcement");
  assert.equal(kindName("staffHeavyPaging"), "Staff heavy paging");
  assert.equal(kindName("welcome"), "Welcome"); // one word: only capitalised
});
