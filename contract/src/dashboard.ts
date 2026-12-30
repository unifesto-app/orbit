// Galaxy's Dashboard (owner, 19 Nov 2026: "remove all in dashboard page", "add Analytics, Traction and all"): Orbit's
// traction at a glance. GET /galaxy/dashboard, for any staff; each block only for holders of the feature that owns it
// (Galaxy flow: the Dashboard filters by feature), so a block missing from the answer isn't theirs to see. Days are
// India's (IST, a fixed UTC+5:30). "Today" is since midnight IST; "week" is the last 7 days, today included; "prevWeek"
// the 7 before that, for the change. A 30-day series ("days") runs oldest first and ends today, so its last day is
// "today", its last 7 add up to "week" and the 7 before those to "prevWeek". Not so for people.active, which counts
// distinct people: its last day is active.day, and a person active on several days counts once in week and prevWeek,
// so each is at most the sum of its days.

export type DayCount = { day: string; count: number }; // "2026-11-19"

export type DashboardStats = {
  // People: accounts (deleted ones never count), sign-ups a day for the last 30 days, and who used the app or site:
  // distinct people in the activity log (as Analytics counts them): active today, in the last 7 IST days and the last 30.
  // active.prevWeek: distinct people active in the 7 IST days before this week. active.days: distinct people active on
  // each of the last 30 IST days (Analytics' "active" a day).
  people?: {
    total: number;
    today: number;
    week: number;
    prevWeek: number;
    days: DayCount[];
    active: { day: number; week: number; month: number; prevWeek?: number; days?: DayCount[] };
  };
  // People: heyorbit.in's own visit log, the last 7 days (a visitor is a visitor-day, as on the Website page).
  website?: { visitors: number; views: number };
  // Hosts and events: hosts that aren't archived, verified ones, new this week; follows of them.
  hosts?: { total: number; verified: number; week: number; follows: number };
  // Hosts and events: published events still to come, published this week, drafts, cancelled ever.
  events?: { upcoming: number; week: number; drafts: number; cancelled: number };
  // Hosts and events: confirmed ticket bookings made this week and the week before, and the share of tickets checked
  // in at events that ended in the last 30 days (as Analytics counts it; null with no tickets). today and days: the same
  // confirmed bookings made today and on each of the last 30 IST days.
  bookings?: { week: number; prevWeek: number; checkInRate: number | null; today?: number; days?: DayCount[] };
  // Money: what buyers paid this week and the week before (payments that landed, a refund since included), and Orbit's
  // part this week (buyer fee plus commission). today and days: what landed today and on each of the last 30 IST days.
  // Paise.
  revenue?: { week: number; prevWeek: number; orbitWeek: number; today?: number; days?: DayCount[] };
  // Platform (Content): email and push notices tried a day, by the IST day the row was made: sent, delivered or failed,
  // so handed to the provider or failed trying (queued, held, sending, skipped and dropped don't count). delivered: of
  // those, the ones not failed (sent or delivered; a bounce turns a sent one failed). today, week and prevWeek are read
  // off days, as the other series' are.
  sends?: { today: number; week: number; prevWeek: number; days: DayCount[]; delivered: { week: number; days: DayCount[] } };
  // Any staff: tickets (PM tasks) not done, parked or dropped now; and on each of the last 30 IST days, those opened
  // (created) and those closed (moved from an open status to done, parked or dropped, as the board's activity log has
  // it; a move between two closed statuses isn't a close, and a ticket made closed was never opened-and-closed).
  tickets?: { open: number; opened: DayCount[]; closed: DayCount[] };
  // Staff: people holding at least one started, unended staff feature (the platform owner included). invites: staff
  // invites still open (not ended, not signed, not lapsed 14 days after they went), as the Staff page tells them.
  staff?: { active: number; invites?: number };
  // What waits on staff, each as its Galaxy list counts it, and each only for holders of that list's feature:
  // requests (Hosts): event requests still open; verifyRequests (Hosts): hosts' asks to be verified, still open; ownerRequests (Hosts): asks to be a host's owner, still open; support (Queues): threads open, not yet answered; reports (Queues):
  // open reports, less those about the viewer or on a host they're on, as the Reports list leaves them out; refunds
  // (Money): refunds that failed; refundAsks (Money): buyers' refund asks that are Orbit's to answer now, as the Refunds
  // page lists them (not the host's still, answered, or on a ticket since cancelled); disputes
  // (Disputes): payments a bank is questioning, waiting for evidence, as the Disputes list's toAnswer; payouts (Money): payouts asked for,
  // not yet paid or cancelled; payoutAccounts (Money): payout accounts (bank or UPI) still to check; tickets (any staff): PM tasks assigned to the viewer, not done, parked or dropped;
  // papers (Staff or Hosts): papers asked to be signed, not signed or voided, of the documents the viewer's access opens.
  waiting?: { requests?: number; verifyRequests?: number; ownerRequests?: number; support?: number; reports?: number; refunds?: number; refundAsks?: number; disputes?: number; payouts?: number; payoutAccounts?: number; tickets?: number; papers?: number };
};
