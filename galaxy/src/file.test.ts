import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { CLIENT_HEADER } from "@orbit/contract";
import { relay } from "./file.ts";
import { API_URL } from "./session.ts";

// A signed PDF passed through from the API: the token and the visitor's address go, only the file's own headers come
// back, never cached; signed out goes to sign-in, and anything else is a plain 404 or 502.
const req = (xff?: string) => new Request("https://galaxy.test/documents/nda/pdf/1", { headers: xff ? { "x-forwarded-for": xff } : {} });
const answer = (res: Response | Error) =>
  mock.method(globalThis, "fetch", async () => {
    if (res instanceof Error) throw res;
    return res;
  });

test("relay passes the file through with its own headers and never caches it", async () => {
  const pdf = new Response("%PDF-1.4", {
    headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="nda-v1-signed.pdf"', "content-length": "8", "set-cookie": "x=1", "x-powered-by": "api" },
  });
  const f = answer(pdf);
  const res = await relay(req("203.0.113.7"), "/galaxy/signatures/1/pdf", "token");
  f.mock.restore();
  const [url, init] = f.mock.calls[0]!.arguments as [string, RequestInit];
  assert.equal(url, `${API_URL}/galaxy/signatures/1/pdf`);
  assert.deepEqual(init.headers, { authorization: "Bearer token", [CLIENT_HEADER]: "galaxy", "x-forwarded-for": "203.0.113.7" });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "%PDF-1.4");
  assert.deepEqual([...res.headers].sort(), [
    ["cache-control", "private, no-store"],
    ["content-disposition", 'attachment; filename="nda-v1-signed.pdf"'],
    ["content-length", "8"],
    ["content-type", "application/pdf"],
    ["x-content-type-options", "nosniff"],
  ]);
});

test("relay: signed out to sign-in, refused to a plain 404, unreachable to a 502", async () => {
  const noToken = await relay(req(), "/me/papers/1/pdf", undefined);
  assert.equal(noToken.status, 303);
  assert.equal(noToken.headers.get("location"), "https://galaxy.test/login");

  for (const [api, status] of [[401, 303], [403, 404], [404, 404], [500, 404]] as const) {
    const f = answer(new Response(JSON.stringify({ error: "x", message: "secret detail" }), { status: api }));
    const res = await relay(req(), "/me/papers/1/pdf", "token");
    f.mock.restore();
    assert.equal(res.status, status, String(api));
    if (status === 404) assert.equal(await res.text(), "There's nothing here.");
    assert.equal((f.mock.calls[0]!.arguments[1] as RequestInit & { headers: Record<string, string> }).headers["x-forwarded-for"], undefined);
  }

  const f = answer(new Error("ECONNREFUSED"));
  const down = await relay(req(), "/me/papers/1/pdf", "token");
  f.mock.restore();
  assert.equal(down.status, 502);
});
