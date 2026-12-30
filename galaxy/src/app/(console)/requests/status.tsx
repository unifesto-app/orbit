import { REQUEST_STATUS_WORDS, type RequestStatus, type StaffOwnerRequest, VERIFY_STATUS_WORDS } from "@orbit/contract";
import { OWNER_STATUS_WORDS } from "../../../requests";
import { Badge } from "../../ui";

// An Event Request's status (Hosts flow, H1.5), as the tabs on the Requests page name them.
export { REQUEST_STATUS_WORDS as STATUS_LABELS };
const tones = { open: "info", changes: "warning", approved: "success", declined: "error", withdrawn: "neutral" } as const;

export function RequestBadge({ status }: { status: RequestStatus }) {
  return <Badge tone={tones[status]}>{REQUEST_STATUS_WORDS[status]}</Badge>;
}

// The same for a host's ask to be verified: approved reads Verified.
export function VerifyBadge({ status }: { status: RequestStatus }) {
  return <Badge tone={tones[status]}>{{ ...REQUEST_STATUS_WORDS, ...VERIFY_STATUS_WORDS }[status]}</Badge>;
}

// And for a change of owner: one staff undid reads Undone, though it was approved.
export function OwnerBadge({ q }: { q: Pick<StaffOwnerRequest, "status" | "undoneAt"> }) {
  return q.undoneAt ? <Badge tone="neutral">Undone</Badge> : <Badge tone={tones[q.status]}>{OWNER_STATUS_WORDS[q.status]}</Badge>;
}

// A moment as staff read it, in India's time.
export const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
