import assert from "node:assert/strict";
import { test } from "node:test";
import { languagesBody } from "./app/(console)/events/languages.ts";

test("an event's languages are sent only when the boxes changed", () => {
  const body = (was: string, ...now: string[]) => {
    const f = new FormData();
    f.set("languagesWas", was);
    for (const l of now) f.append("languages", l);
    return languagesBody(f);
  };
  assert.deepEqual(body(""), {});
  assert.deepEqual(body("telugu,english", "telugu", "english"), {});
  assert.deepEqual(body("", "telugu", "english"), { languages: ["telugu", "english"] });
  assert.deepEqual(body("telugu", "none"), { languages: ["none"] });
  assert.deepEqual(body("telugu"), { languages: [] });
});
