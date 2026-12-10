import type { Metadata } from "next";
import { Hero } from "../hero";
import { Hosting } from "../hosting";
import { Ticket } from "../ticket";

// The new Home (plan F48), built here until it replaces /; kept out of search till then (10 Dec 2026). One slot per
// section, in page order: each slice replaces its own line.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function HomeNext() {
  return (
    <>
      <Hero />

      {/* what's on this week (W4) */}

      {/* big ones (W8) */}

      {/* kinds line (W4) */}

      {/* most loved (W13) */}

      {/* play by the hour (W5) */}

      <Ticket />

      <Hosting />
    </>
  );
}
