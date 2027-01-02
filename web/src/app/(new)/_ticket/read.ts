import type { LinkedTicket } from "@orbit/contract";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { apiFetch, REFRESH } from "../../../session";
import { isLink } from "../_claim/link";
import { justOf, NOTE } from "./just";
import { type Shown, shownOf } from "./rules";

/** A ticket by its link (heyorbit.in/t/<link>), read from the API on each visit and never kept here: it's someone's ticket,
 * and a cancel ends it at once. The link goes to the API in a POST body, so no log there holds it (the access log masks this
 * page's path). "gone": no such ticket (unknown, cut short, or cancelled or passed on, which takes the link away); null: the
 * API can't be reached. apiFetch waits up to 25 seconds, as someone at the gate would rather wait than be told to try again. */
export const readTicket = cache(async (link: unknown): Promise<Shown | "gone" | null> => {
  await connection();
  if (!isLink(link)) return "gone";
  const r = await apiFetch<LinkedTicket>("POST", "/public/ticket", { body: { link }, xff: (await headers()).get("x-forwarded-for") });
  if (!r.ok) return r.status === 404 ? "gone" : null;
  return r.data.event.status === "cancelled" ? "gone" : shownOf(r.data);
});

/** Whether this browser holds a sign-in. Only what the page says: /account still checks. */
export const signedIn = async () => !!(await cookies()).get(REFRESH)?.value; // not has(): one the proxy just ended reads as empty

/** How they came, when it was just now. */
export const readJust = async () => justOf((await cookies()).get(NOTE)?.value);

/** Whether a ticket is kept on the device it's opened on, for when there's no signal (keep.ts): web.env's TICKET_SAVED=1. Off
 * till the owner has tried it on a real iPhone and a real Android phone (2 January 2027). Read for each request, so turning
 * it takes no build. */
export const keepsTickets = () => process.env.TICKET_SAVED === "1";
