import type { EventCard, PublicPerson } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Art, PosterCard } from "../../../cards";
import { day, days, initials, oneDay } from "../../../format";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import ev from "../../event/[slug]/event.module.css";
import { Share } from "../../../(home)/event/[slug]/share";
import h from "../../h/[slug]/host.module.css";
import { httpsOnly } from "./parts";
import { person } from "./person";
import s from "./person.module.css";

// A person's page (heyorbit.in redesign, 7 Dec 2026: the Performer artboard): their initials, name, headline, Share and
// their own links, what's coming up, About, and past shows. Owner, 7 Dec: ship with what the API has, so no followers,
// counts, languages, badge, photo, Follow or "All N shows"; at /p/<id>, as people have no slug. Roles aren't drawn.

export async function generateMetadata({ params }: PageProps<"/p/[id]">): Promise<Metadata> {
  const id = (await params).id;
  const r = await person(id);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!r) return { title: "Person", alternates: { canonical: `/p/${id}` }, robots: { index: false } };
  const { p } = r;
  const description = [p.headline, p.bio?.trim()].filter(Boolean).join(" · ").replace(/\s+/g, " ").trim().slice(0, 160);
  const url = `/p/${p.id}`;
  return {
    title: p.name,
    description,
    alternates: { canonical: url },
    openGraph: { ...OPEN_GRAPH, url, title: `${p.name} · Orbit`, description },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${p.name} · Orbit`, description, images: OPEN_GRAPH.images },
  };
}

export default function PersonScreen({ params }: PageProps<"/p/[id]">) {
  return (
    <Suspense fallback={<div className={ev.space} />}>
      <PersonPage params={params} />
    </Suspense>
  );
}

// "Sun 14 Dec · The Courtyard Comedy": its day (or days) and its host, as the artboard's cards and rows.
const line = (e: EventCard) => `${oneDay(e.startsAt, e.endsAt) ? day(e.startsAt) : days(e.startsAt, e.endsAt)} · ${e.host.name}`;

async function PersonPage({ params }: { params: PageProps<"/p/[id]">["params"] }) {
  const r = await person((await params).id);
  if (!r) return <p className={ev.note}>This page can’t load right now. Try again in a minute.</p>;
  const { p, upcoming, past } = r;
  const about = p.bio?.split(/\n\s*\n/).map((t) => t.trim()).filter(Boolean) ?? [];
  const links = httpsOnly(p.links);
  return (
    <>
      <JsonLd p={p} links={links} />
      <div className={s.hero}>
        <span aria-hidden="true" className={s.disc}>
          {initials(p.name)}
        </span>
        <div className={s.panel}>
          <div className={ev.head}>
            <h1>{p.name}</h1>
            <span className={s.headline}>{p.headline}</span>
          </div>
          <div className={`${ev.actions} ${s.actions}`}>
            <Share title={p.name} path={`/p/${p.id}`} className={`button ${ev.round}`} noteClassName={ev.line} />
            {links.map((l, i) => (
              <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={`button ${s.link}`}>
                {l.label}
              </a>
            ))}
          </div>
        </div>
      </div>
      {upcoming.length > 0 && (
        <section className={ev.more}>
          <h2>Coming up</h2>
          <div className={ev.wk}>
            {upcoming.map((c) => (
              <PosterCard key={c.id} e={c} line={line(c)} />
            ))}
          </div>
        </section>
      )}
      {(about.length > 0 || past.length > 0) && (
        <div className={h.duo}>
          {about.length > 0 && (
            <section className={h.about}>
              <h2>About</h2>
              {about.map((t, i) => (
                <p key={i}>{t}</p>
              ))}
            </section>
          )}
          {past.length > 0 && (
            <section className={h.past}>
              <h2>Past shows</h2>
              {past.map((c) => (
                <Link key={c.id} href={`/event/${c.slug}`} className={h.row}>
                  <Art e={c} alt="" />
                  <span className={ev.fact}>
                    <span className={h.title}>{c.title}</span>
                    <span className={ev.label}>{line(c)}</span>
                  </span>
                </Link>
              ))}
            </section>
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
