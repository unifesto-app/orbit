import { STAFF_FEATURES, type Staff, type StaffFeature } from "@orbit/contract";

// Galaxy's side navigation: built pages only (owner, 19 Nov 2026: "remove all the page not founds from galaxy"). The
// rest of the v1 "Platform admins" rows in docs/context/artifacts/orbit-rebuild-plan.md (section 4) — the
// Queues, Money, Platform, and the old company content — come back here as each page is built. The landing page's own
// visits are under Website (owner, 19 Nov 2026: "website and pages analytics in galaxy web").

// Text only, as the AWS console's side nav is (owner, 17 Nov 2026: "dont use icons always. same like aws").
// `also`: more paths that count as this item, for the current link and the breadcrumb.
// `needs`: the staff features that open it, any one of them: the gate of the API route its page reads
// (requireFeature in api/src). The platform owner holds them all. None: it opens to every signed-in account, staff
// features or not (My papers, whose API reads are the person's own).
export type NavItem = { label: string; href: string; also?: string[]; needs: StaffFeature[] };

// The Dashboard's GET /galaxy/dashboard opens to any feature, sending only the blocks each opens; Design tokens reads
// nothing, so it goes with the console.
export const home: NavItem = { label: "Dashboard", href: "/", needs: [...STAFF_FEATURES] };
export const tokens: NavItem = { label: "Design tokens", href: "/tokens", needs: [...STAFF_FEATURES] };
// Staff onboarding (Galaxy staff plan, PR 8): an invited account answers its invite here. Open to every signed-in
// account, and in no section: the console sends an invited account with no access here (shell.tsx, Gate).
export const onboarding: NavItem = { label: "Onboarding", href: "/onboarding", needs: [] };

// Sections follow the staff feature that opens their pages (api/src/roles/access.ts), so someone holding one feature
// finds its pages together (owner, 3 Dec 2026: "analyse all sections and restructure them"). In each, the daily work
// comes first.
export const sections: { title: string; items: NavItem[] }[] = [
  {
    // How Orbit is doing, for holders of People.
    title: "Insights",
    items: [
      // DAU, WAU, MAU, retention, platforms and versions (owner, 19 Nov 2026: "user analytics, mau, dau etc").
      { label: "Analytics", href: "/analytics", needs: ["people"] },
      // Visits to heyorbit.in from the site's own log (owner, 19 Nov 2026: "Our own visit log").
      { label: "Website", href: "/website", needs: ["people"] },
      // Coming Soon's waitlist until launch (owner, 17 Nov 2026: "create a page in galaxy web - prelaunch").
      { label: "Prelaunch", href: "/prelaunch", needs: ["people"] },
    ],
  },
  {
    // The people on Orbit, and what they ask of it: Users for holders of People (or Staff, to search), the rest for
    // holders of Queues. Each kind of person has its own link (owner, 3 Dec 2026: "why all in one. add them in
    // sidebar"), in the section of the feature that opens it.
    title: "Community",
    items: [
      { label: "Users", href: "/users", needs: ["people", "staff"] },
      // Help's Write to us from the Orbit app, Event Partner and Play Partner (X16).
      { label: "Support", href: "/support", needs: ["queues"] },
      // People's reports of events and hosts (X15).
      { label: "Reports", href: "/reports", needs: ["queues"] },
      // Meetup rooms (inRoom): remove a card, bar someone.
      { label: "Rooms", href: "/rooms", needs: ["queues"] },
    ],
  },
  {
    // What hosts run, for holders of Hosts and events.
    title: "Hosts and events",
    items: [
      // Event Requests: people asking to host, answered here (Hosts flow, H1.5).
      { label: "Requests", href: "/requests", needs: ["hosts"] },
      { label: "Hosts", href: "/hosts", needs: ["hosts"] },
      // Everyone on a host's team.
      { label: "Team members", href: "/teams", needs: ["hosts"] },
      // Every host's events: unpublish, cancel, promote (X1).
      { label: "Events", href: "/events", needs: ["hosts"] },
      // Doors open now or closed in the last week: booked against checked in, and an undo (X5).
      { label: "Check-in", href: "/check-in", needs: ["hosts"] },
      // Every Venue host, Setup pending until Play Partner's setup saves it, with its stations (X9).
      { label: "Venues", href: "/venues", needs: ["hosts"] },
      // Players' holds at venues and their freed-slot alerts (Track X7).
      { label: "Slot holds", href: "/slot-holds", needs: ["hosts"] },
    ],
  },
  {
    // Paying (Money flow; X2), for holders of Money: Razorpay's orders, refunds, payouts by hand, each host's fee plan.
    title: "Money",
    items: [
      { label: "Payments", href: "/money/payments", needs: ["money"] },
      { label: "Bookings and tickets", href: "/money/bookings", needs: ["money"] },
      { label: "Refunds", href: "/money/refunds", needs: ["money"] },
      { label: "Payouts", href: "/money/payouts", needs: ["money"] },
      { label: "Payout accounts", href: "/money/payout-accounts", needs: ["money"] },
      { label: "Fees", href: "/money/fees", needs: ["money"] },
      { label: "Failed webhooks", href: "/money/failed-webhooks", needs: ["money"] },
    ],
  },
  {
    // What Orbit says in its own words, for holders of Platform.
    title: "Content",
    items: [
      // The words Orbit itself writes in the app: ad strips, Help answers, Ask Orbit (owner, 19 Nov 2026: "build CMS
      // for Orbit App in galaxy web").
      { label: "App content", href: "/app-content", needs: ["platform"] },
      // Notification kinds with their kill switches and wording, broadcasts, and the delivery log by person
      // (notifications build plan, PR 7).
      { label: "Notifications", href: "/notifications", needs: ["platform", "people"] },
    ],
  },
  {
    // Orbit the company: who works in Galaxy, hiring and the plan.
    title: "Company",
    items: [
      // Who has access to Galaxy, feature by feature, for holders of Staff.
      { label: "Staff", href: "/staff", needs: ["staff"] },
      // Papers to sign, typed here and published as versions: staff papers for holders of Staff, the host agreement
      // for holders of Hosts and events (api/src/sign/).
      { label: "Documents", href: "/documents", needs: ["staff", "hosts"] },
      // heyorbit.in/careers' openings and who applied (owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link
      // to galaxy").
      { label: "Careers", href: "/careers", needs: ["people"] },
      // Internal tickets, once the PM board, for any staff member (Galaxy staff plan, PR 6); Connect Claude is the owner's.
      { label: "Tickets", href: "/tickets", needs: [...STAFF_FEATURES] },
      // The person's own papers to read and sign (GET /me/papers), for every account.
      { label: "My papers", href: "/papers", needs: [] },
    ],
  },
];

export const isActive = (item: NavItem, path: string) =>
  [item.href, ...(item.also ?? [])].some((href) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`)));

const all = [home, ...sections.flatMap((s) => s.items), tokens, onboarding];

/** The nav item a path belongs to, for the breadcrumb. */
export const crumbFor = (path: string) => all.find((item) => isActive(item, path));

/** Whether this person can open the item: one that needs nothing opens to all; the owner opens all; null is no staff
 * access. */
export const opens = (staff: Staff | null, item: NavItem) =>
  !item.needs.length || (!!staff && (staff.owner || item.needs.some((f) => staff.features.includes(f))));

/** Whether this person can open a path: one under an item that needs nothing, always; else none with no access (the
 * Dashboard opens to any feature); a path in the nav as its item says; any other path, to show its own Page not found. */
export const canOpen = (staff: Staff | null, path: string) => {
  const item = crumbFor(path);
  return (!!item && !item.needs.length) || (opens(staff, home) && (!item || opens(staff, item)));
};

/** The sections this staff member sees, each with only the items they can open; a section left empty goes. */
export const navFor = (staff: Staff | null) =>
  sections.map((s) => ({ ...s, items: s.items.filter((item) => opens(staff, item)) })).filter((s) => s.items.length);
