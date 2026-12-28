import assert from "node:assert/strict";
import { test } from "node:test";
import { sayAction } from "@orbit/contract";
import { takes } from "./app/(console)/events/questions.ts";

test("a question's Answer column: its choices, or its kind", () => {
  assert.equal(takes({ kind: "choice", choices: ["Veg", "Non-veg", "Jain"] }), "Veg, Non-veg, Jain");
  assert.equal(takes({ kind: "text" }), "Short answer");
  assert.equal(takes({ kind: "yesno" }), "Yes or no");
});

test("Activity says a question was removed, and from whose event", () => {
  const row = { id: "1", at: "2026-12-29T10:00:00Z", action: "events.question", actor: { id: "a", name: "Asha" }, user: null, host: "Punchline", amountPaise: null, reason: "Asks for a phone number" };
  assert.equal(sayAction(row).did, "removed a question from an event of Punchline");
});
