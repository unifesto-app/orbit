import type { Metadata } from "next";
import { Down } from "./detail";
import { OnThisWeek } from "./on-this-week";

// Not found (web_take3.py notfound(), T3NotFound and T3NotFoundPhone; WEB62): every (home) page that calls notFound(): a
// host, a person, an event, a job opening. The message, then three of this week's events, asked for once the page is
// shown (on-this-week.tsx): Next sends this file with every (home) route, so it reads nothing itself. Still a 200 while
// the page streams (a true 404 is parked); Next adds the noindex itself.
export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <>
      <Down title="This page isn’t on Orbit" lead="The link may be wrong, or the page was taken down." href="/explore" label="Explore what’s on" tint="iris" />
      <OnThisWeek />
    </>
  );
}
