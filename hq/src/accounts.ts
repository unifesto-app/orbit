// Payout accounts and Fees (PayoutAccounts3, PayoutAccount3, Fees3, FeesChange3; Galaxy's /money/payout-accounts and
// /money/fees), pure for Node's tests (accounts.test.ts). The screens under app/(in)/(staff)/money/ only draw it.
// The full account number and UPI ID show only in the account's sheet (PayoutAccount3); every other line masks them.
import { type ApiError, FeePlan, feeTerms, type HostFees, type StaffPayoutAccount } from '@orbit/contract';

import { initials } from './account.ts';
import { isUuid } from './checkin.ts';
import { pct, planWords } from './money.ts';
import { sentLabel } from './requests.ts';
import type { Tone } from './status.ts';

// ---------- Payout accounts ----------

type State = StaffPayoutAccount['state'];
export const ACCOUNT_WORDS: Record<State, string> = { checking: 'To check', verified: 'Verified', rejected: 'Rejected' }; // Galaxy's NAMES
export const ACCOUNT_TONES: Record<State, Tone> = { checking: 'act', verified: 'plain', rejected: 'bad' };

/** The board's chips, in its order; To check carries its count. No All chip: the board draws none. */
export const accountChips = (all: readonly StaffPayoutAccount[]) =>
  (['checking', 'verified', 'rejected'] as const).map((key) => {
    const n = key === 'checking' ? all.filter((a) => a.state === key).length : 0;
    return { key, label: ACCOUNT_WORDS[key], ...(n ? { count: n } : {}) };
  });

/** The accounts under a chip, in the API's order (those to check first, newest change first). */
export const accountsIn = (all: readonly StaffPayoutAccount[], chip: string) => all.filter((a) => a.state === chip);

/** An account number as the list shows it: "••••4821", the last four only. */
export const masked = (n: string | null) => `••••${(n ?? '').slice(-4)}`;

/** A PayoutAccounts3 row: the host, then holder · bank ••••last4 (or "UPI"), and "changed 11:02" while it waits to be
 * checked; the state's tag. Never the full number or the UPI ID. */
export function accountRow(a: StaffPayoutAccount, now = Date.now()) {
  const where = a.kind === 'upi' ? 'UPI' : `${a.bankName} ${masked(a.accountNumber)}`;
  return {
    face: initials(a.hostName),
    title: a.hostName,
    sub: [a.holder, where, ...(a.state === 'checking' ? [`changed ${sentLabel(a.updatedAt, now)}`] : [])].join(' · '),
    tag: { text: ACCOUNT_WORDS[a.state], tone: ACCOUNT_TONES[a.state] },
  };
}

/** PayoutAccount3's sheet lines, in full: the one place the number (or UPI ID) shows. */
export function accountLines(a: StaffPayoutAccount): { label: string; value: string; figure?: boolean }[] {
  if (a.kind === 'upi') return [{ label: 'Holder', value: a.holder }, { label: 'UPI ID', value: a.upi ?? '' }];
  return [
    { label: 'Holder', value: a.holder },
    { label: 'Account', value: a.accountNumber ?? '', figure: true },
    { label: 'IFSC', value: a.ifsc ?? '' },
    { label: 'Bank', value: a.bankName },
  ];
}

export type Verdict = 'verify' | 'reject';

/** The sheet's acts, as Galaxy offers them: Verify unless verified, Reject unless rejected. */
export const verdicts = (a: Pick<StaffPayoutAccount, 'state'>): Verdict[] => (['reject', 'verify'] as const).filter((v) => a.state !== (v === 'verify' ? 'verified' : 'rejected'));

/** POST /galaxy/money/payout-accounts/:hostId/verify | reject, the body as Galaxy's checkAccount sends it: the reason
 * and `seen`, the account's updatedAt as the sheet showed it (the API refuses with "changed" if the host replaced it
 * since). Null for an id that isn't a uuid. */
export function checkWrite(a: Pick<StaffPayoutAccount, 'hostId' | 'updatedAt'>, verdict: Verdict, reason: string) {
  if (!isUuid(a.hostId)) return null;
  return { method: 'POST' as const, path: `/galaxy/money/payout-accounts/${a.hostId}/${verdict}`, body: { reason, seen: a.updatedAt } };
}

/**
 * What the screen does with a verify or reject answer:
 * - 'done': it went through. The row changes here (checked()), with no second, audited, read.
 * - 'already': the account is already in that state (a retry after a lost answer that went through, or someone else
 *   did it): done, the sheet closes, and the list is read again.
 * - 'reread': "changed" (the host replaced the account since) or "notFound": the API's message, and the list is read
 *   again, so the sheet shows the new details and the next tap sends their `seen`.
 * - 'stay': anything else (no answer, a server error, the reason refused): the API's message, the reason kept.
 */
export function checkAfter(r: { ok: true } | { ok: false; error: ApiError }): 'done' | 'already' | 'reread' | 'stay' {
  if (r.ok) return 'done';
  if (r.error.error === 'already') return 'already';
  return r.error.error === 'changed' || r.error.error === 'notFound' ? 'reread' : 'stay';
}

/** The open sheet's account was replaced since it was opened (a read swapped its details): it says so, as the next
 * Verify or Reject acts on the new details. */
export const swapped = (firstSeen: string, a: Pick<StaffPayoutAccount, 'updatedAt'>) => a.updatedAt !== firstSeen;

/** The row once checked here, as the API leaves it (updatedAt untouched; the reason kept only on a reject). */
export const checked = (a: StaffPayoutAccount, verdict: Verdict, reason: string, by: string | null, at: string): StaffPayoutAccount => ({
  ...a,
  state: verdict === 'verify' ? 'verified' : 'rejected',
  reason: verdict === 'reject' ? reason : null,
  checkedByName: by,
  checkedAt: at,
});

// ---------- Fees ----------

export type Fees = Pick<HostFees['hosts'][number], 'plan' | 'feeIncluded'>;

/** The plans the contract has (FeePlan), in its order: 3+2, 5+0. */
export const PLANS: readonly FeePlan[] = FeePlan.options;

/** A plan as Fees3 tags it: "3% + 2%". */
export const planTag = (plan: FeePlan) => planWords({ plan, feeIncluded: false });

/** What a plan means, from the contract's own rates (feeTerms): "3% on top, 2% from the host", "5% in the price,
 * nothing from the host". */
export function planMeaning(plan: FeePlan, feeIncluded: boolean) {
  const t = feeTerms(10_000, 1, plan, false);
  return `${pct(t.buyerFeeBps)} ${feeIncluded ? 'in the price' : 'on top'}, ${t.commissionBps ? `${pct(t.commissionBps)} from the host` : 'nothing from the host'}`;
}

/** GET /galaxy/money/fees as Galaxy builds it: the host name typed, then the page. */
export const feesPath = (q: string, page: number) => `/galaxy/money/fees?q=${encodeURIComponent(q)}&page=${page}`;

/** A Fees3 row: the host, where the buyer fee sits, the plan's tag. */
export const feesRow = (h: HostFees['hosts'][number]) => ({
  face: initials(h.name),
  title: h.name,
  sub: h.feeIncluded ? 'Buyer fee in the price' : 'Buyer fee on top',
  tag: { text: planTag(h.plan) },
});

/** PUT /galaxy/money/fees/:hostId, the body exactly as Galaxy's setFees sends it. Null for an id that isn't a uuid. */
export function feesWrite(hostId: string, f: Fees, reason: string) {
  if (!isUuid(hostId)) return null;
  return { method: 'PUT' as const, path: `/galaxy/money/fees/${hostId}`, body: { plan: f.plan, feeIncluded: f.feeIncluded, reason } };
}

/** A plan set here: `at`, the stamp of its save on the screen's one counter (reads take theirs as they begin); `to`,
 * what was set. */
export type FeesSet = { at: number; to: Fees };

/** A row as shown. A row from a read that began after the save is the truth; one read before it (the list kept and
 * shown again when a search is cleared, a read in flight, a read dropped) takes the save. */
export function withSet<H extends { id: string; readAt: number } & Fees>(h: H, set: Readonly<Record<string, FeesSet>>): H {
  const x = set[h.id];
  return x && h.readAt < x.at ? { ...h, ...x.to } : h;
}

/** A read stamped `at` that answered: each row it has with a plan set here before it becomes that set, its values
 * the read's, so a kept row older than it (shown again when a search is cleared) shows the newer truth, not my older
 * save. The same object back when nothing changed. */
export function setFromRead(set: Readonly<Record<string, FeesSet>>, rows: readonly ({ id: string } & Fees)[], at: number): Record<string, FeesSet> {
  let out: Record<string, FeesSet> | null = null;
  for (const h of rows) {
    const x = set[h.id];
    if (x && x.at < at) (out ??= { ...set })[h.id] = { at, to: { plan: h.plan, feeIncluded: h.feeIncluded } };
  }
  return out ?? (set as Record<string, FeesSet>);
}

/** Change plan is ready only once the plan or where the buyer fee sits differs from the host's (shown) values. */
export const planChanged = (shown: Fees, f: Fees) => f.plan !== shown.plan || f.feeIncluded !== shown.feeIncluded;
