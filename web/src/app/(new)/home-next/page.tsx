import type { Metadata } from "next";
import { Banner } from "../_home/banner";
import { Big } from "../_home/big";
import { Hosting } from "../_home/hosting";
import { Loved } from "../_home/loved";
import { Play } from "../_home/play";
import { Saturday } from "../_home/saturday";
import { Ticket } from "../_home/ticket";
import { Tonight } from "../_home/tonight";

// The new Home, built here step by step and hidden: nothing links to it and search leaves it out. It takes / when the
// last step moves this file there (docs/design/website/home-plan.md, S11).
export const metadata: Metadata = { robots: { index: false, follow: false } };

// Its lists come in the first HTML on purpose, as today's Home's do ((home)/page.tsx).
export const instant = false;

export default function HomeNext() {
  return (
    <>
      <h1 className="sr-only">What’s on, on Orbit</h1>
      <Banner />
      <Tonight />
      <Play />
      <Saturday />
      <Big />
      <Loved />
      <Ticket />
      <Hosting />
    </>
  );
}
