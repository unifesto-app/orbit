import assert from "node:assert/strict";
import { test } from "node:test";
import { clean } from "./sentry-clean.ts";

test("an event leaves without its request, user, breadcrumbs, searches or contacts", () => {
  const out = clean({
    request: { url: "https://hq.heyorbit.in/users/42", cookies: { session: "secret" } },
    user: { ip_address: "1.2.3.4" },
    transaction: "GET /users/42",
    breadcrumbs: [{ data: { url: "/galaxy/hosts?q=asha" } }],
    exception: { values: [{ type: "TypeError", value: "GET http://orbit-api:4000/galaxy/people?q=Asha%20Rao&page=2 failed for asha@example.com, +919876543210" }] },
    tags: { route: "/users/[id]", kind: "render" },
  });
  assert.equal(out.exception.values[0]!.value, "GET http://orbit-api:4000/galaxy/people failed for [email], [phone]");
  assert.deepEqual(out.tags, { route: "/users/[id]", kind: "render" });
  assert.doesNotMatch(JSON.stringify(out), /secret|1\.2\.3\.4|asha|42/i);
});

test("a search with an apostrophe, a cause and the SDK's extras are cleaned too", () => {
  const out = clean({
    exception: { values: [{ value: "failed" }, { value: "/galaxy/people?q=Pat%20D'Souza%20Rao&page=2 timed out" }] },
    extra: { sent: ["asha@example.com"] },
  } as { exception: { values: { value: string }[] }; extra: { sent: string[] }; user?: unknown });
  assert.equal(out.exception.values[1]!.value, "/galaxy/people timed out");
  assert.deepEqual(out.extra.sent, ["[email]"]);
});

test("a question in an error's words stays", () => {
  assert.equal(clean({ message: "Is it there? No." } as { message: string; user?: unknown }).message, "Is it there? No.");
});
