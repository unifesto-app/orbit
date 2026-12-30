import type { PmBoard } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, ui } from "../../ui";
import { Board } from "./board";
import { PmHeader, PmTabs } from "./tabs";

// Tickets, once the PM board (owner, 17 Nov 2026; API: /galaxy/pm/*), for any staff member. Claude Code reads and writes the
// same board as "orbit-pm" (api/src/pm/mcp.ts).
export const metadata: Metadata = { title: "Tickets" };

// ?mine=1, the Dashboard's link: opens on Mine.
type Search = Promise<{ mine?: string }>;

export default function PmBoardPage({ searchParams }: { searchParams: Search }) {
  return (
    <div className={ui.page}>
      <Suspense fallback={<PmHeader current="board" />}>
        <Load search={searchParams} />
      </Suspense>
    </div>
  );
}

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
