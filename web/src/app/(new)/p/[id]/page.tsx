import type { PublicPerson } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { httpsOnly } from "../../../(home)/p/[id]/parts";
import { person } from "../../../(home)/p/[id]/person";
import { personShare } from "../../../share/rules";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { LoadingPerson } from "../../_host/loading";
import { Unread } from "../../_host/unread";
import { Person } from "../../_person/person";

// A performer's page, /p/<id> (docs/design/website/hosts/, person-*). They have no link of their own yet, so it's by id.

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
    <Suspense fallback={<LoadingPerson />}>
      <Read params={params} />
    </Suspense>
  );
}

async function Read({ params }: { params: PageProps<"/p/[id]">["params"] }) {
  const r = await person((await params).id);
  if (!r) return <Unread />;
  const links = httpsOnly(r.p.links);
  return (
    <>
      <JsonLd p={r.p} links={links} />
      <Person {...r} links={links} />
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
