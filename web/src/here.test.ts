import assert from "node:assert/strict";
import { test } from "node:test";
import { hereOf } from "./app/(new)/_shell/here.ts";

test("hereOf: an event is under Explore; Home and the rest have no link of their own", () => {
  for (const p of ["/explore", "/event/late-laughs", "/event/book"]) assert.equal(hereOf(p), "/explore", p);
  assert.equal(hereOf("/for-hosts"), "/for-hosts");
  for (const p of ["/", "/home-next", "/careers", "/h/explore", "/explorer", "/account"]) assert.equal(hereOf(p), null, p);
});
