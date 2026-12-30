"use server";

import { refresh } from "next/cache";
import { galaxy } from "../../../api";
import { isRepeat, type StaffBookings } from "@orbit/contract";
import type { Done } from "../actions";

// Money's risky actions (API: /galaxy/money/*). The API checks Money, the amounts and the reason, writes the audit row
// and emails everyone with Money; these only carry the form across.
const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const id = (f: FormData) => encodeURIComponent(text(f, "id"));
// Rupees as typed ("499.50") to whole paise; anything unreadable goes as 0, which the API refuses.
const paise = (f: FormData) => Math.round(Number(text(f, "rupees")) * 100) || 0;

async function run(method: "POST" | "PUT", url: string, body: unknown): Promise<Done> {
  const r = await galaxy(method, url, body);
  if (!r.ok) {
    if (r.error.error === "keyUsed") refresh(); // the key's first refund or payout landed: show it beside the error
    return { error: r.error.message, code: r.error.error };
  }
  refresh();
  return { ok: Date.now(), ...(isRepeat(r.data) && { repeat: true as const }) };
}

// `key`: the form's (Act's `keyed`), so a repeat press gets the first refund or payout back (API28).
const key = (f: FormData) => text(f, "key") || undefined;

export const refund = async (_: Done, f: FormData) =>
  run("POST", `/galaxy/money/payments/${id(f)}/refund`, { amountPaise: paise(f), reason: text(f, "reason"), key: key(f) });
export const retryRefund = async (_: Done, f: FormData) => run("POST", `/galaxy/money/refunds/${id(f)}/retry`, { reason: text(f, "reason") });
// A buyer's refund ask that is Orbit's to answer: approve (the ticket cancelled, the price back) or decline.
export const answerAsk = async (_: Done, f: FormData) =>
  run("POST", `/galaxy/money/refund-requests/${id(f)}/${text(f, "verdict") === "approve" ? "approve" : "decline"}`, { reason: text(f, "reason") });
// An event's payout, or (a hostId and no event) a Venue's slot money.
export const newPayout = async (_: Done, f: FormData) =>
  run("POST", "/galaxy/money/payouts", {
    ...(text(f, "eventId") ? { eventId: text(f, "eventId") } : { hostId: text(f, "hostId") }),
    amountPaise: paise(f),
    reason: text(f, "reason"),
    key: key(f),
  });
// `seen`: the account's updatedAt as the page showed it; the API refuses if it was replaced since.
export const checkAccount = async (_: Done, f: FormData) =>
  run("POST", `/galaxy/money/payout-accounts/${id(f)}/${text(f, "verdict") === "verify" ? "verify" : "reject"}`, {
    reason: text(f, "reason"),
    seen: text(f, "seen"),
  });
export const payoutPaid = async (_: Done, f: FormData) =>
  run("POST", `/galaxy/money/payouts/${id(f)}/paid`, { utr: text(f, "utr"), reason: text(f, "reason") });
export const cancelPayout = async (_: Done, f: FormData) => run("POST", `/galaxy/money/payouts/${id(f)}/cancel`, { reason: text(f, "reason") });
export const setFees = async (_: Done, f: FormData) =>
  run("PUT", `/galaxy/money/fees/${id(f)}`, { plan: text(f, "plan"), feeIncluded: f.get("feeIncluded") === "on", reason: text(f, "reason") });
// No refresh(): the table re-runs its own search (onDone); a refresh would also read, and audit, the newest list unseen.
export const cancelBooking = async (_: Done, f: FormData): Promise<Done> => {
  const r = await galaxy("POST", `/galaxy/bookings/${id(f)}/cancel`, { reason: text(f, "reason") });
  return r.ok ? { ok: Date.now() } : { error: r.error.message };
};

// Bookings › search: a Server Action (a POST), as People's search, so a phone or email typed never sits in an address.
// `page`: 1 unless the form says, so a new search starts at its first.
export type FoundBookings = { person: string; event: string; found?: StaffBookings; error?: string };
export async function searchBookings(_: FoundBookings, f: FormData): Promise<FoundBookings> {
  const person = text(f, "person");
  const event = text(f, "event");
  const qs = new URLSearchParams({ ...(person && { person }), ...(event && { event }), page: text(f, "page") || "1" }).toString();
  const r = await galaxy<StaffBookings>("GET", `/galaxy/bookings?${qs}`);
  return r.ok ? { person, event, found: r.data } : { person, event, error: r.error.message };
}
