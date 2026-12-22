"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { unreadCount } from "./actions";
import { INBOX_CHANGED } from "./read";

// The unread count on the nav's Inbox pill (shell.tsx): read again on every navigation, after a mark-read, and every
// minute while the tab is in view (and as it comes back into view).
export function useUnread() {
  const path = usePathname();
  const [n, setN] = useState(0);

  useEffect(() => {
    let live = true;
    const load = () => void unreadCount().then((c) => live && c !== null && setN(c));
    load();
    const tick = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    const onVisible = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(INBOX_CHANGED, load);
    return () => {
      live = false;
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(INBOX_CHANGED, load);
    };
  }, [path]);

  return n;
}
