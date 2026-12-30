import assert from "node:assert/strict";
import { test } from "node:test";
import { apiFetch, safeNext, within } from "./session.ts";

// After sign-in the Console goes only to a path on itself, read the way a browser reads it.
test("safeNext keeps paths on the Console and drops anything else", () => {
  const cases: [unknown, string][] = [
    ["/hosts/abc?q=1", "/hosts/abc?q=1"],
    ["/", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["/\t/evil.example", "/"], // a URL parser drops the tab: //evil.example
    ["/\n/evil.example", "/"],
    // Dot segments fold to a path that starts "//" (review of the Console sign-in).
    ["/.//evil.example", "/"],
    ["/x/..//evil.example", "/"],
    ["/%2e//evil.example", "/"],
    ["/./\\evil.example", "/"],
    ["//console.invalid//evil.example", "/"],
    ["/a/./b/../c?x=1", "/a/c?x=1"],
    ["https://evil.example/x", "/"],
    ["javascript:alert(1)", "/"],
    [null, "/"],
  ];
  for (const [given, want] of cases) assert.equal(safeNext(given), want, JSON.stringify(given));
});

// Uploads (WEB22): a FormData body goes as is, fetch setting the multipart boundary; anything else as JSON.
test("apiFetch: FormData as is, JSON stringified, no body neither; signed in throughout", async () => {
  const seen: { headers: Record<string, string>; body: unknown }[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    seen.push({ headers: init.headers as Record<string, string>, body: init.body });
    return new Response(JSON.stringify({ ok: 1 }), { status: 200 });
  }) as typeof fetch;
  try {
    const form = new FormData();
    form.set("image", new File([new Uint8Array(10)], "a.png", { type: "image/png" }));
    await apiFetch("PUT", "/hosts/h/logo", { body: form, access: "tok" });
    await apiFetch("PATCH", "/hosts/h", { body: { name: "Punchline" }, access: "tok" });
    await apiFetch("GET", "/hosts/h", { access: "tok" });
  } finally {
    globalThis.fetch = real;
  }
  const [up, json, none] = seen;
  assert.equal(up.body instanceof FormData, true);
  assert.equal(up.headers["content-type"], undefined);
  assert.equal(json.headers["content-type"], "application/json");
  assert.equal(json.body, JSON.stringify({ name: "Punchline" }));
  assert.equal(none.headers["content-type"], undefined);
  assert.equal(none.body, undefined);
  for (const s of seen) assert.equal(s.headers.authorization, "Bearer tok");
});

test("within: the answer in time, else the other; a failure is the other", async () => {
  assert.equal(await within(1000, Promise.resolve("read"), "none"), "read");
  assert.equal(await within(5, new Promise<string>(() => {}), "none"), "none");
  assert.equal(await within(1000, Promise.reject<string>(new Error("no")), "none"), "none");
});
