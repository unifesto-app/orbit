import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OPEN_GRAPH, X_HANDLE } from "../../../site";
import { apply } from "../../_careers/actions";
import { ApplyBar } from "../../_careers/apply-bar";
import { Gone } from "../../_careers/gone";
import { Letter } from "../../_careers/letter";
import { opening } from "../../_careers/openings";
import s from "../../_careers/opening.module.css";
import { cityOf, factsLine, long, paragraphs, titleIn } from "../../_careers/rules";
import c from "../../_company/page.module.css";
import { tall } from "../../_home/rules";
import { Whole } from "../../_host/whole";
import glass from "../../_shell/glass.module.css";
import { Section } from "../../_shell/section";

// One open opening (owner, 22 Nov 2026: "Openings + applications"): what it is, as staff wrote it in Galaxy, and the
// letter that applies for it (docs/design/website/company/, opening-*). A draft or closed one
// is Gone: drawn here and not by a not-found.tsx, which Next would make, with its read of the roles, for every opening.

export async function generateMetadata({ params }: PageProps<"/careers/[slug]">): Promise<Metadata> {
  const o = await opening((await params).slug);
  // Closed, or couldn't be read: neither page is for search
  if (!o || o === "missing") return { title: o ? "Not found" : "Careers", robots: { index: false } };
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

export default function OpeningScreen({ params }: PageProps<"/careers/[slug]">) {
  return (
    <Suspense fallback={<Waiting />}>
      <Opening params={params} />
    </Suspense>
  );
}

async function Opening({ params }: { params: PageProps<"/careers/[slug]">["params"] }) {
  const o = await opening((await params).slug);
  if (o === "missing") return <Gone />;
  if (!o)
    return (
      <Section tone="ww" className={`${c.page} ${s.short}`}>
        <h1 data-small="">This role can’t load right now</h1>
        <p className={c.says}>Try again in a minute.</p>
        <p className={c.ways}>
          <a href="" className={`${glass.btn} ${glass.bright}`}>
            Try again
          </a>
        </p>
      </Section>
    );
  const title = titleIn(o.title, cityOf(o.place));
  return (
    <Section tone="ww" className={`${c.page} ${s.opening}`}>
      <p className={s.back}>
        <Link href="/careers">All openings</Link>
      </p>
      <h1 data-small={long(title) ? "" : undefined} {...tall(title)}>
        <Whole text={title} />
      </h1>
      <p className={s.place}>{o.place}</p>
      <p className={s.facts}>{factsLine(o)}</p>
      <p className={s.apply}>
        <a id="to-apply" href="#apply" className={`${glass.btn} ${glass.bright}`}>
          Apply
        </a>
      </p>
      <div className={s.about}>
        <div className={s.text}>
          {paragraphs(o.about).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <div className={s.points}>
          <Points title="What you’ll do" items={o.does} />
          <Points title="What we’re looking for" items={o.needs} />
        </div>
      </div>
      {/* TURNSTILE_SITE_KEY (web.env) is read per request, so one build serves any key. */}
      <Letter action={apply.bind(null, o.slug)} turnstile={process.env.TURNSTILE_SITE_KEY} />
      <ApplyBar title={title} />
    </Section>
  );
}

const Points = ({ title, items }: { title: string; items: string[] }) =>
  items.length > 0 && (
    <section>
      <h2>{title}</h2>
      <ul role="list">
        {items.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </section>
  );

/** Where its parts will be. */
const Waiting = () => (
  <Section tone="ww" className={`${c.page} ${c.wait} ${s.wait}`}>
    <p role="status" className="sr-only">
      Loading this role
    </p>
    <i className={s.w1} />
    <i className={s.w2} />
    <i className={s.w3} />
    <i className={s.w4} />
    <div className={s.about}>
      <div className={s.w5}>
        <i />
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className={s.w6}>
        <i />
        <i />
        <i />
        <i />
      </div>
    </div>
    <div className={s.w7}>
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
  </Section>
);
