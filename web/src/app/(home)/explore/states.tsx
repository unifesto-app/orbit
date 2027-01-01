import { type EventCard, eventStatus, formatPrice, HOST_KINDS, type HostCard, isNews, SEARCH_EVENTS, SEARCH_HOSTS, statusEvent } from "@orbit/contract";
import Link from "next/link";
import { now as clock } from "../event/[slug]/event";
import { Art } from "../../cards";
import { dateParts, day, initials, time } from "../../format";
import { SITE } from "../../site";
import { from21 } from "../age";
import { ByAge, Tag21 } from "../age-tag";
import { lit } from "../defs";
import l from "../loved.module.css";
import { Card } from "../week";
import { counted } from "./count";
import { search } from "./explore";
import { dayName, exploreHref, heading, noMatch, type Params } from "./params";
import s from "./explore.module.css";
import t from "./states.module.css";
import { Figures } from "../figures";

// Explore's states (plan F48 W16; ExploreResults, ExploreFilter, ExploreEmpty, ExploreNone and ExploreDown boards, each
// with its Mobile twin, approved 11 Dec 2026): what a search found, and the message for nothing on, nothing found and
// can't load. Server parts, no client JS.

/** Narrowed: the events, then the hosts the words found. Words count each heading ("6 events", "3 hosts"); a pick with
 * no words keeps its own heading ("Comedy, this weekend"), and the search returns hosts only for words. */
export async function Narrowed({ p }: { p: Params }) {
  const r = await search(p);
  if (!r) return <Failed p={p} />;
  return (
    <>
      {r.events.length > 0 && (
        <section aria-labelledby="events" className={s.section} {...from21(...r.events)}>
          <ItemList events={r.events} />
          <h2 id="events">{p.q ? <ByAge events={r.events}>{(shown) => `${counted(shown.length, "event", SEARCH_EVENTS)}${p.day ? ` on ${dayName(p.day)}` : ""}`}</ByAge> : heading(p)}</h2>
          <Events events={r.events} />
        </section>
      )}
      {r.hosts.length > 0 && (
        <section aria-labelledby="hosts" className={s.section}>
          <h2 id="hosts">{counted(r.hosts.length, "host", SEARCH_HOSTS)}</h2>
          <Hosts hosts={r.hosts} />
        </section>
      )}
      <ByAge events={r.events}>
        {(shown) =>
          !shown.length &&
          !r.hosts.length && <Message heading={noMatch(p, clock())} line="Try another day, or another city." to={exploreHref({ in: p.in }, {})} label="Clear search" art="empty" />
        }
      </ByAge>
    </>
  );
}

// The events shown, in order, for search engines and AI answers (schema.org ItemList). Titles are the API's text, so
// `<` is escaped.
function ItemList({ events }: { events: EventCard[] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: events.map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/event/${e.slug}`, name: e.title })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}

// "Today", or "Fri 11": India's day, as the boards write it.
const dayOf = (at: string, now: number) => {
  const { weekday, date } = dateParts(at);
  return day(at) === day(new Date(now).toISOString()) ? "Today" : `${weekday} ${date}`;
};

// The events in the order the API sends them (soonest first). Two lists, one shown: Home's poster cards in a grid on
// a desktop, rows with a small poster on a phone (states.module.css switches them at 768).
function Events({ events }: { events: EventCard[] }) {
  const now = clock();
  const shown = events.map((e) => ({ e, st: eventStatus(statusEvent(e), now), on: dayOf(e.startsAt, now), venue: e.place ? e.place.venue : "Online" }));
  return (
    <>
      <div className={t.grid}>
        {shown.map(({ e, st, on, venue }) => (
          <Card key={e.id} e={e} when={on} place={venue}>
            {isNews(st) && (
              <span className={s.status}>
                <Figures text={st.short} />
              </span>
            )}
          </Card>
        ))}
      </div>
      <div className={t.rows}>
        {shown.map(({ e, st, on, venue }) => (
          <Link key={e.id} href={`/event/${e.slug}`} className={t.row} {...from21(e)}>
            <Art e={e} alt="" lazy className={t.thumb} />
            <span className={t.words}>
              <span className={t.title}>{e.title}</span>
              <span className={t.when}>
                <span className="num">{`${on}, ${time(e.startsAt)}`}</span>
                {` · ${venue}`}
                <Tag21 e={e} />
              </span>
              <span className={t.price}>
                <span className="num">{formatPrice(e.pricePaise ?? 0)}</span>
                {isNews(st) && (
                  <span className={t.status}>
                    <Figures text={st.short} />
                  </span>
                )}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}

// Most loved's squares at a 6px corner: the logo, else initials in Resolution, on the board's three colours in turn.
// A grid on a desktop; rows with 64px squares on a phone (the same markup, reflowed).
const TONES = [l.c1, l.c2, l.c0];

function Hosts({ hosts }: { hosts: HostCard[] }) {
  return (
    <ul className={t.hosts}>
      {hosts.map((h, i) => (
        <li key={h.id}>
          <Link href={`/h/${h.slug}`} className={`${l.item} ${t.host} ${TONES[i % TONES.length]}`}>
            {h.logo ? (
              // The name is right under it: alt "". Below the fold: lazy.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={h.logo} alt="" width={200} height={200} loading="lazy" className={`${l.mono} ${l.host} ${t.sq}`} />
            ) : (
              // The initials in their own span: cqw measures the box around them, not the box that is the container.
              <span aria-hidden="true" className={`${l.mono} ${l.host} ${t.sq}`}>
                <span className={`${l.res} ${l.ini} ${t.ini}`}>{initials(h.name)}</span>
              </span>
            )}
            <span className={t.hostWords}>
              <span className={`${l.name} ${t.name}`}>{h.name}</span>
              <span className={`${l.line} ${t.line}`}>{[HOST_KINDS[h.kind as keyof typeof HOST_KINDS], h.city].filter(Boolean).join(" · ")}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Browse with nothing on: anywhere, or in the picked city. */
export function NothingOn({ city }: { city?: string }) {
  return (
    <Message
      heading={city ? `Nothing on in ${city} yet` : "Nothing on yet"}
      line={city ? "Try another city." : "Check back soon, or put your own on Orbit."}
      to="/for-hosts"
      label="For hosts"
      art="lit"
    />
  );
}

/** A read that failed: try the same URL again. */
export function Failed({ p }: { p: Params }) {
  return <Message heading="Explore can’t load right now" line="Try again in a minute." to={exploreHref(p, {})} label="Try again" />;
}

// The one message part: a heading, one line and one glass button, the art beside them on a desktop and above them on a
// phone.
function Message({ heading, line, to, label, art }: { heading: string; line: string; to: string; label: string; art?: "lit" | "empty" }) {
  return (
    <section aria-labelledby="state" className={`${s.section} ${t.message}`}>
      <div className={t.say}>
        <h2 id="state">{heading}</h2>
        <p>{line}</p>
        <Link href={to} className={`button ${t.button}`}>
          {label}
        </Link>
      </div>
      {art && <Orbits lit={art === "lit"} />}
    </section>
  );
}

// Two thin tilted orbits in Lilac; lit, a pearl rides one and a spark the other (the boards' own SVG).
function Orbits({ lit: on }: { lit: boolean }) {
  return (
    <div aria-hidden="true" className={t.art}>
      <svg viewBox="0 0 480 360" preserveAspectRatio="xMidYMid meet">
        <ellipse cx="240" cy="180" rx="226" ry="72" transform="rotate(-18 240 180)" />
        <ellipse cx="240" cy="180" rx="190" ry="56" transform="rotate(32 240 180)" />
        {on && (
          <>
            <use href={`#${lit.pearl}`} x="318" y="44" width="112" height="123" />
            <use href={`#${lit.spark}`} x="88" y="218" width="56" height="62" />
          </>
        )}
      </svg>
    </div>
  );
}
