import Link from "next/link";
import { Suspense } from "react";
import { Art } from "../../cards";
import { timeUp } from "../../format";
import c from "../_company/page.module.css";
import { homeNext } from "../_home/data";
import { placeLine, tall } from "../_home/rules";
import { Whole } from "../_host/whole";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import s from "./missing.module.css";
import { nextOn } from "./rules";

/** An address with no page (docs/design/website/company/, not-found-*), and what's on instead. */
export function Missing() {
  return (
    <Section tone="ww" className={c.page}>
      <h1 data-small="">This page isn’t on Orbit</h1>
      <p className={c.says}>The link may be wrong, or the page was taken down.</p>
      <p className={c.ways}>
        <Link href="/explore" className={`${glass.btn} ${glass.bright}`}>
          Explore what’s on
        </Link>
      </p>
      <Suspense fallback={<Waiting />}>
        <These />
      </Suspense>
    </Section>
  );
}

// Home's own read, kept for a minute. Nothing on, or a read that failed: the page says nothing about it.
async function These() {
  const next = nextOn((await homeNext()).week ?? []);
  if (!next) return <div className={s.room} />;
  return (
    <section aria-labelledby="these" className={s.these}>
      <h2 id="these">
        <span>These are,</span> <span className={next.near ? `res ${s.when}` : s.when}>{next.label}</span>
      </h2>
      <ul role="list">
        {next.events.map((e) => {
          const at = placeLine(e, true);
          const place = at === "Online" ? at : [at.venue, at.second?.text].filter(Boolean).join(", ");
          return (
            <li key={e.id}>
              <Link href={`/event/${e.slug}`}>
                <Art e={e} alt="" lazy className={s.photo} />
                <span className={s.title} {...tall(e.title)}>
                  <Whole text={e.title} />
                </span>{" "}
                <span className={s.line}>
                  {timeUp(e.startsAt)}, {place}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const Waiting = () => (
  <div className={`${s.these} ${c.wait} ${s.wait}`}>
    <p role="status" className="sr-only">
      Loading what’s on
    </p>
    <i className={s.head} />
    <ul aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <li key={n}>
          <i />
          <i />
          <i />
        </li>
      ))}
    </ul>
  </div>
);
