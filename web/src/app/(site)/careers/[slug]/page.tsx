import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { OPEN_GRAPH, X_HANDLE } from "../../../site";
import { apply } from "../actions";
import styles from "../careers.module.css";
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

export default function OpeningScreen({ params }: PageProps<"/careers/[slug]">) {
  return (
    <article className={styles.opening}>
      <Link href="/careers" className={styles.back}>
        All openings
      </Link>
      <Suspense fallback={<div className={styles.space} />}>
        <Opening params={params} />
      </Suspense>
    </article>
  );
}

async function Opening({ params }: { params: PageProps<"/careers/[slug]">["params"] }) {
  const o = await opening((await params).slug);
  if (!o) return <p className={styles.note}>This opening can’t load right now. Try again in a minute.</p>;
  return (
    <div className={styles.op}>
      <div className={styles.body}>
        <div className={styles.head}>
          <h1>{o.title}</h1>
          <p className={styles.facts}>
            <span>{[o.team, o.place].join(" · ")}</span>
            {o.pay && <span className={styles.pay}>{o.pay}</span>}
          </p>
        </div>
        <div className={styles.about}>
          {o.about.split(/\n\s*\n/).map((p, i) => (
            <p key={i}>{p.trim()}</p>
          ))}
        </div>
        {o.does.length > 0 && <Points title="What you’ll do" items={o.does} />}
        {o.needs.length > 0 && <Points title="What we’re looking for" items={o.needs} />}
      </div>
      <section className={styles.apply} aria-labelledby="apply">
        <h2 id="apply">Apply</h2>
        {/* TURNSTILE_SITE_KEY (web.env) is read per request, so one build serves any key. */}
        <ApplyForm action={apply.bind(null, o.slug)} turnstile={process.env.TURNSTILE_SITE_KEY} />
      </section>
    </div>
  );
}

// A list under its heading, each line after a small pearl.
const Points = ({ title, items }: { title: string; items: string[] }) => (
  <section className={styles.points}>
    <h2>{title}</h2>
    <ul role="list">
      {items.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  </section>
);
