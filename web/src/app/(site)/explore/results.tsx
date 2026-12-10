import { categories, eventStatus, type EventCard, formatPrice, HOST_KINDS, type HostCard, isNews, statusEvent } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../../cards";
import { cardWhen, initials } from "../../format";
import { SITE } from "../../site";
import ev from "../event/[slug]/event.module.css";
import { now } from "../event/[slug]/event";
import { search } from "./explore";
import s from "./explore.module.css";
import { heading, type Params } from "./params";

// Explore's result rows, shared by /explore and /explore-next (plan F48 W15) until the swap.

export const CANT = "Explore can’t load right now. Try again in a minute.";

// Events as the artboard's rows: the picture small, title, when, category and venue, the status with its dot when it's
// news (Filling fast, Almost full, Sold out…), and the price at the right.
export function Events({ events }: { events: EventCard[] }) {
  const at = now();
  return (
    <div className={s.rows}>
      {events.map((e) => {
        const st = eventStatus(statusEvent(e), at);
        const label = categories.find((c) => c.slug === e.category)?.label;
        return (
          <Link key={e.id} href={`/event/${e.slug}`} className={`${s.row} ${s.ev}`}>
            <Art e={e} alt="" />
            <span className={ev.fact}>
              <span className={s.name}>{e.title}</span>
              <span className={ev.label}>{cardWhen(e.startsAt, e.endsAt)}</span>
              <span className={ev.label}>{[label, e.place ? e.place.venue : "Online"].filter(Boolean).join(" · ")}</span>
              {isNews(st) && (
                <span className={`${ev.status} ${s.status}`}>
                  <span aria-hidden="true" className={`${ev.dot} ${ev[st.tone]}`} />
                  {st.short}
                </span>
              )}
            </span>
            <span className={s.price}>{formatPrice(e.pricePaise ?? 0)}</span>
          </Link>
        );
      })}
    </div>
  );
}

// Narrowed: one grid of events, then the hosts the words found.
export async function Results({ p }: { p: Params }) {
  const r = await search(p);
  if (!r) return <p className={ev.note}>{CANT}</p>;
  if (!r.events.length && !r.hosts.length)
    return (
      <section className={s.section}>
        <h2>{heading(p)}</h2>
        <p className={s.none}>Nothing matches yet. Try another day, or another city.</p>
      </section>
    );
  return (
    <>
      {r.events.length > 0 && (
        <section className={s.section}>
          <ItemList events={r.events} />
          <h2>{heading(p)}</h2>
          <Events events={r.events} />
        </section>
      )}
      {r.hosts.length > 0 && (
        <section className={s.section}>
          <h2>Hosts</h2>
          <div className={s.rows}>
            {r.hosts.map((h) => (
              <Row key={h.id} h={h} line={[HOST_KINDS[h.kind as keyof typeof HOST_KINDS], h.city].filter(Boolean).join(" · ")} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// The events shown, in order, for search engines and AI answers (schema.org ItemList). Titles are the API's text, so
// `<` is escaped.
export function ItemList({ events }: { events: EventCard[] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: events.map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/event/${e.slug}`, name: e.title })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}

// A host as a row: its logo or initials, its name, and one line under it.
export function Row({ h, line }: { h: HostCard; line: string }) {
  return (
    <Link href={`/h/${h.slug}`} className={s.row}>
      {h.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={h.logo} alt="" width={64} height={64} className={ev.logo} />
      ) : (
        <span aria-hidden="true" className={ev.logo}>
          {initials(h.name)}
        </span>
      )}
      <span className={ev.fact}>
        <span className={s.name}>{h.name}</span>
        {line && <span className={ev.label}>{line}</span>}
      </span>
    </Link>
  );
}

