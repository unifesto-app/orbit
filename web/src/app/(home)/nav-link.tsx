"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

/** A header link that marks the page it's on (plan F48 W15): aria-current, drawn with a Lilac underline
 * (shell.module.css). Home marks none, as "/" isn't one of the links. */
export function NavLink(props: React.ComponentProps<typeof Link> & { href: string }) {
  // A page with a param in its address (/careers/[slug], W21) knows it only when asked for, so the mark streams in in its
  // own boundary, the link drawn unmarked till then, instead of holding up the page (as the root layout's Visit).
  return (
    <Suspense fallback={<Link {...props} />}>
      <Marked {...props} />
    </Suspense>
  );
}

function Marked(props: React.ComponentProps<typeof Link> & { href: string }) {
  const here = usePathname().startsWith(props.href);
  return <Link {...props} aria-current={here ? "page" : undefined} />;
}

/** The shared header on every page but Home, whose hero draws its own (live hero, 17 Dec 2026). By address, not by a
 * CSS :has(), as Next keeps a page it left hidden in the DOM. A page that knows its address only when asked draws it
 * till then. */
export function OffHome({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={children}>
      <Off>{children}</Off>
    </Suspense>
  );
}

function Off({ children }: { children: React.ReactNode }) {
  return usePathname() === "/" ? null : children;
}
