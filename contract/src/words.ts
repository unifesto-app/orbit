// The word each status (and a few other lists) is shown as, one copy for HQ web (galaxy/) and the HQ app (hq/). Typed
// by the lists themselves, so a new status fails typecheck until it has a word. Each surface keeps its own colours.
import type { BookingStatus } from "./bookings.ts";
import type { BroadcastStatus, BroadcastType } from "./broadcasts.ts";
import type { EventStatus } from "./events.ts";
import type { HostStatus } from "./hosts.ts";
import type { PaymentRow, PaymentStatus, REFUND_STATUSES } from "./money.ts";
import type { Channel, KindDef } from "./notifications.ts";
import type { ReportStatus } from "./reports.ts";
import type { RequestStatus } from "./requests.ts";
import type { SupportStatus } from "./support.ts";

export const EVENT_STATUS_WORDS: Record<EventStatus, string> = { draft: "Draft", published: "Published", cancelled: "Cancelled" };
export const HOST_STATUS_WORDS: Record<HostStatus, string> = { live: "Live", paused: "Paused", suspended: "Suspended", archived: "Archived" };
export const REPORT_STATUS_WORDS: Record<ReportStatus, string> = { open: "Open", resolved: "Resolved", dismissed: "Dismissed" };
// An Event Request's status (Hosts flow, H1.5).
export const REQUEST_STATUS_WORDS: Record<RequestStatus, string> = {
  open: "Open",
  changes: "Changes asked",
  approved: "Approved",
  declined: "Declined",
  withdrawn: "Withdrawn",
};
// The same statuses on a host's ask to be verified (EVENT23), which is never sent back for changes.
export const VERIFY_STATUS_WORDS: Record<Exclude<RequestStatus, "changes">, string> = {
  open: "Open",
  approved: "Verified",
  declined: "Declined",
  withdrawn: "Withdrawn",
};
export const SUPPORT_STATUS_WORDS: Record<SupportStatus, string> = { open: "Open", answered: "Answered", closed: "Closed" };
export const PAYMENT_STATUS_WORDS: Record<PaymentStatus, string> = {
  created: "Not paid yet",
  paid: "Paid",
  refundPending: "Refund pending",
  refunded: "Refunded",
  expired: "Expired",
  failed: "Failed",
};
/** Where a payment was made (EVENT15), null when not at a Door. */
export const doorWords = (p: Pick<PaymentRow, "doorBy">): string | null => (p.doorBy === undefined ? null : p.doorBy ? `At the door, by ${p.doorBy}` : "At the door");
export const REFUND_STATUS_WORDS: Record<(typeof REFUND_STATUSES)[number], string> = { requested: "Requested", sent: "Sent", processed: "Processed", failed: "Failed" };
export const BOOKING_STATUS_WORDS: Record<BookingStatus, string> = { confirmed: "Booked", cancelled: "Cancelled", cancelledByHost: "Cancelled by host" };
export const BROADCAST_STATUS_WORDS: Record<BroadcastStatus, string> = {
  waiting: "Waiting for confirm",
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  cancelled: "Cancelled",
};
export const BROADCAST_TYPE_WORDS: Record<BroadcastType, string> = { news: "News", notice: "Service notice" };
export const CHANNEL_WORDS: Record<Channel, string> = { email: "Email", push: "Push", inbox: "Inbox" };
// The notice catalog's groups, in the order they're listed, with their titles.
export const KIND_GROUP_WORDS: Record<KindDef["group"], string> = {
  account: "Account",
  booking: "Booking and tickets",
  events: "Events you hold a ticket for",
  following: "Following and from Orbit",
  host: "Host apps",
  staff: "HQ staff",
};

/** A notice kind's name: "hostAnnouncement" as "Host announcement". */
export const kindName = (kind: string) => {
  const s = kind.replace(/([A-Z])/g, " $1").toLowerCase();
  return s[0]!.toUpperCase() + s.slice(1);
};
