import type { PublicHost } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { host, readSlots } from "../../../(home)/h/[slug]/host";
import { hostDescription, hostLd } from "../../../(home)/h/[slug]/seo";
import { Venue } from "../../../(home)/h/[slug]/venue.tsx";
import { hostShare } from "../../../share/rules";
import { OPEN_GRAPH, SITE, X_HANDLE } from "../../../site";
import { Host } from "../../_host/host";
import { Loading } from "../../_host/loading";
import { OldFrame } from "../../_host/old-frame";
import { Unread } from "../../_host/unread";

// A host's page, /h/<slug> (docs/design/website/hosts/). A venue's is at the same address and isn't redrawn yet, so it's
// today's, in today's frame.

export async function generateMetadata({ params }: PageProps<"/h/[slug]">): Promise<Metadata> {
  const slug = (await params).slug;
  const r = await host(slug);
  // Couldn't read it: this "can't load" page stays out of search, and isn't taken for the homepage.
  if (!r) return { title: "Host", alternates: { canonical: `/h/${slug}` }, robots: { index: false } };
  const { h } = r;
  const description = hostDescription(h, await slotsOf(h));
  const url = `/h/${h.slug}`;
  // Its share image (plan NB25 WZ4), or the site's when its name can't be drawn.
  const share = hostShare(h);
  const images = share.words.name ? [{ url: SITE + share.path, width: 1200, height: 630, alt: share.alt }] : OPEN_GRAPH.images;
  return {
    // As above: its nights couldn't be read, so the page says it can't load
    ...(r.unread && h.kind !== "venue" && { robots: { index: false } }),
    title: h.name,
    description,
    alternates: { canonical: url },
    openGraph: { ...OPEN_GRAPH, url, title: `${h.name} · Orbit`, description, images },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${h.name} · Orbit`, description, images },
  };
}

export default function HostScreen({ params }: PageProps<"/h/[slug]">) {
  return (
    <Suspense fallback={<Loading />}>
      <Read params={params} />
    </Suspense>
  );
}

async function Read({ params }: { params: PageProps<"/h/[slug]">["params"] }) {
  const r = await host((await params).slug);
  // Nothing coming up is only said when that's known: a host is their nights
  if (!r || (r.unread && r.h.kind !== "venue")) return <Unread />;
  const { h, upcoming, past } = r;
  const slots = await slotsOf(h);
  return (
    <>
      {/* For search engines and AI answers (seo.ts). Its words are the host's, so `<` is escaped. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(hostLd(h, slots)).replace(/</g, "\\u003c") }} />
      {h.kind === "venue" ? (
        <OldFrame>
          <Venue h={h} upcoming={upcoming} />
        </OldFrame>
      ) : (
        <Host h={h} upcoming={upcoming} past={past} />
      )}
    </>
  );
}

// A venue's slots (host.ts); none for any other host, or when it isn't taking bookings or can't be read.
async function slotsOf(h: PublicHost) {
  const r = h.kind === "venue" ? await readSlots(h.id) : null;
  return r === "missing" ? null : r;
}
