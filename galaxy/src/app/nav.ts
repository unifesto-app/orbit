import { STAFF_PAGES, type NavItem, opens, sections, type Staff } from "@orbit/contract";

// Galaxy's side navigation: built pages only (owner, 19 Nov 2026: "remove all the page not founds from galaxy"). The
// rest of the v1 "Platform admins" rows in docs/context/artifacts/orbit-rebuild-plan.md (section 4) — the
// Queues, Money, Platform, and the old company content — come back here as each page is built. The landing page's own
// visits are under Website (owner, 19 Nov 2026: "website and pages analytics in galaxy web").

// NavItem, the sections, opens and navFor live in @orbit/contract (hqNav.ts), shared with the Orbit HQ app.
export { type NavItem, navFor, opens, sections } from "@orbit/contract";

// The Dashboard's GET /galaxy/dashboard opens to any staff member, sending only the blocks their pages open; Design
// tokens reads nothing, so it goes with the console.
export const home: NavItem = { label: "Dashboard", href: "/", openedBy: STAFF_PAGES };
export const tokens: NavItem = { label: "Design tokens", href: "/tokens", openedBy: STAFF_PAGES };
// Staff onboarding (Galaxy staff plan, PR 8): an invited account answers its invite here. Open to every signed-in
// account, and in no section: the console sends an invited account with no access here (shell.tsx, Gate).
export const onboarding: NavItem = { label: "Onboarding", href: "/onboarding" };

export const isActive = (item: NavItem, path: string) =>
  [item.href, ...(item.also ?? [])].some((href) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`)));

const all = [home, ...sections.flatMap((s) => s.items), tokens, onboarding];

/** The nav item a path belongs to, for the breadcrumb. */
export const crumbFor = (path: string) => all.find((item) => isActive(item, path));

// The sections the boards put before the page in the breadcrumb: "/ Money / Payments", but plain "/ Events", "/ Support".
const CRUMBED = ["Insights", "Money", "Content", "Company"];

/** The breadcrumb of a path, up to its nav item: the section's title where the boards draw one, the item, and whether the
 * path is the item's own page or one under it. None on the Dashboard or outside the nav. */
export const trailFor = (path: string) => {
  const item = crumbFor(path);
  if (!item || item === home) return null;
  const section = sections.find((s) => CRUMBED.includes(s.title) && s.items.includes(item))?.title;
  return { section, item, here: path === item.href };
};

/** Whether a path's page has Back in its title row, for the shell's placeholder: every page under a list but Tickets' and
 * Notifications' own tabs, and Activity. */
export const hasBack = (path: string) => path === "/activity" || (trailFor(path)?.here === false && !/^\/(tickets|notifications)\/[^/]+$/.test(path));

/** Whether this person can open a path: one under an item that needs nothing, always; else none with no access (the
 * Dashboard opens to any staff member); a path in the nav as its item says; any other path, to show its own Page not
 * found. */
export const canOpen = (staff: Staff | null, path: string) => {
  const item = crumbFor(path);
  return (!!item && opens(null, item)) || (opens(staff, home) && (!item || opens(staff, item)));
};

