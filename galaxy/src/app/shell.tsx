"use client";

import Link from "next/link";
import { redirect, usePathname } from "next/navigation";
import type { Staff } from "@orbit/contract";
import { Suspense, use, useEffect, useRef, useState, type ReactNode } from "react";
import { CrumbProvider, useCrumb } from "./crumb";
import { Logo } from "./logo";
import { canOpen, hasBack, home, isActive, navFor, opens, tokens, trailFor, type NavItem } from "./nav";
import styles from "./shell.module.css";
import { LoadingPage, PageHeader } from "./ui";
import ui from "./ui.module.css";

// Below it the side nav is the phone's menu: beside it, the page would be under the 560 the boards give it.
const DESKTOP = "(min-width: 904px)";

// `staff`: the signed-in person's access, from the layout's one read of /me. The nav and the page wait for it.
// `onboarding`: an account with no access whose staff invite is under way, sent to Onboarding instead of No access.
// `account` and `menuAccount`: who's signed in, heyorbit.in and Sign out, for the header and the phone's menu.
export function Shell({
  children,
  account,
  menuAccount,
  staff,
  onboarding,
}: {
  children: ReactNode;
  account: ReactNode;
  menuAccount: ReactNode;
  staff: Promise<Staff | null | undefined>;
  onboarding: Promise<boolean>;
}) {
  // Desktop always shows the side nav. Phones open it as a sheet over the page: everything else goes inert, focus
  // moves in, and returns on close.
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) close.current?.focus();
    else if (wasOpen.current) toggle.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // Rotating a phone past the breakpoint turns the menu into the plain nav, and Back leaves the page it was opened on.
  useEffect(() => {
    const mq = matchMedia(DESKTOP);
    const shut = () => setOpen(false);
    mq.addEventListener("change", shut);
    addEventListener("popstate", shut);
    return () => {
      mq.removeEventListener("change", shut);
      removeEventListener("popstate", shut);
    };
  }, []);

  return (
    <CrumbProvider>
      <div className={styles.shell} data-menu={open ? "open" : undefined} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
        <a href="#main" className={styles.skip} inert={open}>
          Skip to main content
        </a>

        <header className={styles.top} inert={open}>
          <Lockup />
          <Suspense fallback={null}>
            <Crumbs />
          </Suspense>
          <div className={styles.account}>{account}</div>
          <button
            ref={toggle}
            type="button"
            className={styles.circle}
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen(true)}
          >
            <svg {...stroke} width="20" height="20">
              <path d="M5 8h14M5 16h14" />
            </svg>
          </button>
        </header>

        {/* The side nav, and on phones the menu's sheet round it. Any link in it closes the sheet. */}
        <div id="menu" className={styles.side} onClick={(e) => (e.target as Element).closest("a") && setOpen(false)}>
          <div className={styles.menuTop}>
            <Lockup />
            <button ref={close} type="button" className={styles.circle} aria-label="Close menu" onClick={() => setOpen(false)}>
              <svg {...stroke} width="18" height="18">
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
          <nav aria-label="HQ" className={styles.nav}>
            {/* usePathname suspends on dynamic routes that aren't prerendered, and the links wait for the person's
                access, so only the links wait; the rest of the shell stays static. */}
            <Suspense fallback={null}>
              <NavLinks staff={staff} />
            </Suspense>
          </nav>
          <div className={styles.menuEnd}>{menuAccount}</div>
        </div>

        <main id="main" className={styles.main} inert={open}>
          <Suspense fallback={<GateLoading />}>
            <Gate staff={staff} onboarding={onboarding}>
              {children}
            </Gate>
          </Suspense>
        </main>

        <footer className={styles.footer} inert={open}>
          <Link href={tokens.href}>{tokens.label}</Link>
          <span>© 2027 Unusual Studios Private Limited</span>
        </footer>
      </div>
    </CrumbProvider>
  );
}

// The boards' own Menu and Close drawings.
const stroke = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
} as const;

function Lockup() {
  return (
    <Link href="/" className={styles.logo} aria-label="Orbit HQ">
      <Logo />
      <span>hq</span>
    </Link>
  );
}

// Only what this person can open: their API answers the rest with a 404.
function NavLinks({ staff }: { staff: Promise<Staff | null | undefined> }) {
  const path = usePathname();
  const s = use(staff) ?? null;
  const link = (item: NavItem) => (
    <li key={item.href}>
      <Link href={item.href} className={styles.navLink} aria-current={isActive(item, path) ? "page" : undefined}>
        {item.label}
      </Link>
    </li>
  );

  return (
    <>
      {opens(s, home) && <ul>{link(home)}</ul>}
      {navFor(s).map((section) => (
        <div key={section.title} className={styles.section}>
          <p aria-hidden>{section.title}</p>
          <ul aria-label={section.title}>{section.items.map(link)}</ul>
        </div>
      ))}
    </>
  );
}

// One "No access" in place of the page for an account with no staff access (Dashboard opens to any feature), and for a
// page none of the person's pages opens, where the API would answer a 404 or an error. A failed read of /me
// (undefined) isn't No access: the page shows the API's own error. An invited account goes to Onboarding instead.
function Gate({ staff, onboarding, children }: { staff: Promise<Staff | null | undefined>; onboarding: Promise<boolean>; children: ReactNode }) {
  const s = use(staff);
  const path = usePathname();
  if (s === undefined || canOpen(s, path)) return children;
  if (use(onboarding)) redirect("/onboarding");
  return (
    <div className={ui.page}>
      <PageHeader
        title="No access"
        description={
          opens(s, home)
            ? "Your staff access doesn't open this page. The platform owner can grant it in Staff."
            : "This account has no staff access to Orbit HQ. Sign out, or ask the platform owner for access."
        }
      />
    </div>
  );
}

// The title row while /me is read. A detail page's has Back before it, and its address isn't known while prerendering:
// usePathname suspends there, so the row with Back's shape stands in. Every other time the address is known.
function GateLoading() {
  return (
    <Suspense fallback={<LoadingPage back />}>
      <PlainLoading />
    </Suspense>
  );
}

function PlainLoading() {
  const path = usePathname();
  return <LoadingPage back={hasBack(path)} />;
}

// After the logo: the section, which has no page, the list, a link from a page under it, and that page's name once it
// has read it (crumb.tsx). The Dashboard has none.
function Crumbs() {
  const trail = trailFor(usePathname());
  const name = useCrumb();
  if (!trail) return null;
  const { section, item, here } = trail;
  return (
    <nav aria-label="Breadcrumb" className={styles.crumbs}>
      <ol>
        {section && <li>{section}</li>}
        <li>{here ? <span aria-current="page">{item.label}</span> : <Link href={item.href}>{item.label}</Link>}</li>
        {!here && name && (
          <li className={styles.name}>
            <span aria-current="page">{name}</span>
          </li>
        )}
      </ol>
    </nav>
  );
}
