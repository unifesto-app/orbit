import { hasPage, type Me, type OwnerEvidence, type OwnerWhy, type RequestKind, type StaffOwnerRequest, type StaffRequest, type StaffVerifyRequest } from "@orbit/contract";

// Requests' rules (app/(console)/requests/), pure for Node's tests.

export type RequestsPage = { requests: StaffRequest[]; total: number; page: number; pageSize: number };

/** The API's page of one kind. An API from before EVENT23 answers any kind with people asking to host: none of the other
 * kinds, then, rather than theirs under Verify or Owner. */
export const requestsIn = (kind: RequestKind, d: RequestsPage): RequestsPage =>
  kind !== "host" && d.requests.some((q) => q.kind !== kind) ? { ...d, requests: [], total: 0, page: 1 } : d;

/** What this viewer may answer a host's ask to be verified with: nothing once it's answered or withdrawn, or on their own
 * ask, the platform owner aside; Verify only for holders of Hosts, whose write it is. */
export function verifyActs(viewer: Pick<Me, "id" | "staff"> | null, q: Pick<StaffVerifyRequest, "status" | "user">): ("verify" | "decline")[] {
  if (!viewer?.staff || q.status !== "open" || (viewer.id === q.user.id && !viewer.staff.owner)) return [];
  return hasPage(viewer.staff, "hosts") ? ["verify", "decline"] : ["decline"];
}

// ---------- A change of a host's owner (EVENT27) ----------

export const OWNER_STATUS_WORDS: Record<StaffOwnerRequest["status"], string> = { open: "Open", approved: "Approved", declined: "Declined", withdrawn: "Stopped" };
export const OWNER_WHY_WORDS: Record<OwnerWhy, string> = { left: "They left", unreachable: "Can’t reach them", lostAccount: "They lost their account" };
/** Why it was sent; the owner's own offer has no reason. */
export const ownerWhy = (q: Pick<StaffOwnerRequest, "why">) => (q.why ? OWNER_WHY_WORDS[q.why] : "Handed over");

/** What this viewer may do. Nothing without the evidence: the API leaves it out for staff it's about or on the host, whose
 * answers it refuses. Approve waits for a suspended host to open again. Approve and Undo are Hosts' too, and never give the viewer the host, not even the platform owner. */
export function ownerActs(viewer: Pick<Me, "id" | "staff"> | null, q: Pick<StaffOwnerRequest, "status" | "canUndo" | "evidence" | "to" | "from" | "host">): ("approve" | "decline" | "undo")[] {
  if (!viewer?.staff || !q.evidence) return [];
  const hosts = hasPage(viewer.staff, "hosts");
  if (q.status === "open") return hosts && viewer.id !== q.to.id && (q.host.status === "live" || q.host.status === "paused") ? ["approve", "decline"] : ["decline"];
  return q.status === "approved" && q.canUndo && hosts && viewer.id !== q.from.id ? ["undo"] : [];
}

/** Undo's words: who gets the host back, who reads the reason, and that later changes go too. */
export const undoWords = (q: Pick<StaffOwnerRequest, "to" | "from" | "owner" | "undoesLater">, called: (u: StaffOwnerRequest["from"]) => string) => ({
  confirm: `Give it back to ${called(q.from)}`,
  who: `${called(q.from)} and ${called(q.owner)} read this`,
  line: q.undoesLater ? `${q.owner.id === q.to.id ? "" : `${called(q.owner)} has it now. `}Every change of owner since this one is undone too.` : null,
});

const india = (at: string | number, o: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString("en-IN", { ...o, timeZone: "Asia/Kolkata" });
/** "6 Jan". */
export const dayMonth = (at: string) => india(at, { day: "numeric", month: "short" });
/** When an ask may first be approved, "6 Jan", or "4:20 pm" on the day itself; null once it may. */
export function opensFrom(q: Pick<StaffOwnerRequest, "decideFrom">, now = Date.now()) {
  if (!q.decideFrom || Date.parse(q.decideFrom) <= now) return null;
  const date = { day: "numeric", month: "numeric", year: "numeric" } as const;
  return india(q.decideFrom, date) === india(now, date) ? india(q.decideFrom, { hour: "numeric", minute: "2-digit" }) : dayMonth(q.decideFrom);
}

const BANK_DAYS = 7; // the API's LOCK_DAYS (api/src/hosts/owner.ts), which it doesn't send
/** When the bank account can change again after this change of owner; null once it can, or when it was undone. */
export function bankOpens(q: Pick<StaffOwnerRequest, "status" | "undoneAt" | "decidedAt">, now = Date.now()) {
  if (q.status !== "approved" || q.undoneAt || !q.decidedAt) return null;
  const at = Date.parse(q.decidedAt) + BANK_DAYS * 86_400_000;
  return at > now ? new Date(at).toISOString() : null;
}

// A send's status (DeliveryRow's), best first: one that arrived counts, whatever became of the others on that channel.
const TOLD: [statuses: string[], words: string][] = [
  [["delivered"], "delivered"],
  [["sent"], "sent"],
  [["queued", "held", "sending"], "on its way"],
  [["failed", "dropped"], "failed"],
];
/** How our message to the owner went, "Email delivered, push not sent", and whether it went at all. */
export function toldOwner(told: OwnerEvidence["ownerTold"]) {
  const best = (["email", "push"] as const).flatMap((channel) => {
    const mine = told.filter((d) => d.channel === channel).map((d) => d.status);
    return mine.length ? [`${channel} ${TOLD.find(([s]) => s.some((x) => mine.includes(x)))?.[1] ?? "not sent"}`] : [];
  });
  const words = best.join(", ") || "no record";
  return { words: words[0]!.toUpperCase() + words.slice(1), went: told.some((d) => d.status === "sent" || d.status === "delivered") };
}
