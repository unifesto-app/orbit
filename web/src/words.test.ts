import assert from "node:assert/strict";
import { test } from "node:test";
import { codeTo } from "./app/(pages)/login/words.ts";

// "Confirm it's you" before Delete: the code goes only to the account's own number or email, and a held delete tries
// the email once, so it can't loop.
test("codeTo picks where the Delete check's code goes", () => {
  const phone = "+919876543210";
  const email = "a@example.test";
  const cases: [Parameters<typeof codeTo>, string | null][] = [
    [["needsFresh", undefined, phone, email], phone],
    [["needsFresh", undefined, null, email], email],
    [["held", undefined, phone, email], email],
    [["held", phone, phone, email], email],
    [["held", email, phone, email], null], // the email didn't lift it: an email added since the new phone
    [["held", phone, phone, null], null], // no email: the API's words stand
    [["blocked", undefined, phone, email], null],
    [[undefined, undefined, phone, email], null],
  ];
  for (const [given, want] of cases) assert.equal(codeTo(...given), want, JSON.stringify(given));
});
