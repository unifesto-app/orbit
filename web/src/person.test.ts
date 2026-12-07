import assert from "node:assert/strict";
import { test } from "node:test";
import type { EventCard } from "@orbit/contract";
import { httpsOnly, split } from "./app/(site)/p/[id]/parts.ts";

// A performer's page (/p/<id>): which events are still on, and which links may become an href.
test("split keeps an event on until it ends, in the API's order", () => {
  const now = Date.parse("2026-12-13T14:00:00Z");
  const ev = (slug: string, endsAt: string) => ({ slug, endsAt }) as EventCard;
  const r = split([ev("later", "2026-12-20T16:00:00Z"), ev("now-on", "2026-12-13T15:00:00Z"), ev("just-ended", "2026-12-13T14:00:00Z"), ev("last-week", "2026-12-06T16:00:00Z")], now);
  assert.deepEqual(r.upcoming.map((e) => e.slug), ["later", "now-on"]);
  assert.deepEqual(r.past.map((e) => e.slug), ["just-ended", "last-week"]);
});

test("httpsOnly drops every link that isn't https", () => {
  const urls = ["https://a.in", "HTTPS://b.in", "http://c.in", "javascript:alert(1)", " https://d.in", "data:text/html,x", "//e.in"];
  assert.deepEqual(httpsOnly(urls.map((url) => ({ label: "x", url }))).map((l) => l.url), ["https://a.in", "HTTPS://b.in"]);
});
