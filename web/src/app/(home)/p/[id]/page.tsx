import { CLIP_ON, type EventCard, type PublicPerson, readClip } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { personShare } from "../../../share/rules";
import { day, days, oneDay } from "../../../format";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { from21 } from "../../age";
import { ByAge } from "../../age-tag";
import { Band } from "../../band";
import { Down, Fact, Mono, Out, Part, Past } from "../../detail";
import { Cards } from "../../detail-cards";
import { now as clock } from "../../event/[slug]/event";
import { Share } from "../../event/[slug]/share";
import { cardDay } from "../../h/[slug]/parts";
import { Player } from "../../player";
import { httpsOnly } from "./parts";
import { person } from "./person";
import s from "./person.module.css";

// A person's page (plan F52 W36; the Person boards, Take 1 and State 4, 16 Dec 2026): Home's band with their initials,
// name, headline and how many loved it (APP13, from 10), then Share and their own links, what's coming up (W34's Cards), Hear them first (APP24), About and past shows. With nothing
// ahead it says so above Share and leaves Coming up out. Every count and time is .num, never Resolution (numbers.test.ts).
// Owner, 7 Dec: ship with what the API has, so no followers, languages, badge, photo, Follow or "All N shows"; at
// /p/<id>, as people have no slug. Roles aren't drawn.

export async function generateMetadata({ params }: PageProps<"/p/[id]">): Promise<Metadata> {
  const id = (await params).id;
  const r = await person(id);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!r) return { title: "Person", alternates: { canonical: `/p/${id}` }, robots: { index: false } };
  const { p } = r;
  const description = [p.headline, p.bio?.trim()].filter(Boolean).join(" · ").replace(/\s+/g, " ").trim().slice(0, 160);
  const url = `/p/${p.id}`;
  // Their share image (plan NB25 WZ5), or the site's when the name can't be drawn.
  const share = personShare(p);
  const images = share.words.name ? [{ url: SITE + share.path, width: 1200, height: 630, alt: share.alt }] : OPEN_GRAPH.images;
  return {
    title: p.name,
    description,
    alternates: { canonical: url },
    openGraph: { ...OPEN_GRAPH, url, title: `${p.name} · Orbit`, description, images },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${p.name} · Orbit`, description, images },
  };
}

export default function PersonScreen({ params }: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <PersonPage params={params} />
    </Suspense>
  );
}

// "Sat 5 Dec · The Courtyard Comedy": a past show's day (or days) and its host.
const line = (e: EventCard) => `${oneDay(e.startsAt, e.endsAt) ? day(e.startsAt) : days(e.startsAt, e.endsAt)} · ${e.host.name}`;

async function PersonPage({ params }: { params: PageProps<"/p/[id]">["params"] }) {
  const id = (await params).id;
  const r = await person(id);
  // Couldn't read it (W37, HostDown): the message is the page's h1, and Try again opens the same address.
  if (!r) return <Down title="This page can’t load right now" lead="Try again in a minute." href={`/p/${id}`} label="Try again" />;
  const { p, upcoming, past } = r;
  const about = p.bio?.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean) ?? [];
  const links = httpsOnly(p.links);
  const clip = readClip(p.clip);
  const now = clock();
  return (
    <>
      <JsonLd p={p} links={links} />
      <Band className={s.band} above={<Mono name={p.name} round className={s.mono} />} title={p.name}>
        {p.headline && <p className={s.headline}>{p.headline}</p>}
        {!!p.loves && (
          <p className={s.loves}>
            <span className="num">{p.loves.toLocaleString("en-IN")}</span> loved it
          </p>
        )}
      </Band>

      <section aria-label="Share and links" className={s.acts}>
        <ByAge events={upcoming}>
          {(shown) =>
            shown.length === 0 && (
              <div className={s.none}>
                <Fact value="Nothing coming up" />
              </div>
            )
          }
        </ByAge>
        <div className={s.row}>
          <Share title={p.name} path={`/p/${p.id}`} className={`button ${s.round}`} noteClassName={s.line} />
          {links.map((l, i) => (
            <Out key={i} href={l.url} className={s.link}>
              {l.label}
            </Out>
          ))}
        </div>
      </section>

      {upcoming.length > 0 && (
        <div className={s.up}>
          <Cards id="up" title="Coming up" events={upcoming} when={(e) => cardDay(e.startsAt, now)} place={(e) => e.host.name} />
        </div>
      )}

      {(clip || about.length > 0 || past.length > 0) && (
        <div className={s.parts}>
          {clip && (
            <Part title="Hear them first">
              <Player clip={clip} on={CLIP_ON[clip.kind]} name={p.name} />
            </Part>
          )}
          {about.length > 0 && (
            <Part title="About">
              {about.map((t, i) => (
                <p key={i} className={s.text}>
                  {t}
                </p>
              ))}
            </Part>
          )}
          {past.length > 0 && (
            <Part title="Past shows" {...from21(...past)}>
              <Past events={past} line={line} />
            </Part>
          )}
        </div>
      )}
    </>
  );
}

// schema.org Person for search. Every "<" escaped so their own text can't end the script.
function JsonLd({ p, links }: { p: PublicPerson; links: PublicPerson["links"] }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: p.name,
    description: p.headline,
    url: `${SITE}/p/${p.id}`,
    ...(links.length && { sameAs: links.map((l) => l.url) }),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}
