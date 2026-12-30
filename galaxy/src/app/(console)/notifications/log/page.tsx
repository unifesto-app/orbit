import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { DeliveryLog } from "@orbit/contract";
import { me, read } from "../../../../api";
import { LoadingSections, SearchRoom, ui } from "../../../ui";
import { NotificationsHeader, NotificationsTabs } from "../tabs";
import { LogSearch } from "./search";

// Notifications › Delivery log (notifications build plan, PR 7; API: GET /galaxy/notifications/deliveries), for holders
// of Platform or People: the last 100 sends, or one person's, and why any didn't go. Every search is written to the audit log.
export const metadata: Metadata = { title: "Delivery log" };

export default function DeliveryLogPage() {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <NotificationsHeader current="log" right={<SearchRoom />} />
            <LoadingSections sections={[8]} rows={8} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

// Nothing here without Notifications or Users, as the API answers.
async function Body() {
  const r = await me();
  const pages = r.ok ? (r.data.staff?.pages ?? []) : [];
  if (!pages.includes("notifications") && !pages.includes("users")) notFound();
  const sent = await read<DeliveryLog>("/galaxy/notifications/deliveries");
  return (
    <LogSearch people={pages.includes("users")} first={sent.ok ? { q: "", log: sent.data } : { q: "", error: sent.error.message }}>
      <NotificationsTabs current="log" />
    </LogSearch>
  );
}
