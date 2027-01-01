"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { hereOf } from "./here";

type Props = React.ComponentProps<typeof Link> & { href: "/explore" | "/for-hosts"; "data-to"?: string };

/** A link that says when it's the page you're on: aria-current, which the navbar's copies show as a colour, never an
 * underline (owner's drawings, 1 Jan 2027). */
export function NavLink(props: Props) {
  // A page with a param in its address knows it only when asked, so the mark streams in on its own instead of holding up
  // the page, the link drawn unmarked till then
  return (
    <Suspense fallback={<Link {...props} />}>
      <Marked {...props} />
    </Suspense>
  );
}

function Marked(props: Props) {
  return <Link {...props} aria-current={hereOf(usePathname()) === props.href ? "page" : undefined} />;
}
