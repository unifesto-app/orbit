"use server";

import type { Ticket } from "@orbit/contract";
import { redirect } from "next/navigation";
import { ask, isOut } from "../../../../account";
import { isLink } from "./link";

// Claim my ticket: the ticket's own page when it's theirs, sign-in and back here when signed out (proxy.ts renews a
// session that only needs it), or what the API says is in the way.
export async function claim(link: string): Promise<{ error: string }> {
  if (!isLink(link)) return { error: "This link isn’t open any more." };
  const r = await ask<Ticket>("POST", "/me/claims", { link });
  if (!r || isOut(r)) redirect(`/login?next=${encodeURIComponent(`/claim/${link}`)}`);
  if (!r.ok) return { error: r.error.message };
  redirect(r.data.link ? `/t/${r.data.link}` : "/account");
}
