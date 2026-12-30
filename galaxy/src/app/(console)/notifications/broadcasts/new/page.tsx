import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../../../../api";
import { PageHeader, ui } from "../../../../ui";
import { ComposeForm } from "../forms";

// A new broadcast (API: POST /galaxy/notifications/broadcasts), for holders of Platform. It waits for a second person.
export const metadata: Metadata = { title: "New broadcast" };

export default function NewBroadcast() {
  return (
    <div className={ui.page}>
      <PageHeader title="New broadcast" back="/notifications/broadcasts" />
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const r = await me();
  if (!(r.ok && r.data.staff?.pages.includes("notifications"))) notFound();
  return <ComposeForm />;
}
