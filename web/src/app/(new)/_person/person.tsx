import { CLIP_ON, type EventCard, type PublicPerson, readClip } from "@orbit/contract";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { ByAge } from "../../(home)/by-age";
import { now as clock } from "../../(home)/event/[slug]/event";
import { Clock } from "../_event/clock";
import { ShareLink } from "../_event/mine";
import { mixedCities, tall } from "../_home/rules";
import { About } from "../_host/about";
import { Fold } from "../_host/fold";
import { Passes, PassesStyle } from "../_host/passes";
import { billOf, countsLine, nameSize, nextChange, pastDay, rowsOf } from "../_host/rules";
import { Costs, Lifted } from "../_host/run";
import { Whole } from "../_host/whole";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import s from "./person.module.css";

const ROWS = 6; // past six shows, the rest are behind "All 9 dates"

/** A performer's page (docs/design/website/hosts/, person-*): a name on a bill, like the back of a tour shirt. The nearest
 * show is the biggest and has its photo, and each after it is a size smaller. The API has no photo of them yet, and the
 * show's is never put by their name, as whoever is in it may be someone else. */
export function Person({ p, upcoming, past, links }: { p: PublicPerson; upcoming: EventCard[]; past: EventCard[]; links: PublicPerson["links"] }) {
  const at = clock();
  const clip = readClip(p.clip);
  const loved = countsLine(null, p.loves);
  return (
    <Section tone="ww" className={s.page}>
      <Clock at={nextChange([...upcoming, ...past], at)} now={at} />
      <h1 {...nameSize(p.name)} {...tall(p.name)}>
        {p.name}
      </h1>
      {p.headline && <p className={s.headline}>{p.headline}</p>}
      {loved && <p className={s.loved}>{loved}</p>}
      <div className={s.links}>
        {links.map((l, i) => (
          <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={`${glass.btn} ${glass.clear}`}>
            {l.label}
          </a>
        ))}
        <ShareLink title={p.name} path={`/p/${p.id}`} />
      </div>
      <ByAge events={upcoming}>{(shown) => (shown.length > 0 ? <Bill events={shown} now={at} /> : <Nothing />)}</ByAge>
      <div className={s.about}>
        <About player={clip && { clip, on: CLIP_ON[clip.kind], name: p.name }} banner={null} words={p.bio} large />
      </div>
      {past.length > 0 && (
        <section aria-label="Past shows" className={s.past} {...from21(...past)}>
          <h2>Past shows</h2>
          <ul role="list">
            {past.map((e) => (
              <li key={e.id} {...from21(e)}>
                <Link href={`/event/${e.slug}`}>
                  <span {...tall(e.title)}>{e.title}</span>
                  <span>{pastDay(e.startsAt, at, true)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Section>
  );
}

/** Their shows, each once. */
function Bill({ events, now }: { events: EventCard[]; now: number }) {
  const rows = rowsOf(billOf(events), now, mixedCities(events));
  return (
    <section aria-label="Coming up" className={s.bill}>
      <PassesStyle />
      <h2 className="sr-only">Coming up</h2>
      <Fold all={rows.length > ROWS ? `All ${rows.length} dates` : null} className={s.more}>
        <ol role="list">
          {rows.map(({ e, line, price, ...day }, i) => (
            <Passes key={e.id}>
              <li data-rest={i < ROWS ? undefined : ""}>
                <Link href={`/event/${e.slug}`}>
                  {i === 0 && <Lifted e={e} className={s.photo} />}
                  <span className={`${s.day} ${day.res ? "res" : "num"}`}>{day.label}</span>
                  <span className={s.what}>
                    <h3 {...tall(e.title)}>
                      <Whole text={e.title} />
                    </h3>
                    <span>{line}</span>
                  </span>
                  <Costs price={price} className={s.cost} />
                </Link>
              </li>
            </Passes>
          ))}
        </ol>
      </Fold>
    </section>
  );
}

const Nothing = () => (
  <section aria-label="Coming up" className={s.nothing}>
    <h2>Nothing coming up</h2>
    <Link href="/explore?when=today" className={`${glass.btn} ${glass.clear}`}>
      What’s on tonight
    </Link>
  </section>
);
