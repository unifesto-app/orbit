import type { DashboardStats } from "@orbit/contract";

// The Dashboard's "Waiting on you": what each of the API's counts holds (contract/src/dashboard.ts), in words, and the
// list it is on. A list with a status in its address opens on Open, which is what the API counted, and Tickets on Mine. Papers are other
// people's to sign, so they say so, as the phone app does.
const KINDS: [keyof NonNullable<DashboardStats["waiting"]>, one: string, many: string, href: string][] = [
  ["requests", "request to host", "requests to host", "/requests?status=open"],
  ["verifyRequests", "host to verify", "hosts to verify", "/requests?kind=verify"],
  ["support", "support thread to answer", "support threads to answer", "/support?status=open"],
  ["reports", "open report", "open reports", "/reports?status=open"],
  ["refundAsks", "refund ask to answer", "refund asks to answer", "/money/refunds"],
  ["refunds", "refund failed", "refunds failed", "/money/refunds"],
  ["payouts", "payout to pay", "payouts to pay", "/money/payouts"],
  ["payoutAccounts", "payout account to check", "payout accounts to check", "/money/payout-accounts"],
  ["tickets", "open ticket assigned to you", "open tickets assigned to you", "/tickets?mine=1"],
  ["papers", "paper out for signing", "papers out for signing", "/documents"],
];

/** Whether a page of theirs has a queue at all (tickets are any staff's): with none waiting, that's worth saying.
 * Not disputes either: they have no line here till their page is built (HQ23 D5), so nothing may say none wait. */
export const hasQueue = (w: DashboardStats["waiting"] = {}) => Object.keys(w).some((k) => k !== "tickets" && k !== "disputes");

/** One for each count that isn't zero; a count the API left out isn't this person's to see. */
export const waitingOn = (w: DashboardStats["waiting"] = {}) =>
  KINDS.flatMap(([kind, one, many, href]) => {
    const count = w[kind];
    return count ? [{ count, words: count === 1 ? one : many, href }] : [];
  });
