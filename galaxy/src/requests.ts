import { hasPage, type Me, type RequestKind, type StaffRequest, type StaffVerifyRequest } from "@orbit/contract";

// Requests' rules (app/(console)/requests/), pure for Node's tests.

export type RequestsPage = { requests: StaffRequest[]; total: number; page: number; pageSize: number };

/** The API's page of one kind. An API from before EVENT23 answers any kind with people asking to host: no verify asks,
 * then, rather than theirs under Verify. */
export const requestsIn = (kind: RequestKind, d: RequestsPage): RequestsPage =>
  kind === "verify" && d.requests.some((q) => q.kind !== "verify") ? { ...d, requests: [], total: 0, page: 1 } : d;

/** What this viewer may answer a host's ask to be verified with: nothing once it's answered or withdrawn, or on their own
 * ask, the platform owner aside; Verify only for holders of Hosts, whose write it is. */
export function verifyActs(viewer: Pick<Me, "id" | "staff"> | null, q: Pick<StaffVerifyRequest, "status" | "user">): ("verify" | "decline")[] {
  if (!viewer?.staff || q.status !== "open" || (viewer.id === q.user.id && !viewer.staff.owner)) return [];
  return hasPage(viewer.staff, "hosts") ? ["verify", "decline"] : ["decline"];
}
