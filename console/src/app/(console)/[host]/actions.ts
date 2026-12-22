"use server";

import type { ApiError } from "@orbit/contract";
import { revalidatePath } from "next/cache";
import { call } from "../../../api";
import { amountOf, isUuid, reasonOf } from "../../../home";

// Home's Waiting on you (WEB15). Each answers ok, or the line the row shows under it. No revalidate on success: the row
// shows its done text, and the next visit reads again.
export type Done = { ok: true } | { ok: false; message: string };

// 409 weekly and agreementNeeded have their own words; any other 409, or 400 tooMuch, means Home is out of date: it reads
// again and the row shows what's true now, with the API's reason.
async function answer(host: string, path: string, body: object, failed: string): Promise<Done> {
  const r = await call("POST", path, body);
  if (r.ok) return { ok: true };
  const e: ApiError = r.error;
  if (r.status === 409 && e.error === "agreementNeeded") return { ok: false, message: "Sign the payout agreement first." };
  // ponytail: weekly is a Venue's rule (an event host has none), and its body carries no nextAskAt, so its message as is.
  if (r.status === 409 && e.error === "weekly") return { ok: false, message: e.message };
  if (r.status === 409 || (r.status === 400 && e.error === "tooMuch")) {
    revalidatePath(`/${host}`);
    return { ok: false, message: e.message };
  }
  return { ok: false, message: failed };
}

export async function approveRefund(host: unknown, rid: unknown): Promise<Done> {
  const failed = "Couldn't approve. Try again.";
  if (!isUuid(host) || !isUuid(rid)) return { ok: false, message: failed };
  return answer(host, `/hosts/${host}/refund-requests/${rid}/approve`, {}, failed);
}

export async function declineRefund(host: unknown, rid: unknown, why: unknown): Promise<Done> {
  const reason = reasonOf(why);
  if (!isUuid(host) || !isUuid(rid)) return { ok: false, message: "Couldn't decline. Try again." };
  if (!reason) return { ok: false, message: "Write 3 to 500 characters." };
  return answer(host, `/hosts/${host}/refund-requests/${rid}/decline`, { reason }, "Couldn't decline. Try again.");
}

export async function askPayout(host: unknown, amount: unknown): Promise<Done> {
  const failed = "Couldn't request. Try again.";
  const amountPaise = amountOf(amount);
  if (!isUuid(host) || !amountPaise) return { ok: false, message: failed };
  return answer(host, `/hosts/${host}/payouts`, { amountPaise }, failed);
}
