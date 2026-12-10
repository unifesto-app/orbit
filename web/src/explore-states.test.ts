import assert from "node:assert/strict";
import { test } from "node:test";
import { counted } from "./app/(home)/explore-next/count.ts";

test("a results heading counts what came back, with + at the cap", () => {
  assert.equal(counted(1, "event", 50), "1 event");
  assert.equal(counted(6, "event", 50), "6 events");
  assert.equal(counted(50, "event", 50), "50+ events");
});
