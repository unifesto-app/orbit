import type { LinkedTicket } from "@orbit/contract";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { cache } from "react";
import { apiFetch, REFRESH } from "../../../session";
import { ticketOf } from "./ask";
import { justOf, NOTE } from "./just";

/** A ticket by its link (heyorbit.in/t/<link>), read from the API on each visit and never kept here: it's someone's ticket,
 * and a cancel ends it at once. The link goes to the API in a POST body, so no log there holds it (the access log masks this
 * page's path). apiFetch waits up to 25 seconds, as someone at the gate would rather wait than be told to try again. */
export const readTicket = cache(async (link: string) => {
  await connection();
  const xff = (await headers()).get("x-forwarded-for");
  return ticketOf((path, body) => apiFetch<LinkedTicket>("POST", path, { body, xff }), link);
});

/** Whether this browser holds a sign-in. Only what the page says: /account still checks. */
export const signedIn = async () => !!(await cookies()).get(REFRESH)?.value; // not has(): one the proxy just ended reads as empty

/** How they came, when it was just now. */
export const readJust = async () => justOf((await cookies()).get(NOTE)?.value);

/** Whether a ticket is kept on the device it's opened on, for when there's no signal (keep.ts): web.env's TICKET_SAVED=1. Off
 * till the owner has tried it on a real iPhone and a real Android phone (2 January 2027). Read for each request, so turning
 * it takes no build. */
export const keepsTickets = () => process.env.TICKET_SAVED === "1";
