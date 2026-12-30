import { type FailedWebhook, WEBHOOKS_MAX } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Alert, ListTable, LoadingList, ui } from "../../../ui";
import { capped, MoneyHeader, when } from "../tabs";

// Money › Failed webhooks (API: GET /galaxy/money/failed-webhooks): the last 200 calls to /razorpay/webhook refused,
// mostly bad signatures (a changed webhook secret, or someone else). Only the event and its ids are kept, never the body.
export const metadata: Metadata = { title: "Failed webhooks" };

export default function FailedWebhooks() {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <MoneyHeader current="failed" />
            <LoadingList cols={3} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await read<FailedWebhook[]>("/galaxy/money/failed-webhooks");
  const list = r.ok ? capped(r.data.length, WEBHOOKS_MAX) : null;
  return (
    <>
      <MoneyHeader current="failed" count={list?.count} />
      <div className={ui.listing}>
        {list?.line}
        {!r.ok ? (
          <Alert>{r.error.message}</Alert>
        ) : r.data.length === 0 ? (
          <p className={ui.secondary}>None refused.</p>
        ) : (
          <ListTable label="Failed webhooks">
            <thead>
              <tr>
                <th>When</th>
                <th>Why</th>
                <th>What it said</th>
              </tr>
            </thead>
            <tbody>
              {r.data.map((w) => (
                <tr key={w.id}>
                  <td className="num">{when(w.receivedAt)}</td>
                  <td>{w.reason}</td>
                  <td>
                    <code>{w.excerpt}</code>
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
