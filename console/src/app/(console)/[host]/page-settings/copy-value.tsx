"use client";

import { useEffect, useState } from "react";
import home from "../home.module.css";
import styles from "./page.module.css";

// A DNS record's name or value: the words, and Copy, "Copied" for 2 seconds.
export function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <span className={styles.record}>
      <span>{value}</span>
      <button type="button" className={home.btn} aria-label={`Copy the ${label}`} onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => {})}>
        <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
      </button>
    </span>
  );
}
