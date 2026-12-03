// Galaxy's side navigation: built pages only (owner, 19 Nov 2026: "remove all the page not founds from galaxy"). The
// rest of the v1 "Platform admins" rows in docs/context/artifacts/orbit-rebuild-plan.md (section 4) — the
// Queues, Money, Platform, and the old company content — come back here as each page is built. The landing page's own
// visits are under Website (owner, 19 Nov 2026: "website and pages analytics in galaxy web").

// Text only, as the AWS console's side nav is (owner, 17 Nov 2026: "dont use icons always. same like aws").
// `also`: more paths that count as this item, for the current link and the breadcrumb.
export type NavItem = { label: string; href: string; also?: string[] };

export const home: NavItem = { label: "Dashboard", href: "/" };
export const tokens: NavItem = { label: "Design tokens", href: "/tokens" };

// Sections follow the staff feature that opens their pages (api/src/roles/access.ts), so someone holding one feature
// finds its pages together (owner, 3 Dec 2026: "analyse all sections and restructure them"). In each, the daily work
// comes first.
export const sections: { title: string; items: NavItem[] }[] = [
  {
    // How Orbit is doing, for holders of People.
    title: "Insights",
    items: [
      // DAU, WAU, MAU, retention, platforms and versions (owner, 19 Nov 2026: "user analytics, mau, dau etc").
      { label: "Analytics", href: "/analytics" },
      // Visits to heyorbit.in from the site's own log (owner, 19 Nov 2026: "Our own visit log").
      { label: "Website", href: "/website" },
      // Coming Soon's waitlist until launch (owner, 17 Nov 2026: "create a page in galaxy web - prelaunch").
      { label: "Prelaunch", href: "/prelaunch" },
    ],
  },
  {
    // The people on Orbit, and what they ask of it: Users for holders of People (or Staff, to search), the rest for
    // holders of Queues. Each kind of person has its own link (owner, 3 Dec 2026: "why all in one. add them in
    // sidebar"), in the section of the feature that opens it.
    title: "Community",
    items: [
      { label: "Users", href: "/users" },
      // Help's Write to us from the Orbit app, Event Partner and Play Partner (X16).
      { label: "Support", href: "/support" },
      // People's reports of events and hosts (X15).
      { label: "Reports", href: "/reports" },
      // Meetup rooms (inRoom): remove a card, bar someone.
      { label: "Rooms", href: "/rooms" },
    ],
  },
  {
    // What hosts run, for holders of Hosts and events.
    title: "Hosts and events",
    items: [
      // Event Requests: people asking to host, answered here (Hosts flow, H1.5).
      { label: "Requests", href: "/requests" },
      { label: "Hosts", href: "/hosts" },
      // Everyone on a host's team.
      { label: "Team members", href: "/teams" },
      // Every host's events: unpublish, cancel, promote (X1).
      { label: "Events", href: "/events" },
      // Doors open now or closed in the last week: booked against checked in, and an undo (X5).
      { label: "Check-in", href: "/check-in" },
      // Every Venue host, Setup pending until Play Partner's setup saves it, with its stations (X9).
      { label: "Venues", href: "/venues" },
      // Players' holds at venues and their freed-slot alerts (Track X7).
      { label: "Slot holds", href: "/slot-holds" },
    ],
  },
  {
    // Paying (Money flow; X2), for holders of Money: Razorpay's orders, refunds, payouts by hand, each host's fee plan.
    title: "Money",
    items: [
      { label: "Payments", href: "/money/payments" },
      { label: "Bookings and tickets", href: "/money/bookings" },
      { label: "Refunds", href: "/money/refunds" },
      { label: "Payouts", href: "/money/payouts" },
      { label: "Payout accounts", href: "/money/payout-accounts" },
      { label: "Fees", href: "/money/fees" },
      { label: "Failed webhooks", href: "/money/failed-webhooks" },
    ],
  },
  {
    // What Orbit says in its own words, for holders of Platform.
    title: "Content",
    items: [
      // The words Orbit itself writes in the app: ad strips, Help answers, Ask Orbit (owner, 19 Nov 2026: "build CMS
      // for Orbit App in galaxy web").
      { label: "App content", href: "/app-content" },
      // Notification kinds with their kill switches and wording, broadcasts, and the delivery log by person
      // (notifications build plan, PR 7).
      { label: "Notifications", href: "/notifications" },
    ],
  },
  {
    // Orbit the company: who works in Galaxy, hiring and the plan.
    title: "Company",
    items: [
      // Who has access to Galaxy, feature by feature, for holders of Staff.
      { label: "Staff", href: "/staff" },
      // heyorbit.in/careers' openings and who applied (owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link
      // to galaxy").
      { label: "Careers", href: "/careers" },
      { label: "PM board", href: "/pm-board" },
    ],
  },
];

export const isActive = (item: NavItem, path: string) =>
  [item.href, ...(item.also ?? [])].some((href) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`)));

const all = [home, ...sections.flatMap((s) => s.items), tokens];

/** The nav item a path belongs to, for the breadcrumb. */
export const crumbFor = (path: string) => all.find((item) => isActive(item, path));
