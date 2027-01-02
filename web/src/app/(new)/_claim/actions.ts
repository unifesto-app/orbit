"use server";

import { tell } from "../../../account";
import { claimOf } from "./ask";
import type { Answer } from "./rules";

/** Claim my ticket, for whoever is signed in (proxy.ts renews a session that only needs it). */
export async function claim(link: string, eventId: string): Promise<Answer> {
  return claimOf(tell, link, eventId);
}
