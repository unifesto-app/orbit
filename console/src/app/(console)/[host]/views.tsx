import { mondayOf } from "@orbit/contract";
import Link from "next/link";
import t from "./today.module.css";

// Today's Day or Week (WEB47): two links, so the view, the week and the day are all in the address. Week opens on the week
// of `day` (YYYY-MM-DD) when it isn't today. No directive: the server's error lines and the client pages both use it.
export function Views({ host, view, day }: { host: string; view: "day" | "week"; day?: string }) {
  return (
    <nav aria-label="Day or week" className={t.views}>
      <Link href={`/${host}`} aria-current={view === "day" ? "page" : undefined}>
        Day
      </Link>
      <Link href={`/${host}?view=week${day ? `&from=${mondayOf(day)}` : ""}`} aria-current={view === "week" ? "page" : undefined}>
        Week
      </Link>
    </nav>
  );
}
