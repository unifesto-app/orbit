import { ACCOUNTS_MAX, type StaffPayoutAccount } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Alert, Badge, ListTable, LoadingList, ui } from "../../../ui";
import { Act } from "../../act";
import { checkAccount } from "../actions";
import { capped, MoneyHeader, when } from "../tabs";

// Money › Payout accounts (API: GET /galaxy/money/payout-accounts): where each host is paid, in full, for holders of
// Money only. A new or replaced account waits here, checked first, until it's verified (Orbit pays to it) or rejected
// with a reason the host's Admins read in their app.
export const metadata: Metadata = { title: "Payout accounts" };

const TONES = { checking: "warning", verified: "success", rejected: "error" } as const;
const NAMES = { checking: "To check", verified: "Verified", rejected: "Rejected" } as const;

export default function PayoutAccountsPage() {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <MoneyHeader current="accounts" />
            <LoadingList cols={7} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await read<StaffPayoutAccount[]>("/galaxy/money/payout-accounts");
  const list = r.ok ? capped(r.data.length, ACCOUNTS_MAX, ", those to check first") : null;
  return (
    <>
      <MoneyHeader current="accounts" count={list?.count} />
      <div className={ui.listing}>
        {list?.line}
        {!r.ok ? (
          <Alert>{r.error.message}</Alert>
        ) : r.data.length === 0 ? (
          <p className={ui.secondary}>No host has added one yet.</p>
        ) : (
          <ListTable label="Payout accounts">
            <thead>
              <tr>
                <th>Host</th>
                <th>Holder</th>
                <th>Account</th>
                <th>Status</th>
                <th>Checked</th>
                <th>Changed</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {r.data.map((a) => (
                <tr key={a.hostId}>
                  <td>{a.hostName}</td>
                  <td>{a.holder}</td>
                  <td>{a.kind === "upi" ? a.upi : <><span className="num">{a.accountNumber}</span> · <span className="num">{a.ifsc}</span> · {a.bankName}</>}</td>
                  <td>
                    <Badge tone={TONES[a.state]}>{NAMES[a.state]}</Badge>
                    {a.reason && <div className={ui.secondary}>{a.reason}</div>}
                  </td>
                  <td>
                    {a.checkedAt ? (
                      <>
                        {a.checkedByName ?? "–"}, <span className="num">{when(a.checkedAt)}</span>
                      </>
                    ) : (
                      "–"
                    )}
                  </td>
                  <td className="num">{when(a.updatedAt)}</td>
                  <td>
                    <div className={ui.row}>
                      {a.state !== "verified" && (
                        <Act label="Verify" title={`Verify ${a.hostName}’s account`} action={checkAccount} hidden={{ id: a.hostId, seen: a.updatedAt, verdict: "verify" }} who="Everyone with Payout accounts sees this; the host's Admins are told it's verified" />
                      )}
                      {a.state !== "rejected" && (
                        <Act label="Reject" title={`Reject ${a.hostName}’s account`} action={checkAccount} hidden={{ id: a.hostId, seen: a.updatedAt, verdict: "reject" }} who="The host's Admins see this" />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </div>
    </>
  );
}
