"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";
import home from "../[host]/home.module.css";
import { markRead } from "./actions";

// Told after a mark-read, so the count beside Inbox reads again at once (link.tsx).
export const INBOX_CHANGED = "orbit:inbox";
const changed = () => window.dispatchEvent(new Event(INBOX_CHANGED));

// The page's unread rows in that app, read once they've been shown.
export function SeenOnView({ app, ids }: { app: string; ids: string[] }) {
  const key = ids.join();
  useEffect(() => {
    if (!key) return;
    void markRead(app, key.split(",")).then((ok) => ok && changed());
  }, [app, key]);
  return null;
}

export function MarkAll({ app }: { app: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  return (
    <button
      type="button"
      className={`${home.btn} ${home.glass} ${home.tall}`}
      disabled={busy}
      onClick={() =>
        start(async () => {
          if (await markRead(app)) {
            changed();
            document.getElementById("inbox-title")?.focus(); // the button goes once nothing is unread
          }
          router.refresh();
        })
      }
    >
      Mark all read
    </button>
  );
}
