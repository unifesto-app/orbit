import { formatPrice } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { dateParts, timeUp } from "../format";
import { ByAge, Tag21 } from "./age-tag";
import { from21 } from "./age";
import { homeData } from "./data";
import { Down } from "./detail";
import n from "./not-found.module.css";
import { PosterCard } from "./poster";

// Not found (web_take3.py notfound(), T3NotFound and T3NotFoundPhone; WEB62): every (home) page that calls notFound(): a
// host, a person, an event, a job opening. The message, then three of this week's events. Still a 200 while the page
// streams (a true 404 is parked); Next adds the noindex itself.
export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return (
    <>
      <Down title="This page isn’t on Orbit" lead="The link may be wrong, or the page was taken down." href="/explore" label="Explore what’s on" tint="iris" />
      {/* Home's read, kept a minute; in its own boundary so a page found missing at request time doesn't wait on it */}
      <Suspense fallback={null}>
        <OnThisWeek />
      </Suspense>
    </>
  );
}

/** The week's first three events (without the 21+ ones for someone under 21); none, or a failed read, leaves it out. */
async function OnThisWeek() {
  const events = (await homeData()).week.flatMap((d) => d.events);
  return (
    <ByAge events={events}>
      {(shown) =>
        shown.length > 0 && (
          <section className={n.week} {...from21(...shown.slice(0, 3))}>
            <h2>On this week</h2>
            <div className={n.row}>
              {shown.slice(0, 3).map((e) => (
                <PosterCard
                  key={e.id}
                  href={`/event/${e.slug}`}
                  pic={e}
                  top={`${dateParts(e.startsAt).weekday} ${timeUp(e.startsAt)}`}
                  title={e.title}
                  line={
                    <>
                      {e.host.name} · <span className="num">{formatPrice(e.pricePaise ?? 0)}</span>
                      <Tag21 e={e} />
                    </>
                  }
                  className={n.card}
                />
              ))}
            </div>
          </section>
        )
      }
    </ByAge>
  );
}
