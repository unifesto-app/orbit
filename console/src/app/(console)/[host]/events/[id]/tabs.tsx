"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./event.module.css";

// The event's tabs: a nav of links, the one shown marked as the page. It scrolls sideways on a phone.
export function Tabs({ tabs }: { tabs: { label: string; href: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Event pages" className={styles.tabs}>
      {tabs.map((x) => (
        <Link key={x.href} href={x.href} aria-current={path === x.href ? "page" : undefined}>
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
