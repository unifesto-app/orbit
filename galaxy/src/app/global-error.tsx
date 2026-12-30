"use client";

import "@orbit/tokens/tokens.css";
import "./globals.css";
import { fonts } from "./fonts";
import { PageHeader, ui } from "./ui";

// The shell or the root layout itself threw: this stands in for the whole document, so it brings its own styles and fonts.
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" className={fonts}>
      <body>
        <title>Something went wrong | Orbit HQ</title>
        <main className={`${ui.page} ${ui.alone}`}>
          <PageHeader title="Something went wrong" description="Orbit HQ didn't load. Try again in a minute." />
          <div className={ui.row}>
            <button type="button" className={ui.btn} onClick={() => retry()}>
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a full load: the router may be what failed */}
            <a href="/" className={ui.btn}>
              Go to dashboard
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
