import type { ActivityPage, ActivityView } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, ui } from "../../ui";
import styles from "./activity.module.css";
import { Thread } from "./thread";

// Activity (HQ46, pattern 52 "Activity on a thread"; API: GET /galaxy/activity): every staff action from the audit
// log, newest first, one sentence each. The platform owner's alone. Changes by default; Reads on a pill.
export const metadata: Metadata = { title: "Activity" };

const VIEWS: [ActivityView, string][] = [
  ["changes", "Changes"],
  ["reads", "Reads"],
];

export default function Activity({ searchParams }: PageProps<"/activity">) {
  return (
    <div className={ui.page}>
      <header className={styles.head}>
        <Link href="/" className={styles.back} prefetch={false}>
          Back
        </Link>
        <h1 className={ui.h1}>Activity</h1>
      </header>
      <Suspense fallback={<nav aria-label="Activity view" className={ui.tabs} />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/activity">, "searchParams">) {
  await connection(); // opening it is written to the audit log: never for a prefetch
  const view: ActivityView = (await searchParams).view === "reads" ? "reads" : "changes";
  const r = await read<ActivityPage>(`/galaxy/activity?view=${view}`);
  return (
    <>
      <nav aria-label="Activity view" className={ui.tabs}>
        {VIEWS.map(([v, label]) => (
          <Link key={v} href={`/activity?view=${v}`} prefetch={false} className={ui.tab} aria-current={v === view ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {r.ok ? <Thread key={view} view={view} first={r.data} now={new Date().getTime()} /> : <Alert>{r.error.message}</Alert>}
    </>
  );
}
