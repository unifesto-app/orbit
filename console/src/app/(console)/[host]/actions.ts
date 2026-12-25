"use server";

import { call } from "../../../api";
import { amountOf, type Answer, answerOf, FAILED, isUuid, reasonOf } from "../../../home";

// Home's Waiting on you (WEB15) and Events' Request (WEB16). Each answers what the row shows (answerOf). Nothing is revalidated: the row settles in
// place, and the next visit reads again.

export async function approveRefund(host: unknown, rid: unknown): Promise<Answer> {
  if (!isUuid(host) || !isUuid(rid)) return { state: "failed", line: FAILED.approve };
  return answerOf("approve", await call("POST", `/hosts/${host}/refund-requests/${rid}/approve`, {}));
}

export async function declineRefund(host: unknown, rid: unknown, why: unknown): Promise<Answer> {
  const reason = reasonOf(why);
  if (!isUuid(host) || !isUuid(rid)) return { state: "failed", line: FAILED.decline };
  if (!reason) return { state: "failed", line: "Write 3 to 500 characters." };
  return answerOf("decline", await call("POST", `/hosts/${host}/refund-requests/${rid}/decline`, { reason }));
}

// Home asks for what's ready over every event; Events (WEB16) for one event's, with its id. `key`: the row's, made on
// its first press and sent on every press (API28), so a press after a lost answer gets the first ask back, never a
// second one taking the same amount from the next event.
export async function askPayout(host: unknown, amount: unknown, eventId?: unknown, key?: unknown): Promise<Answer> {
  const amountPaise = amountOf(amount);
  if (!isUuid(host) || !amountPaise || (eventId !== undefined && !isUuid(eventId)) || (key !== undefined && !isUuid(key)))
    return { state: "failed", line: FAILED.request };
  return answerOf("request", await call("POST", `/hosts/${host}/payouts`, { amountPaise, eventId, key }));
}
