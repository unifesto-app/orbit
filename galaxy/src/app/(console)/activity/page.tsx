import type { ActivityPage, ActivityView } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Bar, drawing, Loading, PageHeader, StatusTabs, times, ui } from "../../ui";
import styles from "./activity.module.css";
import { Thread } from "./thread";

// Activity (HQ46, pattern 52 "Activity on a thread"; API: GET /galaxy/activity): every staff action from the audit
// log, newest first, one sentence each. The platform owner's alone. Changes by default; Reads on a tab.
export const metadata: Metadata = { title: "Activity" };

const VIEWS: [ActivityView, string][] = [
  ["changes", "Changes"],
  ["reads", "Reads"],
];

export default function Activity({ searchParams }: PageProps<"/activity">) {
  return (
    <div className={ui.page}>
      <PageHeader title="Activity" back="/" />
      <Suspense fallback={<LoadingThread />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// The tabs' room, then a day of the thread (thread.tsx).
const LoadingThread = () => (
  <>
    <Loading />
    <div className={ui.tabs} aria-hidden />
    <div className={styles.day} {...drawing}>
      <h2 className={styles.dayTitle}>
        <Bar width="4em" />
      </h2>
      <ol className={styles.thread}>
        {times(8, (i) => (
          <li key={i} className={styles.row}>
            <span className={styles.face} />
            <p className={styles.said}>
              <Bar width="16em" />
            </p>
            <span className={styles.time}>
              <Bar width="3em" />
            </span>
          </li>
        ))}
      </ol>
    </div>
  </>
);

async function Body({ searchParams }: Pick<PageProps<"/activity">, "searchParams">) {
  await connection(); // opening it is written to the audit log: never for a prefetch
  const view: ActivityView = (await searchParams).view === "reads" ? "reads" : "changes";
  const r = await read<ActivityPage>(`/galaxy/activity?view=${view}`);
  return (
    <>
      <StatusTabs label="Activity view" tabs={VIEWS.map(([v, label]) => ({ href: `/activity?view=${v}`, label, on: v === view }))} />
      {r.ok ? <Thread key={view} view={view} first={r.data} now={new Date().getTime()} /> : <Alert>{r.error.message}</Alert>}
    </>
  );
}
