import Link from "next/link";
import { Down } from "../../_event/down";
import glass from "../../_shell/glass.module.css";

export default function NotFound() {
  return (
    <Down title="This event isn’t on Orbit" line="The link may be old, or the event was taken down.">
      <Link href="/explore" className={`${glass.btn} ${glass.bright}`}>
        Explore what’s on
      </Link>
    </Down>
  );
}
