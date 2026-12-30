"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MeLink } from "../(home)/me-link";
import { Icon } from "../icons";
import f from "./frame.module.css";
import { leaving } from "./leave";

// The frame's one control, as the boards draw it: Close back to the event while booking it, or to the venue
// from a slot held there (WEB52; it lets the slot go first, leave.ts), Close back Home on sign-in
// (plan F53 W38) and at the door (EVENT15; its path doesn't say the event), Sign in or Account on a ticket.
export function Corner() {
  const path = usePathname();
  const event = /^\/event\/([^/]+)\/book$/.exec(path)?.[1];
  if (event)
    return (
      <Link href={`/event/${event}`} aria-label="Close and go back to the event" className={`button ${f.close}`}>
        <Icon name="close" size={18} />
      </Link>
    );
  const venue = /^\/h\/([^/]+)\/book\/[^/]+$/.exec(path)?.[1];
  if (venue)
    return (
      <Link
        href={`/h/${venue}`}
        prefetch={false}
        aria-label="Close and go back to the venue"
        className={`button ${f.close}`}
        onClick={(e) => {
          const go = leaving();
          if (!go || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab leaves nothing
          e.preventDefault();
          go();
        }}
      >
        <Icon name="close" size={18} />
      </Link>
    );
  if (path === "/login" || path.startsWith("/door/"))
    return (
      <Link href="/" aria-label="Close" className={`button ${f.close}`}>
        <Icon name="close" size={18} />
      </Link>
    );
  return <MeLink className={`button ${f.signIn}`} />;
}
