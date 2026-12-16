import { HOST_KINDS, type PublicHost } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Art, PosterCard } from "../../../cards";
import { day, initials } from "../../../format";
import { Verified } from "../../../icons";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import ev from "../../event/[slug]/event.module.css";
import { Share } from "../../../(home)/event/[slug]/share";
import { Follow } from "./follow";
import { host } from "./host";
import s from "./host.module.css";

// A host's page (heyorbit.in redesign, 7 Dec 2026: the Host artboard): its banner, the panel beside it (logo, name, kind
// and followers, city, Follow and Share), what's coming up, About, and past events. Owner, 7 Dec: the API has no
// address, usual nights or "N went" yet, so the city stands in for the address and the rest waits; parent, clubs and
// website aren't drawn.

export async function generateMetadata({ params }: PageProps<"/h/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  const r = await host(slug);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!r) return { title: "Host", alternates: { canonical: `/h/${slug}` }, robots: { index: false } };
  const { h } = r;
  const description = (h.about?.trim() || `${HOST_KINDS[h.kind]} · ${h.city}`).replace(/\s+/g, " ").trim().slice(0, 160);
  const url = `/h/${h.slug}`;
  const image = h.banner ?? h.logo;
  const images = image ? [{ url: image, alt: h.name }] : OPEN_GRAPH.images;
  return {
    title: h.name,
    description,
    alternates: { canonical: url },
    openGraph: { ...OPEN_GRAPH, url, title: `${h.name} · Orbit`, description, images },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${h.name} · Orbit`, description, images },
  };
}

export default function HostScreen({ params }: PageProps<"/h/[slug]">) {
  return (
    <Suspense fallback={<div className={ev.space} />}>
      <HostPage params={params} />
    </Suspense>
  );
}

async function HostPage({ params }: { params: PageProps<"/h/[slug]">["params"] }) {
  const r = await host((await params).slug);
  if (!r) return <p className={ev.note}>This page can’t load right now. Try again in a minute.</p>;
  const { h, upcoming, past } = r;
  const about = h.about?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const cut = h.name.lastIndexOf(" ") + 1;
  const meta = [HOST_KINDS[h.kind], h.followers !== null && `${h.followers.toLocaleString("en-IN")} followers`].filter(Boolean).join(" · ");
  return (
    <>
      <JsonLd h={h} />
      <div className={s.hero}>
        {/* The banner whole-width on its 4:3, or a flat fill of the same shape */}
        <Art e={{ wide: h.banner, poster: null, tone: null }} alt="" className={s.banner} />
        <aside className={s.panel}>
          <div className={ev.head}>
            {h.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={h.logo} alt="" width={64} height={64} className={ev.logo} />
            ) : (
              <span aria-hidden="true" className={ev.logo}>
                {initials(h.name)}
              </span>
            )}
            {/* The badge stays on the line with the name's last word, never alone under it. */}
            <h1>
              {h.verified ? (
                <>
                  {h.name.slice(0, cut)}
                  <span className={s.keep}>
                    {h.name.slice(cut)}{" "}
                    <span className={s.badge}>
                      <Verified size={30} />
                    </span>
                  </span>
                </>
              ) : (
                h.name
              )}
            </h1>
            <span className={s.meta}>{meta}</span>
          </div>
          <div className={ev.fact}>
            <span className={ev.value}>{h.city}</span>
          </div>
          <div className={s.follow}>
            <div className={ev.actions}>
              <Follow hostId={h.id} className={`button ${s.big}`} errorClassName={ev.line} />
              <Share title={h.name} path={`/h/${h.slug}`} className={`button ${ev.round}`} noteClassName={ev.line} />
            </div>
            <p className={s.home}>Their new events land on your Home</p>
          </div>
        </aside>
      </div>
      {upcoming.length > 0 && (
        <section className={ev.more}>
          <h2>Coming up</h2>
          <div className={ev.wk}>
            {upcoming.map((c) => (
              <PosterCard key={c.id} e={c} />
            ))}
          </div>
        </section>
      )}
      {(about.length > 0 || past.length > 0) && (
        <div className={s.duo}>
          {about.length > 0 && (
            <section className={s.about}>
              <h2>About</h2>
              {about.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </section>
          )}
          {past.length > 0 && (
            <section className={s.past}>
              <h2>Past events</h2>
              {past.map((c) => (
                <Link key={c.id} href={`/event/${c.slug}`} className={s.row}>
                  <Art e={c} alt="" />
                  <span className={ev.fact}>
                    <span className={s.title}>{c.title}</span>
                    <span className={ev.label}>{day(c.startsAt)}</span>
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

// Who the host is, for search engines and AI answers (schema.org, 8 Dec 2026). Only a public host's page opens (host.ts),
// so every one drawn is public. Its words are the host's, so `<` is escaped. Its own website is its sameAs.
function JsonLd({ h }: { h: PublicHost }) {
  const ld = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: h.name,
    url: `${SITE}/h/${h.slug}`,
    ...(h.logo && { logo: h.logo }),
    ...(h.banner && { image: h.banner }),
    ...(h.about && { description: h.about.slice(0, 5000) }),
    ...(h.city && { address: { "@type": "PostalAddress", addressLocality: h.city, addressCountry: "IN" } }),
    ...(h.website && { sameAs: [h.website] }),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />;
}
