"use client";

import Image from "next/image";
import Link from "next/link";
import { redirect, usePathname } from "next/navigation";
import type { Staff } from "@orbit/contract";
import { Suspense, use, useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "./icons";
import { canOpen, crumbFor, home, isActive, navFor, opens, tokens, type NavItem } from "./nav";
import wordmark from "./orbit-wordmark.svg";
import styles from "./shell.module.css";
import { PageHeader } from "./ui";
import ui from "./ui.module.css";

// Same breakpoint as the AWS console: below it the side nav is a drawer.
const DESKTOP = "(min-width: 689px)";

// `staff`: the signed-in person's access, from the layout's one read of /me. The nav and the page wait for it.
// `onboarding`: an account with no access whose staff invite is under way, sent to Onboarding instead of No access.
export function Shell({
  children,
  account,
  staff,
  onboarding,
}: {
  children: ReactNode;
  account: ReactNode;
  staff: Promise<Staff | null | undefined>;
  onboarding: Promise<boolean>;
}) {
  // Desktop always shows the side nav. Phones open it as a drawer over the
  // page: everything else goes inert, focus moves in, and returns on close.
  const [drawer, setDrawer] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const nav = useRef<HTMLElement>(null);
  const wasDrawer = useRef(false);

  useEffect(() => {
    if (drawer) nav.current?.querySelector("a")?.focus();
    else if (wasDrawer.current) toggle.current?.focus();
    wasDrawer.current = drawer;
  }, [drawer]);

  // Rotating a phone past the breakpoint turns the drawer into the plain nav.
  useEffect(() => {
    const mq = matchMedia(DESKTOP);
    const onChange = () => mq.matches && setDrawer(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const closeDrawer = () => setDrawer(false);

  return (
    <div
      className={styles.shell}
      data-drawer={drawer ? "open" : undefined}
      onKeyDown={(e) => e.key === "Escape" && closeDrawer()}
    >
      <a href="#main" className={styles.skip}>
        Skip to main content
      </a>

      {/* Dark in both themes, as the AWS console's top bar is (globals.css). The breadcrumb sits in it, after the
          logo (owner, 3 Dec 2026: "move the breadcrumb to header"), where the console has its own toolbar row. */}
      <header className={styles.top} inert={drawer}>
        <button
          ref={toggle}
          type="button"
          className={styles.toggle}
          aria-label="Open navigation"
          aria-expanded={drawer}
          aria-controls="side-nav"
          onClick={() => setDrawer(true)}
        >
          <Icon name="panel" />
        </button>
        <Link href="/" className={styles.logo}>
          <Image src={wordmark} alt="Orbit" priority />
          <span className={ui.script}>Galaxy</span>
        </Link>
        <Suspense fallback={<span className={styles.crumbs} />}>
          <Crumbs />
        </Suspense>
        <a className={`${styles.topLink} ${styles.site}`} href="https://heyorbit.in" target="_blank" rel="noreferrer">
          heyorbit.in <Icon name="external" />
        </a>
        {account}
      </header>

      <nav id="side-nav" ref={nav} className={styles.side} aria-label="Galaxy">
        {/* No title: the top bar's logo already says Galaxy (owner, 3 Dec 2026). On phones this holds the drawer's close. */}
        <div className={styles.sideHeader}>
          <button type="button" className={styles.iconButton} aria-label="Close navigation" onClick={closeDrawer}>
            <Icon name="angle-left" />
          </button>
        </div>
        {/* usePathname suspends on dynamic routes that aren't prerendered, and the links wait for the person's
            access, so only the links wait; the rest of the shell stays static. */}
        <Suspense fallback={null}>
          <ActiveNavLinks staff={staff} onNavigate={closeDrawer} />
        </Suspense>
      </nav>
      <div className={styles.backdrop} onClick={closeDrawer} />

      <main id="main" className={styles.main} inert={drawer}>
        <Suspense fallback={null}>
          <Gate staff={staff} onboarding={onboarding}>
            {children}
          </Gate>
        </Suspense>
      </main>

      <footer className={styles.footer} inert={drawer}>
        <Link href={tokens.href}>{tokens.label}</Link>
        <span>© 2027 Unusual Studios Private Limited</span>
      </footer>
    </div>
  );
}

// Only what this person can open: their API answers the rest with a 404.
function ActiveNavLinks({ staff, onNavigate }: { staff: Promise<Staff | null | undefined>; onNavigate: () => void }) {
  const path = usePathname();
  const s = use(staff) ?? null;
  const link = (item: NavItem) => (
    <li key={item.href}>
      <Link
        href={item.href}
        className={styles.navLink}
        aria-current={isActive(item, path) ? "page" : undefined}
        onClick={onNavigate}
      >
        {item.label}
      </Link>
    </li>
  );

  return (
    <>
      {opens(s, home) && <ul className={styles.navList}>{link(home)}</ul>}
      {navFor(s).map((section) => (
        <details key={section.title} className={styles.section} open>
          <summary>
            <Icon name="angle-down" />
            {section.title}
          </summary>
          <ul className={styles.navList}>{section.items.map(link)}</ul>
        </details>
      ))}
    </>
  );
}

// One "No access" in place of the page for an account with no staff access (Dashboard opens to any feature), and for a
// page none of the person's features opens, where the API would answer a 404 or an error. A failed read of /me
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
            : "This account has no staff access to Galaxy. Sign out, or ask the platform owner for access."
        }
      />
    </div>
  );
}

// After the logo, which is already the link to Galaxy's home: only the current page, "/ Dashboard".
function Crumbs() {
  const current = crumbFor(usePathname());
  return (
    <nav aria-label="Breadcrumbs" className={styles.crumbs}>
      {current && (
        <ol>
          <li>
            <span aria-current="page">{current.label}</span>
          </li>
        </ol>
      )}
    </nav>
  );
}
