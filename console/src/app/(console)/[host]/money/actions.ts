"use server";

import { FeePlan, SetPayoutAccount, SignPaper } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../../api";
import { type Answer, isUuid } from "../../../../home";
import { askPayout } from "../actions";

// Money's writes (WEB20). Public endpoints: every id is checked as a UUID and every input with the contract's own schema
// before the API is called. Each done write re-reads the page (revalidatePath). Bank numbers go to the PUT and nowhere
// else: never logged, never in an answer.

export type Said = { ok: true } | { ok: false; message: string };
const FAIL = "Couldn't save. Try again.";
const money = (host: string) => revalidatePath(`/${host}/money`);

// Request payout: Home's ask with no event id (one ask across the ready events), then the page reads again.
export async function requestPayout(host: unknown, amount: unknown): Promise<Answer> {
  const a = await askPayout(host, amount);
  if (a.state !== "failed" && isUuid(host)) money(host);
  return a;
}

export async function setAccount(host: unknown, input: unknown): Promise<Said> {
  const b = SetPayoutAccount.safeParse(input);
  if (!isUuid(host) || !b.success) return { ok: false, message: FAIL };
  const r = await call("PUT", `/hosts/${host}/payout-account`, b.data);
  if (!r.ok) return { ok: false, message: r.error.message };
  money(host);
  return { ok: true };
}

export async function switchPlan(host: unknown, plan: unknown): Promise<Said> {
  const p = FeePlan.safeParse(plan);
  if (!isUuid(host) || !p.success) return { ok: false, message: FAIL };
  const r = await call("PATCH", `/hosts/${host}`, { feePlan: p.data });
  if (!r.ok) return { ok: false, message: r.error.message };
  money(host);
  return { ok: true };
}

// The paper went another way meanwhile (gone, signed, a newer version, withdrawn): both pages read again, so the form
// that can't sign any more goes.
const STALE = new Set(["signed", "newer", "notOpen"]);
function stale(host: string, r: { status: number; error: { error: string } }) {
  if (r.status !== 404 && !STALE.has(r.error.error)) return;
  money(host);
  revalidatePath(`/${host}/money/agreement`);
}

// A code on WhatsApp for the owner's paper; `phone` is the API's masked number. `error`: the API's code (tooSoon: a code
// was sent under a minute ago, so the Code field still shows).
export async function sendCode(
  host: unknown,
  paperId: unknown,
): Promise<{ ok: true; phone: string } | { ok: false; message: string; error?: string }> {
  if (!isUuid(host) || !isUuid(paperId)) return { ok: false, message: "Couldn't send the code. Try again." };
  const r = await call<{ phone: string }>("POST", `/me/papers/${paperId}/code`, {});
  if (r.ok) return { ok: true, phone: r.data.phone };
  stale(host, r);
  return { ok: false, message: r.error.message, error: r.error.error };
}

export async function signPaper(host: unknown, paperId: unknown, name: unknown, code: unknown): Promise<Said> {
  const b = SignPaper.safeParse({ name, code });
  if (!isUuid(host) || !isUuid(paperId)) return { ok: false, message: "Couldn't sign. Try again." };
  if (!b.success) return { ok: false, message: "Type your full name and the 6-digit code." };
  const r = await call("POST", `/me/papers/${paperId}`, b.data);
  if (!r.ok) {
    stale(host, r);
    return { ok: false, message: r.error.message };
  }
  money(host);
  revalidatePath(`/${host}/money/agreement`);
  return { ok: true };
}
