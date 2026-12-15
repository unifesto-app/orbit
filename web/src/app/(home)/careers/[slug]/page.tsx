import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OPEN_GRAPH, X_HANDLE } from "../../../site";
import { Band } from "../../band";
import r from "../../reading.module.css";
import { apply } from "../actions";
import s from "../careers.module.css";
import { opening } from "../openings";
import { ApplyForm } from "./apply";

// One open opening (owner, 22 Nov 2026: "Openings + applications"): what it is, as staff wrote it in Galaxy, and the
// Apply form. A draft or closed one is the site's 404.

export async function generateMetadata({ params }: PageProps<"/careers/[slug]">): Promise<Metadata> {
  const o = await opening((await params).slug);
  if (!o) return { title: "Careers" };
  const description = `${[o.team, o.place].join(" · ")}. ${o.about}`.replace(/\s+/g, " ").slice(0, 160);
  const url = `/careers/${o.slug}`;
  return {
    title: o.title,
    description,
    alternates: { canonical: url },
    openGraph: { ...OPEN_GRAPH, url, title: `${o.title} · Orbit`, description },
    twitter: { card: "summary_large_image", site: X_HANDLE, title: `${o.title} · Orbit`, description },
  };
}

// The page (plan F48 W21; Opening and OpeningMobile boards, Take 1, 11 Dec 2026): the band with the way back, the title
// and its facts; then the text beside the Apply form, which a phone puts after it. The band waits for the opening too, as
// its h1 is the title.
export default function OpeningScreen({ params }: PageProps<"/careers/[slug]">) {
  return (
    <Suspense fallback={<div className={s.space} />}>
      <Opening params={params} />
    </Suspense>
  );
}

const back = (
  <Link href="/careers" className={s.back}>
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
      <path d="m15 6-6 6 6 6" />
    </svg>
    All openings
  </Link>
);

async function Opening({ params }: { params: PageProps<"/careers/[slug]">["params"] }) {
  const o = await opening((await params).slug);
  // Today's words, the first line as the page's one h1
  if (!o) return <Band title="This opening can’t load right now." lead="Try again in a minute." above={back} className={s.top} />;
  return (
    <>
      <Band title={o.title} above={back} className={s.top}>
        <p className={s.facts}>{[o.team, o.place].join(" · ")}</p>
        {o.pay && <p className={s.pay}>{o.pay}</p>}
      </Band>
      <div className={s.op}>
        <article className={r.read}>
          {o.about.split(/\n\s*\n/).map((p, i) => (
            <p key={i}>{p.trim()}</p>
          ))}
          {o.does.length > 0 && <Points title="What you’ll do" items={o.does} />}
          {o.needs.length > 0 && <Points title="What we’re looking for" items={o.needs} />}
        </article>
        <section className={s.apply} aria-labelledby="apply">
          <h2 id="apply">Apply</h2>
          {/* TURNSTILE_SITE_KEY (web.env) is read per request, so one build serves any key. */}
          <ApplyForm action={apply.bind(null, o.slug)} turnstile={process.env.TURNSTILE_SITE_KEY} />
        </section>
      </div>
    </>
  );
}

// A list under its heading, the reading column's Lilac dots
const Points = ({ title, items }: { title: string; items: string[] }) => (
  <section>
    <h2>{title}</h2>
    <ul>
      {items.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  </section>
);
