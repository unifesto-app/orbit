import type { PmBoard } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, ui } from "../../ui";
import { Board } from "./board";
import { PmHeader } from "./tabs";

// Tickets, once the PM board (owner, 17 Nov 2026; API: /galaxy/pm/*), for any staff member. Claude Code reads and writes the
// same board as "orbit-pm" (api/src/pm/mcp.ts).
export const metadata: Metadata = { title: "Tickets" };

export default function PmBoardPage() {
  return (
    <div className={ui.page}>
      <PmHeader current="board" />
      <Suspense fallback={null}>
        <Load />
      </Suspense>
    </div>
  );
}

async function Load() {
  const [r, viewer] = await Promise.all([read<PmBoard>("/galaxy/pm/board"), me()]);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  // Overdue is by India's date.
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  return <Board {...r.data} today={today} me={viewer.ok ? viewer.data.id : ""} />;
}
