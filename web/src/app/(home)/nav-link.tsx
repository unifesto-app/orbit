"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** A header link that marks the page it's on (plan F48 W15): aria-current, drawn with a Lilac underline
 * (shell.module.css). /explore-next counts as Explore; Home marks none, as "/" isn't one of the links. */
export function NavLink(props: React.ComponentProps<typeof Link> & { href: string }) {
  const here = usePathname().startsWith(props.href);
  return <Link {...props} aria-current={here ? "page" : undefined} />;
}
