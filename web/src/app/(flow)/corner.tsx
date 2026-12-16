"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../icons";
import f from "./frame.module.css";

// The frame's one control, as the boards draw it: Close back to the event while booking it, Sign in on a ticket.
export function Corner() {
  const event = /^\/event\/([^/]+)\/book$/.exec(usePathname())?.[1];
  return event ? (
    <Link href={`/event/${event}`} aria-label="Close and go back to the event" className={`button ${f.close}`}>
      <Icon name="close" size={18} />
    </Link>
  ) : (
    <Link href="/account" prefetch={false} className={`button ${f.signIn}`}>
      Sign in
    </Link>
  );
}
