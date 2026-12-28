import { type EventCard, eventStatus, isNews, statusEvent } from "@orbit/contract";
import { from21 } from "./age";
import d from "./detail.module.css";
import { now as clock } from "./event/[slug]/event";
import { Figures } from "./figures";
import { Card } from "./week";
import w from "./week.module.css";

// detail.tsx's Cards (plan F52 W34), in a file of its own: Book's client code imports detail.tsx, and Card's module reads
// Home's cached lists, which only a server can.

/** A heading over Home's cards: a grid on a desktop, the snap rail on a phone. Times in .num; the status when it's news
 * ("Filling fast"); `when` says the day (in .num) and `place` where (or whose). */
export function Cards({ title, id, events, when, place }: { title: string; id: string; events: EventCard[]; when: (e: EventCard) => string; place: (e: EventCard) => string }) {
  const now = clock();
  return (
    <section aria-labelledby={id} className={d.cards} {...from21(...events)}>
      <h2 id={id}>{title}</h2>
      <div className={w.cards}>
        {events.map((e) => {
          const st = eventStatus(statusEvent(e), now);
          return (
            <Card key={e.id} e={e} small when={when(e)} place={place(e)}>
              {isNews(st) && (
                <span className={d.news}>
                  <Figures text={st.short} />
                </span>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
