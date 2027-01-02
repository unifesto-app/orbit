import Link from "next/link";
import { Nothing } from "../../../../(new)/_book/states";
import glass from "../../../../(new)/_shell/glass.module.css";
import { Close } from "../../../../(new)/_shell/plain";

// No event to go back to, so its corner goes Home.
export default function NotFound() {
  return (
    <Nothing title="This event isn’t on Orbit" line="The link may be old, or the event was taken down." corner={<Close href="/" />}>
      <Link href="/explore" className={`${glass.btn} ${glass.bright}`}>
        Explore what’s on
      </Link>
    </Nothing>
  );
}
