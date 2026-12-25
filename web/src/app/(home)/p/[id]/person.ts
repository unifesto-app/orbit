import type { EventCard, PublicPerson } from "@orbit/contract";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { isId } from "../../../../session";
import { API_URL } from "../../../api";
import { split } from "./parts";

// A person's page, read from the API on each visit (as h/[slug]/host.ts), once per request: the page and its metadata
// share it. Anything but a UUID, or an unknown id, is the site's 404. Null when the API can't be reached, so the page
// says so. Their events split as of this request: on until they end, then past.

export type Person = { p: PublicPerson; upcoming: EventCard[]; past: EventCard[] };

/** The person, "missing" for an unknown link, or null when the API can't be read. Also the share image's
 * (share/[...path]/route.ts), which answers those its own way. */
export async function readPerson(id: string): Promise<PublicPerson | "missing" | null> {
  if (!isId(id)) return "missing";
  await connection();
  // Lowercased: the API takes ids as Postgres prints them.
  const res = await fetch(`${API_URL}/public/people/${id.toLowerCase()}`, { signal: AbortSignal.timeout(3000) }).catch(() => null);
  if (res?.status === 404) return "missing";
  return res?.ok ? await res.json().catch(() => null) : null;
}

export const person = cache(async (id: string): Promise<Person | null> => {
  const p = await readPerson(id);
  if (p === "missing") notFound();
  if (!p) return null;
  return { p, ...split((p.appearances ?? []).map((a) => a.event), Date.now()) };
});
