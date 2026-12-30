import assert from "node:assert/strict";
import { test } from "node:test";
import { canOpen } from "./app/nav.ts";
import { hasQueue, waitingOn } from "./waiting.ts";

const said = (w: Parameters<typeof waitingOn>[0]) => waitingOn(w).map((x) => `${x.count} ${x.words}`);

test("each waiting count in the words of what the API counts, one or many", () => {
  assert.deepEqual(said({ requests: 1, verifyRequests: 1, support: 1, reports: 1, refundAsks: 1, refunds: 1, payouts: 1, payoutAccounts: 1, tickets: 1, papers: 1 }), [
    "1 request to host",
    "1 host to verify",
    "1 support thread to answer",
    "1 open report",
    "1 refund ask to answer",
    "1 refund failed",
    "1 payout to pay",
    "1 payout account to check",
    "1 open ticket assigned to you",
    "1 paper out for signing",
  ]);
  assert.deepEqual(said({ papers: 2, refunds: 2, refundAsks: 2 }), ["2 refund asks to answer", "2 refunds failed", "2 papers out for signing"]);
});

test("nothing for a zero, a count left out, or an API that sends none", () => {
  assert.deepEqual(waitingOn({ requests: 0, tickets: 0 }), []);
  assert.deepEqual(waitingOn(undefined), []);
});

test("each opens for someone who holds only its page", () => {
  const page = { requests: "requests", verifyRequests: "requests", support: "support", reports: "reports", refundAsks: "refunds", refunds: "refunds", payouts: "payouts", payoutAccounts: "payout-accounts", tickets: "refunds", papers: "hosts" } as const; // tickets: any staff
  for (const [kind, held] of Object.entries(page))
    assert.ok(canOpen({ owner: false, pages: [held], features: [], confirmed: true }, waitingOn({ [kind]: 1 })[0]!.href.split("?")[0]!), kind);
});

test("a queue with nothing in it is still a queue; tickets alone aren't one", () => {
  assert.ok(hasQueue({ refunds: 0, tickets: 0 }));
  assert.ok(!hasQueue({ tickets: 0 }));
  assert.ok(!hasQueue({ tickets: 0, disputes: 2 })); // not listed yet, so never "nothing is waiting"
  assert.ok(!hasQueue(undefined));
});
