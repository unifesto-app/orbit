"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../icons";
import styles from "../shell.module.css";

// The plain frame's corner, as each artboard draws it: Close home on sign-in, Close back to the event while booking it.
// A ticket's page has its own frame now, (flow).
export function Corner() {
  const path = usePathname();
  const event = /^\/event\/([^/]+)\/book$/.exec(path)?.[1];
  return (
    <Link href={event ? `/event/${event}` : "/"} aria-label={event ? "Close and go back to the event" : "Close"} className={`button ${styles.close}`}>
      <Icon name="close" size={18} />
    </Link>
  );
}
