import type { Metadata } from "next";
import { Big } from "../big";
import { Hero } from "../hero";
import { Hosting } from "../hosting";
import { Kinds } from "../kinds";
import { Play } from "../play";
import { Ticket } from "../ticket";
import { Week } from "../week";

// The new Home (plan F48), built here until it replaces /; kept out of search till then (10 Dec 2026). One slot per
// section, in page order: each slice replaces its own line.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function HomeNext() {
  return (
    <>
      <Hero />

      <Week />

      <Big />

      <Kinds />

      {/* most loved (W13) */}

      <Play />

      <Ticket />

      <Hosting />
    </>
  );
}
