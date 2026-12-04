import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import type { DeliveryLog } from "@orbit/contract";
import { me, read } from "../../../../api";
import { ui } from "../../../ui";
import { NotificationsHeader } from "../tabs";
import { LogSearch } from "./search";

// Notifications › Delivery log (notifications build plan, PR 7; API: GET /galaxy/notifications/deliveries), for holders
// of Platform or People: the last 100 sends, or one person's, and why any didn't go. Every search is written to the audit log.
export const metadata: Metadata = { title: "Delivery log" };

export default function DeliveryLogPage() {
  return (
    <div className={ui.page}>
      <NotificationsHeader current="log" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

// Nothing here without Platform or People, as the API answers.
async function Body() {
  const r = await me();
  const features = r.ok ? (r.data.staff?.features ?? []) : [];
  if (!features.includes("platform") && !features.includes("people")) notFound();
  const sent = await read<DeliveryLog>("/galaxy/notifications/deliveries");
  return <LogSearch people={features.includes("people")} first={sent.ok ? { q: "", log: sent.data } : { q: "", error: sent.error.message }} />;
}
