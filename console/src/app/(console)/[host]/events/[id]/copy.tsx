"use client";

import { useEffect, useState } from "react";
import home from "../../home.module.css";
import t from "../../today.module.css";
import styles from "./event.module.css";

// Copy link: the event's public address to the clipboard, "Copied" for 2 seconds.
export function CopyLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      className={`${home.btn} ${t.go} ${styles.start}`}
      onClick={() =>
        navigator.clipboard.writeText(url).then(
          () => setCopied(true),
          () => {},
        )
      }
    >
      <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
    </button>
  );
}
