"use server";

import { hiddenFrom, type Me } from "@orbit/contract";
import { ask, isOut } from "../../account";

/** Whether whoever is signed in is too young for 21+ events: yes or no, never the date of birth. Null when it couldn't
 * be read, so young.tsx asks again. */
export async function isYoung(): Promise<boolean | null> {
  const r = await ask<Me>("GET", "/me");
  if (!r) return null; // no access token: signed out since, or it couldn't be renewed
  if (isOut(r)) return false;
  return r.ok ? hiddenFrom({ minAge: 21 }, r.data, Date.now()) : null;
}
