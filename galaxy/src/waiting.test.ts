import assert from "node:assert/strict";
import { test } from "node:test";
import { canOpen } from "./app/nav.ts";
import { waitingOn } from "./waiting.ts";

const said = (w: Parameters<typeof waitingOn>[0]) => waitingOn(w).map((x) => `${x.count} ${x.words}`);

test("each waiting count in the words of what the API counts, one or many", () => {
  assert.deepEqual(said({ requests: 1, support: 1, reports: 1, refunds: 1, payouts: 1, payoutAccounts: 1, tickets: 1, papers: 1 }), [
    "1 request to host",
    "1 support thread to answer",
    "1 open report",
    "1 refund failed",
    "1 payout to pay",
    "1 payout account to check",
    "1 open ticket assigned to you",
    "1 paper out for signing",
  ]);
  assert.deepEqual(said({ papers: 2, refunds: 2 }), ["2 refunds failed", "2 papers out for signing"]);
});

test("nothing for a zero, a count left out, or an API that sends none", () => {
  assert.deepEqual(waitingOn({ requests: 0, tickets: 0 }), []);
  assert.deepEqual(waitingOn(undefined), []);
});

test("each opens for someone who holds only its page", () => {
  const as = (page: "requests" | "refunds" | "hosts") => ({ owner: false, pages: [page], features: [], confirmed: true });
  assert.ok(canOpen(as("requests"), waitingOn({ requests: 1 })[0]!.href.split("?")[0]!));
  assert.ok(canOpen(as("refunds"), waitingOn({ refunds: 1 })[0]!.href));
  assert.ok(canOpen(as("refunds"), waitingOn({ tickets: 1 })[0]!.href)); // any staff
  assert.ok(canOpen(as("hosts"), waitingOn({ papers: 1 })[0]!.href));
});
