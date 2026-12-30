"use client";

import { formatPrice } from "@orbit/contract";
import { useEffect, useState } from "react";
import { dateParts, timeUp } from "../format";
import { from21 } from "./age";
import { ByAge, Tag21 } from "./age-tag";
import n from "./not-found.module.css";
import { PosterCard } from "./poster";
import { onThisWeek } from "./week-action";

type Shown = Awaited<ReturnType<typeof onThisWeek>>;

/** Not found's three of this week's events (without the 21+ ones for someone under 21), asked for once it's on screen;
 * none, or a failed read, shows nothing. */
export function OnThisWeek() {
  const [events, setEvents] = useState<Shown>([]);
  useEffect(() => {
    let on = true;
    onThisWeek()
      .then((e) => on && setEvents(e))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, []);
  return (
    <ByAge events={events}>
      {(all) => {
        const shown = all.slice(0, 3);
        return (
          shown.length > 0 && (
            <section className={n.week} {...from21(...shown)}>
              <h2>On this week</h2>
              <div className={n.row}>
                {shown.map((e) => (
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
        );
      }}
    </ByAge>
  );
}
