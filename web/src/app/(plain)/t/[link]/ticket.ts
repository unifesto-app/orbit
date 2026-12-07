import type { LinkedTicket } from "@orbit/contract";
import { connection } from "next/server";
import { cache } from "react";
import { apiFetch } from "../../../../session";

// A ticket by its link (heyorbit.in/t/<link>), read from the API on each visit and never kept: it's someone's ticket,
// and a cancel ends it at once. The link goes to the API in a POST body, so no log there holds it (the access log masks this page's path). "gone": no such
// ticket (unknown, cut short, or cancelled, which takes the link away); null: the API can't be reached. apiFetch waits
// up to 25 seconds, as someone at the gate would rather wait than be told to try again.
export const ticket = cache(async (link: string): Promise<LinkedTicket | "gone" | null> => {
  await connection();
  if (!/^[A-Za-z0-9_-]{32}$/.test(link)) return "gone";
  const r = await apiFetch<LinkedTicket>("POST", "/public/ticket", { body: { link } });
  if (r.ok) return r.data;
  return r.status === 404 ? "gone" : null;
});
