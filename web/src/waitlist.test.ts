import type { EventCard } from "@orbit/contract";
import assert from "node:assert/strict";
import { test } from "node:test";
import { statusOf } from "./app/(home)/event/[slug]/status.ts";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const tier = (left: number, salesEndAt: string | null = null) => ({ id: "t", name: "General", pricePaise: 29_900, quantity: 40, left, salesStartAt: null, salesEndAt, note: null, perPersonLimit: 10 });
const event = (o: object) => ({ startsAt: "2026-12-26T14:30:00Z", endsAt: "2026-12-26T16:30:00Z", publishedAt: "2026-12-01T00:00:00Z", status: "published", pricePaise: 29_900, tiers: [tier(0)], ...o }) as unknown as EventCard;
const kind = (o: object, at = NOW) => { const s = statusOf(event(o), at); return [s.status.kind, s.waitlist]; };

test("sold out: a waitlist only when the API says so", () => {
  assert.deepEqual(kind({}), ["soldOut", false]); // an API without waitlists: as before
  assert.deepEqual(kind({ waitlist: true }), ["waitlist", true]);
});

test("a type that stopped selling with seats left doesn't bring Book back", () => {
  assert.deepEqual(kind({ waitlist: true, tiers: [tier(10, "2026-12-10T00:00:00Z"), tier(0)] }), ["waitlist", true]);
});

test("none once it's cancelled, on or over, whatever the API last said", () => {
  assert.deepEqual(kind({ waitlist: true, status: "cancelled" }), ["cancelled", false]);
  assert.deepEqual(kind({ waitlist: true }, Date.parse("2026-12-26T15:00:00Z")), ["onNow", false]);
  assert.deepEqual(kind({ waitlist: true }, Date.parse("2026-12-27T15:00:00Z")), ["ended", false]);
});
