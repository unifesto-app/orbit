import assert from "node:assert/strict";
import { test } from "node:test";
import { isId, safeNext } from "./session.ts";

test("isId lets only a UUID into an API path", () => {
  assert.ok(isId("e0000000-0000-4000-8000-000000000001"));
  for (const x of ["../../auth/signout", "e0000000-0000-4000-8000-000000000001/x", "", 42, null, undefined, { id: 1 }]) assert.ok(!isId(x), String(x));
});

// After sign-in the site goes only to a path on itself, read the way a browser reads it; anything else is the account page.
test("safeNext keeps paths on the site and drops anything else", () => {
  const cases: [unknown, string][] = [
    ["/hosts/abc?q=1", "/hosts/abc?q=1"],
    ["/", "/"],
    ["//evil.example", "/account"],
    ["/\\evil.example", "/account"],
    ["/\t/evil.example", "/account"], // a URL parser drops the tab: //evil.example
    ["/\n/evil.example", "/account"],
    // Dot segments fold to a path that starts "//" (review of the Console sign-in, which this ports).
    ["/.//evil.example", "/account"],
    ["/x/..//evil.example", "/account"],
    ["/%2e//evil.example", "/account"],
    ["/./\\evil.example", "/account"],
    ["//site.invalid//evil.example", "/account"],
    ["/a/./b/../c?x=1", "/a/c?x=1"],
    ["https://evil.example/x", "/account"],
    ["javascript:alert(1)", "/account"],
    [null, "/account"],
  ];
  for (const [given, want] of cases) assert.equal(safeNext(given), want, JSON.stringify(given));
});
