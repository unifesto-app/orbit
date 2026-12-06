import assert from "node:assert/strict";
import { test } from "node:test";
import { joining, safeNext } from "./session.ts";

test("joining: only a sign-in on the way to /onboarding", () => {
  for (const next of ["/onboarding", "/onboarding?utm_source=mail", "/onboarding/"]) assert.equal(joining(next), true, next);
  for (const next of ["/", "/staff", "/onboarding/x", "//evil.example/onboarding", "https://evil.example/onboarding", null]) assert.equal(joining(next), false, String(next));
});

// After sign-in Galaxy goes only to a path on itself, read the way a browser reads it.
test("safeNext keeps paths on Galaxy and drops anything else", () => {
  const cases: [unknown, string][] = [
    ["/hosts/abc?q=1", "/hosts/abc?q=1"],
    ["/", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/\t/evil.example", "/"], // a URL parser drops the tab: //evil.example
    ["/\n/evil.example", "/"],
    // Dot segments fold to a path that starts "//" (found in the review of the Console's copy).
    ["/.//evil.example", "/"],
    ["/x/..//evil.example", "/"],
    ["/%2e//evil.example", "/"],
    ["/./\\evil.example", "/"],
    ["//galaxy.invalid//evil.example", "/"],
    ["/a/./b/../c?x=1", "/a/c?x=1"],
    ["https://evil.example/x", "/"],
    ["javascript:alert(1)", "/"],
    [null, "/"],
  ];
  for (const [given, want] of cases) assert.equal(safeNext(given), want, JSON.stringify(given));
});
