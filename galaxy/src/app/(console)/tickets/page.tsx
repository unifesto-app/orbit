import type { PmBoard } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, Bar, drawing, Loading, PageHeader, times, ui } from "../../ui";
import { Board } from "./board";
import styles from "./pm.module.css";
import { PmHeader, PmTabs } from "./tabs";

// Tickets, once the PM board (owner, 17 Nov 2026; API: /galaxy/pm/*), for any staff member. Claude Code reads and writes the
// same board as "orbit-pm" (api/src/pm/mcp.ts).
export const metadata: Metadata = { title: "Tickets" };

// ?mine=1, the Dashboard's link: opens on Mine.
type Search = Promise<{ mine?: string }>;

export default function PmBoardPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Tickets" />
            <LoadingBoard />
          </>
        }
      >
        <Load search={searchParams} />
      </Suspense>
    </div>
  );
}

// The tabs, the filters' and the tracks' rows, then the six columns the board opens with (board.tsx): their tasks as lines, not empty cards.
const LoadingBoard = () => (
  <div className={ui.listing}>
    <Loading />
    <PmTabs current="board" />
    <div className={styles.tools} style={{ minHeight: "var(--size-vertical-input)" }} {...drawing}>
      <Bar width="16em" />
    </div>
    <div className={styles.chips} style={{ minHeight: 48, alignItems: "center" }} {...drawing}>
      <Bar width="16em" />
    </div>
    <div className={styles.columns} {...drawing}>
      {times(6, (i) => (
        <section key={i} className={styles.column}>
          <h2 className={styles.columnHeader}>
            <Bar width="6em" />
          </h2>
          <ul className={styles.cards}>
            {times(3, (j) => (
              <li key={j}>
                <Bar width="100%" />
                <Bar width="60%" />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  </div>
);

async function Load({ search }: { search: Search }) {
  const [r, viewer, { mine }] = await Promise.all([read<PmBoard>("/galaxy/pm/board"), me(), search]);
  if (!r.ok)
    return (
      <>
        <PmHeader current="board" />
        <Alert>{r.error.message}</Alert>
      </>
    );
  // Overdue is by India's date.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  // Keyed, so following the link again ticks Mine again.
  return <Board key={mine} tabs={<PmTabs current="board" />} justMine={mine === "1"} {...r.data} today={today} me={viewer.ok ? viewer.data.id : ""} />;
}
