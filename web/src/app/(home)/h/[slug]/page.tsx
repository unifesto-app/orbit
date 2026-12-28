import { CLIP_ON, HOST_KINDS, type PublicHost, readClip } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { hostShare } from "../../../share/rules";
import { Art } from "../../../cards";
import { day } from "../../../format";
import { Verified } from "../../../icons";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { from21 } from "../../age";
import { ByAge } from "../../age-tag";
import { Band } from "../../band";
import { barGo, BuyBar, Down, Fact, Mono, Out, Part, Past } from "../../detail";
import { Cards } from "../../detail-cards";
import { now as clock } from "../../event/[slug]/event";
import { Share } from "../../event/[slug]/share";
import { Player } from "../../player";
import { Follow, FollowNote, Follows, FollowWho } from "./follow";
import { host } from "./host";
import s from "./host.module.css";
import { cardDay, siteLabel } from "./parts";

// A host's page (plan F52 W34; the Host boards, Take 1, 16 Dec 2026): Home's band with the logo, name and kind, then the
// banner beside the followers, what's coming up, Follow, Share and the website, then Home's cards for what's coming up,
// Hear them first (APP24, an act's), About and past events. On a phone Share sits by the kind and Follow is a bar along the bottom. A new host is the same
// page with what it hasn't got left out. Every count and time is .num, never Resolution (numbers.test.ts). A college
// lists its clubs first, as glass pills; a club says which college it's part of under the kind line (W35).

export async function generateMetadata({ params }: PageProps<"/h/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  const r = await host(slug);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!r) return { title: "Host", alternates: { canonical: `/h/${slug}` }, robots: { index: false } };
  const { h } = r;
  const description = (h.about?.trim() || `${HOST_KINDS[h.kind]} · ${h.city}`).replace(/\s+/g, " ").trim().slice(0, 160);
  const url = `/h/${h.slug}`;
  // Its share image (plan NB25 WZ4), or the site's when its name can't be drawn.
  const share = hostShare(h);
  const images = share.words.name ? [{ url: SITE + share.path, width: 1200, height: 630, alt: share.alt }] : OPEN_GRAPH.images;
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
    <Suspense fallback={<div className={s.space} />}>
      <HostPage params={params} />
    </Suspense>
  );
}

async function HostPage({ params }: { params: PageProps<"/h/[slug]">["params"] }) {
  const slug = (await params).slug;
  const r = await host(slug);
  // Couldn't read it (W37, HostDown): the message is the page's h1, and Try again opens the same address.
  if (!r) return <Down title="This page can’t load right now" lead="Try again in a minute." href={`/h/${slug}`} label="Try again" />;
  const { h, upcoming, past } = r;
  const about = h.about?.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) ?? [];
  const kind = HOST_KINDS[h.kind];
  const site = siteLabel(h.website);
  const clip = readClip(h.clip); // an act's; the API sends no other kind's
  const now = clock();
  const cut = h.name.lastIndexOf(" ") + 1;
  const share = (className: string) => <Share title={h.name} path={`/h/${h.slug}`} className={`button ${s.round} ${className}`} noteClassName={s.line} />;
  return (
    <Follows hostId={h.id}>
      <JsonLd h={h} />
      <Band
        className={s.band}
        above={
          h.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={h.logo} alt="" width={120} height={120} className={s.logo} />
          ) : (
            <Mono name={h.name} className={s.logo} />
          )
        }
        title={
          // The badge stays on the line with the name's last word, never alone under it.
          h.verified ? (
            <>
              {h.name.slice(0, cut)}
              <span className={s.keep}>
                {h.name.slice(cut)}
                <Verified size={36} />
              </span>
            </>
          ) : (
            h.name
          )
        }
      >
        <div className={s.kind}>
          <p>
            {kind} · {h.city}
          </p>
          <div className={s.rounds}>{share(s.phone)}</div>
        </div>
        {h.parent && (
          <p className={s.of}>
            Part of <Link href={`/h/${h.parent.slug}`}>{h.parent.name}</Link>
          </p>
        )}
      </Band>

      <section aria-label="Followers and links" className={h.banner ? s.hero : `${s.hero} ${s.bare}`}>
        {h.banner && <Art e={{ wide: h.banner, poster: null, tone: null }} alt="" className={s.banner} />}
        <div className={s.info}>
          <div className={s.facts}>
            {h.followers !== null && <Fact big value={h.followers.toLocaleString("en-IN")} label="followers" />}
            {!!h.loves && <Fact big value={h.loves.toLocaleString("en-IN")} label="loved it" />}
            <ByAge events={upcoming}>
              {(shown) =>
                shown.length > 0 ? (
                  <Fact big value={String(shown.length)} label="coming up" />
                ) : (
                  <div className={s.wide}>
                    <Fact value="Nothing coming up yet" />
                  </div>
                )
              }
            </ByAge>
          </div>
          <div className={s.acts}>
            <Follow className={s.desk} />
            <span className={s.rounds}>{share(s.desk)}</span>
            {site && (
              <Out href={h.website!} className={s.site}>
                {site}
              </Out>
            )}
          </div>
          <FollowNote />
        </div>
      </section>

      {upcoming.length > 0 && (
        <Cards
          id="up"
          title="Coming up"
          events={upcoming}
          when={(e) => cardDay(e.startsAt, now)}
          place={(e) => (e.place ? [e.place.venue, e.place.area].filter(Boolean).join(", ") : "Online")}
        />
      )}

      {(h.clubs.length > 0 || clip || about.length > 0 || past.length > 0) && (
        <div className={s.parts}>
          {h.clubs.length > 0 && (
            <Part title="Clubs">
              <ul className={s.clubs}>
                {h.clubs.map((c) => (
                  <li key={c.slug}>
                    <Link href={`/h/${c.slug}`} className={`button ${s.club}`}>
                      {c.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </Part>
          )}
          {clip && (
            <Part title="Hear them first">
              <Player clip={clip} on={CLIP_ON[clip.kind]} name={h.name} />
            </Part>
          )}
          {about.length > 0 && (
            <Part title="About">
              {about.map((p, i) => (
                <p key={i} className={s.text}>
                  {p}
                </p>
              ))}
            </Part>
          )}
          {past.length > 0 && (
            <Part title="Past events" {...from21(...past)}>
              <Past events={past} line={(e) => <span className="num">{day(e.startsAt)}</span>} />
            </Part>
          )}
        </div>
      )}

      <BuyBar
        region="Follow"
        what={
          <FollowWho>
            {h.followers !== null ? (
              <>
                <span className="num">{h.followers.toLocaleString("en-IN")}</span>
                <span>followers</span>
              </>
            ) : (
              <>
                <span className={s.name}>{h.name}</span>
                <span>{kind}</span>
              </>
            )}
          </FollowWho>
        }
        act={<Follow className={barGo} />}
      />
    </Follows>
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
