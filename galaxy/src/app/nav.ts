import { STAFF_FEATURES, type NavItem, opens, sections, type Staff } from "@orbit/contract";

// Galaxy's side navigation: built pages only (owner, 19 Nov 2026: "remove all the page not founds from galaxy"). The
// rest of the v1 "Platform admins" rows in docs/context/artifacts/orbit-rebuild-plan.md (section 4) — the
// Queues, Money, Platform, and the old company content — come back here as each page is built. The landing page's own
// visits are under Website (owner, 19 Nov 2026: "website and pages analytics in galaxy web").

// NavItem, the sections, opens and navFor live in @orbit/contract (hqNav.ts), shared with the Orbit HQ app.
export { type NavItem, navFor, opens, sections } from "@orbit/contract";

// The Dashboard's GET /galaxy/dashboard opens to any feature, sending only the blocks each opens; Design tokens reads
// nothing, so it goes with the console.
export const home: NavItem = { label: "Dashboard", href: "/", needs: [...STAFF_FEATURES] };
export const tokens: NavItem = { label: "Design tokens", href: "/tokens", needs: [...STAFF_FEATURES] };
// Staff onboarding (Galaxy staff plan, PR 8): an invited account answers its invite here. Open to every signed-in
// account, and in no section: the console sends an invited account with no access here (shell.tsx, Gate).
export const onboarding: NavItem = { label: "Onboarding", href: "/onboarding", needs: [] };

export const isActive = (item: NavItem, path: string) =>
  [item.href, ...(item.also ?? [])].some((href) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`)));

const all = [home, ...sections.flatMap((s) => s.items), tokens, onboarding];

/** The nav item a path belongs to, for the breadcrumb. */
export const crumbFor = (path: string) => all.find((item) => isActive(item, path));

/** Whether this person can open a path: one under an item that needs nothing, always; else none with no access (the
 * Dashboard opens to any feature); a path in the nav as its item says; any other path, to show its own Page not found. */
export const canOpen = (staff: Staff | null, path: string) => {
  const item = crumbFor(path);
  return (!!item && !item.needs.length) || (opens(staff, home) && (!item || opens(staff, item)));
};

