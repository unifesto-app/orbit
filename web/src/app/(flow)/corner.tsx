"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MeLink } from "../(home)/me-link";
import { Icon } from "../icons";
import f from "./frame.module.css";

// The frame's one control, as the boards draw it: Close back to the event while booking it, Close back Home on sign-in
// (plan F53 W38), Sign in or Account on a ticket.
export function Corner() {
  const path = usePathname();
  const event = /^\/event\/([^/]+)\/book$/.exec(path)?.[1];
  if (event)
    return (
      <Link href={`/event/${event}`} aria-label="Close and go back to the event" className={`button ${f.close}`}>
        <Icon name="close" size={18} />
      </Link>
    );
  if (path === "/login")
    return (
      <Link href="/" aria-label="Close" className={`button ${f.close}`}>
        <Icon name="close" size={18} />
      </Link>
    );
  return <MeLink className={`button ${f.signIn}`} />;
}
