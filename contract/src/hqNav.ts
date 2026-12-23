import { OWNER_PAGES, STAFF_PAGES, type Staff, type StaffPage } from "./roles.ts";

// Orbit HQ's sections and pages, shared by Galaxy's side nav (galaxy/src/app/nav.ts) and the Orbit HQ phone app's home
// (hq/src/app/index.tsx), so both list the same pages to the same people.

// Text only, as the AWS console's side nav is (owner, 17 Nov 2026: "dont use icons always. same like aws").
// `also`: more paths that count as this item, for the current link and the breadcrumb.
// `page`: the staff permission that is this page (STAFF_PAGES), ticked per role on Staff, and the gate of the API routes
// it reads (requirePage in api/src). `openedBy`: other pages whose holders open it too, for the part of it they need.
// Neither: it opens to every signed-in account, staff or not (My papers, whose API reads are the person's own). The
// platform owner opens all.
export type NavItem = { label: string; href: string; also?: string[]; page?: StaffPage; openedBy?: readonly StaffPage[] };

// Sections group the pages by the work (owner, 3 Dec 2026: "analyse all sections and restructure them"). In each, the
// daily work comes first.
export const sections: { title: string; items: NavItem[] }[] = [
  {
    // How Orbit is doing.
    title: "Insights",
    items: [
      // DAU, WAU, MAU, retention, platforms and versions (owner, 19 Nov 2026: "user analytics, mau, dau etc").
      { label: "Analytics", href: "/analytics", page: "analytics" },
      // Visits to heyorbit.in from the site's own log (owner, 19 Nov 2026: "Our own visit log").
      { label: "Website", href: "/website", page: "website" },
    ],
  },
  {
    // The people on Orbit, and what they ask of it. Each kind of person has its own link (owner, 3 Dec 2026: "why all
    // in one. add them in sidebar").
    title: "Community",
    items: [
      // Holders of Staff alone search it by exact phone or email, masked, to find who to give access to.
      { label: "Users", href: "/users", page: "users", openedBy: ["staff"] },
      // Help's Write to us from the Orbit app, Event Partner and Play Partner (X16).
      { label: "Support", href: "/support", page: "support" },
      // People's reports of events and hosts (X15).
      { label: "Reports", href: "/reports", page: "reports" },
      // Meetup rooms (inRoom): remove a card, bar someone.
      { label: "Rooms", href: "/rooms", page: "rooms" },
    ],
  },
  {
    // What hosts run.
    title: "Hosts and events",
    items: [
      // Event Requests: people asking to host, answered here (Hosts flow, H1.5).
      { label: "Requests", href: "/requests", page: "requests" },
      { label: "Hosts", href: "/hosts", page: "hosts" },
      // Everyone on a host's team.
      { label: "Team members", href: "/teams", page: "teams" },
      // Every host's events: unpublish, cancel, promote (X1).
      { label: "Events", href: "/events", page: "events" },
      // Doors open now or closed in the last week: booked against checked in, and an undo (X5).
      { label: "Check-in", href: "/check-in", page: "check-in" },
      // Every Venue host, Setup pending until Play Partner's setup saves it, with its stations (X9).
      { label: "Venues", href: "/venues", page: "venues" },
      // Players' holds at venues and their freed-slot alerts (Track X7).
      { label: "Slot holds", href: "/slot-holds", page: "slot-holds" },
    ],
  },
  {
    // Paying (Money flow; X2): Razorpay's orders, refunds, payouts by hand, each host's fee plan.
    title: "Money",
    items: [
      { label: "Payments", href: "/money/payments", page: "payments" },
      { label: "Bookings and tickets", href: "/money/bookings", page: "bookings" },
      { label: "Refunds", href: "/money/refunds", page: "refunds" },
      { label: "Payouts", href: "/money/payouts", page: "payouts" },
      { label: "Payout accounts", href: "/money/payout-accounts", page: "payout-accounts" },
      { label: "Fees", href: "/money/fees", page: "fees" },
      { label: "Failed webhooks", href: "/money/failed-webhooks", page: "failed-webhooks" },
    ],
  },
  {
    // What Orbit says in its own words.
    title: "Content",
    items: [
      // The words Orbit itself writes in the app: ad strips, Help answers, Ask Orbit (owner, 19 Nov 2026: "build CMS
      // for Orbit App in galaxy web").
      { label: "App content", href: "/app-content", page: "app-content" },
      // Notification kinds with their kill switches and wording, broadcasts, and the delivery log by person
      // (notifications build plan, PR 7). Holders of Users read the kinds and the delivery log; switches, wording and
      // broadcasts are for holders of Notifications.
      { label: "Notifications", href: "/notifications", page: "notifications", openedBy: ["users"] },
    ],
  },
  {
    // Orbit the company: who works in Galaxy, hiring and the plan.
    title: "Company",
    items: [
      // Who has access to HQ, and the roles that give it, page by page.
      { label: "Staff", href: "/staff", page: "staff" },
      // Every staff action from the audit log, in sentences (HQ46); the platform owner's alone (OWNER_PAGES).
      { label: "Activity", href: "/activity", page: "activity" },
      // Papers to sign, typed here and published as versions: staff papers for holders of Staff, the host agreement
      // for holders of Hosts (DOC_PAGE; api/src/sign/). Not a permission of its own.
      { label: "Documents", href: "/documents", openedBy: ["staff", "hosts"] },
      // heyorbit.in/careers' openings and who applied (owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link
      // to galaxy").
      { label: "Careers", href: "/careers", page: "careers" },
      // Internal tickets, once the PM board, for any staff member (Galaxy staff plan, PR 6); Connect Claude is the owner's.
      { label: "Tickets", href: "/tickets", openedBy: STAFF_PAGES },
      // The person's own papers to read and sign (GET /me/papers), for every account.
      { label: "My papers", href: "/papers" },
    ],
  },
];

/** Whether this person can open the item: one that needs no page opens to all; the owner opens all; null is no staff
 * access. */
export const opens = (staff: Staff | null, item: NavItem) => {
  const ps = [...(item.page ? [item.page] : []), ...(item.openedBy ?? [])];
  return !ps.length || (!!staff && (staff.owner || ps.some((p) => staff.pages.includes(p))));
};
/** Whether this person holds the page (the owner holds all). */
export const hasPage = (staff: Staff | null | undefined, page: StaffPage) => !!staff && (staff.owner || staff.pages.includes(page));

/** The sections this staff member sees, each with only the items they can open; a section left empty goes. */
export const navFor = (staff: Staff | null) =>
  sections.map((s) => ({ ...s, items: s.items.filter((item) => opens(staff, item)) })).filter((s) => s.items.length);

const owners: readonly StaffPage[] = OWNER_PAGES;
/** The pages a role is made of, by section in nav order, for Staff's role editor. Never the owner's own pages. */
export const pageGroups = sections
  .map((s) => ({ title: s.title, pages: s.items.flatMap((i) => (i.page && !owners.includes(i.page) ? [{ page: i.page, label: i.label }] : [])) }))
  .filter((g) => g.pages.length);

/** A role's pages in few words: a whole section by its title, else "Section: Page, Page". */
export const describePages = (pages: readonly string[]) =>
  pageGroups
    .map((g) => {
      const held = g.pages.filter((p) => pages.includes(p.page));
      return !held.length ? null : held.length === g.pages.length ? g.title : `${g.title}: ${held.map((p) => p.label).join(", ")}`;
    })
    .filter(Boolean)
    .join(" · ");
