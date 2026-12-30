"use client";

import Link from "next/link";
import { PageHeader, ui } from "../ui";

// A page that threw, inside the shell. What went wrong isn't shown: it may name what this person can't see.
export default function PageError({ retry }: { retry: () => void }) {
  return (
    <div className={ui.page}>
      <PageHeader title="Something went wrong" description="This page didn't load. Try again in a minute." />
      <div className={ui.row}>
        <button type="button" className={ui.btn} onClick={() => retry()}>
          Try again
        </button>
        <Link href="/" className={ui.btn}>
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
