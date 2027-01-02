import Link from "next/link";
import { now } from "../../(home)/event/[slug]/event";
import { Clock } from "../_event/clock";
import { Down } from "../_event/down";
import glass from "../_shell/glass.module.css";

const bright = `${glass.btn} ${glass.bright}`;

/** A host or a performer that couldn't be read. Try again opens the same address, a venue's pick in it too; an open page that
 * met this on a refresh of its own tries again by itself each minute. */
export function Unread() {
  const at = now();
  return (
    <Down title="This page can’t load right now" line="Try again in a minute.">
      <a href="" className={bright}>
        Try again
      </a>
      <Clock at={at + 60_000} now={at} />
    </Down>
  );
}

/** No such host or performer, or one that isn't public. */
export const Missing = () => (
  <Down title="This page isn’t on Orbit" line="The link may be old, or the page was taken down.">
    <Link href="/explore" className={bright}>
      Explore what’s on
    </Link>
  </Down>
);
