// Changing a host's owner in the Console (EVENT27; boards ConsoleOwner, ConsoleOwnerStop, Take 31): the words over Team and
// on Home, the rows' lines, and the Server Action's input check. What Event Partner says too is the contract's (owner.ts).
import { AskOwner, type HostOwnership, indiaDay, OFFER_NOTE, OfferOwner, OWNER_WHY_PICK, OWNER_WHYS, opensFrom, ownerFirst, ownerView, type OwnerWhy } from "@orbit/contract";
import type { HostTeam, Row } from "./team.ts";

const who = (p: { name: string | null } | null) => p?.name ?? "An Admin";

/** What waits on the reader, over Team and Home: null when nothing does. */
export function ownerNotice(o: HostOwnership, host: string): { view: "offer" | "stop"; title: string; line: string } | null {
  if (o.forMe) return { view: "offer", title: `Become the owner of ${host}?`, line: `${o.from?.name ?? "The owner"} offered it to you${o.until ? `, until ${indiaDay(o.until)}` : ""}. ${OFFER_NOTE}` };
  if (o.canStop) return { view: "stop", title: `${who(o.to)} asked Orbit to be the owner`, line: `${o.decideFrom ? `Orbit decides after ${indiaDay(o.decideFrom)}. ` : ""}Payouts and bank account on hold.` };
  return null;
}
/** What the reader sent, under the owner's row. */
export function ownerSent(o: HostOwnership): string | null {
  if (!o.mine) return null;
  return o.state === "offered"
    ? `Waiting for ${o.to?.name ?? "them"} to accept${o.until ? `, until ${indiaDay(o.until)}` : ""}`
    : `You asked Orbit to be the owner. ${o.decideFrom ? `Orbit decides after ${indiaDay(o.decideFrom)}. ` : ""}Payouts and bank account on hold.`;
}
/** Admins' rows, the one who asked with the day: "Admin · asked Wed 30 Dec". */
export function askedRows(rows: Row[], team: HostTeam, o: HostOwnership | undefined): Row[] {
  const seat = o?.state === "asked" && o.at ? team.members.find((m) => m.userId === o.to?.id && m.role === "admin")?.id : undefined;
  return seat ? rows.map((r) => (r.id === seat ? { ...r, line: `${r.line} · asked ${indiaDay(o!.at!)}` } : r)) : rows;
}

/** After an accept: from when the bank account can change; the agreement is Money's page (`href`), or a venue's in Play Partner. */
export const yoursLine = (o: HostOwnership, venue: boolean, now: number) =>
  [o.lockedUntil && `You can add or change the bank account from ${opensFrom(o.lockedUntil, now)}.`, venue && "Sign Orbit’s host agreement in Orbit Play Partner before the next payout."].filter(Boolean).join(" ");

/** `stop`: an offer withdrawn or turned down, or an ask withdrawn or stopped. It never needs a code. */
export type OwnerWrite = { does: "offer"; to: string } | { does: "ask"; why: OwnerWhy } | { does: "accept" } | { does: "stop" };
/** What the page says once a write landed, by what it was about (`was`) and where it stands (`now`). */
export function ownerDone(w: OwnerWrite, was: HostOwnership, now: HostOwnership, owner: boolean, at: number): string {
  if (w.does === "offer") return `Offered to ${who(now.to)}.`;
  if (w.does === "ask") return "Asked Orbit.";
  if (w.does === "accept") return "You’re the owner now.";
  const view = ownerView(was, owner);
  if (view === "offer") return "You said no.";
  if (view !== "stop") return "Withdrawn.";
  const kept = owner ? "You’re still the owner." : `${ownerFirst(was.from, "The owner")} is still the owner.`;
  return now.lockedUntil ? `${kept} Payouts are open again, and the bank account from ${opensFrom(now.lockedUntil, at)}.` : `${kept} Payouts and the bank account are open again.`;
}

export const WHYS = OWNER_WHYS.map((k) => [k, OWNER_WHY_PICK[k]] as const);

/** The Server Action's input (a public endpoint) as the API's call, checked by the contract's own bodies; null: refused. */
export function ownerCall(host: string, w: unknown): { method: "POST" | "DELETE"; path: string; body?: unknown } | null {
  const path = `/hosts/${host}/owner`;
  const x = (w ?? {}) as { does?: unknown; to?: unknown; why?: unknown };
  if (x.does === "offer") {
    const b = OfferOwner.safeParse({ to: x.to });
    return b.success ? { method: "POST", path, body: b.data } : null;
  }
  if (x.does === "ask") {
    const b = AskOwner.safeParse({ why: x.why });
    return b.success ? { method: "POST", path: `${path}/ask`, body: b.data } : null;
  }
  return x.does === "accept" ? { method: "POST", path: `${path}/accept` } : x.does === "stop" ? { method: "DELETE", path } : null;
}
