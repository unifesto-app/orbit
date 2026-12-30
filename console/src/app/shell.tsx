"use client";

import type { Team } from "@orbit/contract";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Suspense, use, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { badge } from "../inbox";
import { defaultHost, initials, isActive, navFor, roleLine } from "../nav";
import { useUnread } from "./(console)/inbox/link";
import styles from "./shell.module.css";

// Who's signed in, from (console)/layout.tsx's one read of /me; null when it didn't answer. `titles`: an Event lead's or
// Crew's events, by id, for the nav; `onShows`: the venues on someone else's event.
export type Account = { name: string | null; teams: Team[]; titles: Record<string, string>; onShows: string[] } | null;

// Take 1's frame (Console canvas, Main.dc.html): the side nav beside the page, and at phone width a bar on top (Take 15).
// Charcoal only. The wordmark renders at once; what comes from /me and the address waits in Suspense.
export function Shell({ children, account }: { children: ReactNode; account: Promise<Account> }) {
  return (
    <div className={styles.shell}>
      <a href="#main" className={styles.skip}>
        Skip to main content
      </a>
      <nav aria-label="Console" className={styles.side}>
        <Link href="/" className={styles.mark}>
          console
        </Link>
        <Suspense fallback={null}>
          <Nav account={account} />
        </Suspense>
      </nav>
      <main id="main" className={styles.main}>
        {children}
      </main>
    </div>
  );
}

// Inside a host's pages the current host is the one in the address; anywhere else, the default one.
// ponytail: outside a host's pages the switcher shows the default host, not the last one picked. Remember the last one
// (a cookie set in proxy.ts) when someone with several hosts needs it.
function Nav({ account }: { account: Promise<Account> }) {
  const a = use(account);
  const path = usePathname();
  const { host } = useParams<{ host?: string }>();
  const unread = useUnread();
  const teams = a?.teams ?? [];
  const current = teams.find((t) => t.hostId === host) ?? defaultHost(teams);

  return (
    <>
      {current && <HostSwitch teams={teams} current={current} />}
      <ul className={styles.navList}>
        {navFor(current, a?.titles, a?.onShows).map((item) => {
          const count = item.href === "/inbox" ? badge(unread) : null;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={styles.pill}
                aria-current={isActive(item, path) ? "page" : undefined}
                aria-label={count ? `${item.label}, ${unread} unread` : undefined}
              >
                {item.label}
                {count && (
                  <span className={`num ${styles.count}`} aria-hidden="true">
                    {count}
                  </span>
                )}
              </Link>
            </li>
          );
        })}
        {/* Everyone's, so not in navFor: at the foot over Account, and last among the pills on a phone. */}
        <li className={styles.help}>
          <Link href="/help" className={styles.pill} aria-current={path === "/help" ? "page" : undefined}>
            Help
          </Link>
        </li>
      </ul>
      <Link href="/account" className={styles.account}>
        <span className={styles.avatar} aria-hidden="true">
          {initials(a?.name)}
        </span>
        <span className={styles.who}>
          {a?.name && <span className={styles.name}>{a.name}</span>}
          <span className={styles.line}>Account</span>
        </span>
      </Link>
    </>
  );
}

const letter = (name: string) => [...name.trim()][0]?.toUpperCase() ?? "";

// A disclosure: the list of the person's hosts under the pill, each a link to its Home. Escape (focus back on the
// button), a click outside, or picking a host closes it.
function HostSwitch({ teams, current }: { teams: Team[]; current: Team }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className={styles.host}>
      <button
        ref={button}
        type="button"
        className={styles.hostButton}
        aria-expanded={open}
        aria-controls={list}
        onClick={() => setOpen(!open)}
      >
        <span className={styles.hostMark} aria-hidden="true">
          {letter(current.name)}
        </span>
        <span className={styles.hostText}>
          <span className={styles.hostName}>{current.name}</span>
          <span className={styles.line}>{roleLine(current)}</span>
        </span>
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <path d="M5 6l3-3 3 3M5 10l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <ul id={list} className={styles.hosts} hidden={!open}>
        {teams.map((t) => (
          <li key={t.hostId}>
            <Link
              href={`/${t.hostId}`}
              className={styles.hostRow}
              aria-current={t.hostId === current.hostId ? "true" : undefined}
              onClick={() => setOpen(false)}
            >
              <span className={styles.rowMark} aria-hidden="true">
                {letter(t.name)}
              </span>
              <span className={styles.hostText}>
                <span className={styles.name}>{t.name}</span>
                <span className={styles.line}>{roleLine(t)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
