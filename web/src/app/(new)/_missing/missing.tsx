import Link from "next/link";
import { Suspense } from "react";
import { Art } from "../../cards";
import { timeUp } from "../../format";
import c from "../_company/page.module.css";
import { homeNext } from "../_home/data";
import { placeLine, tall } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import s from "./missing.module.css";
import { type Next, nextOn, nextUnder21 } from "./rules";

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
  const { week } = await homeNext();
  const next = nextOn(week ?? []);
  const young = nextUnder21(week ?? []);
  if (young === "same") return next ? <List next={next} id="these" /> : <div className={s.room} />;
  return (
    <>
      {next && <List next={next} id="these" data-21="" />}
      {young ? <List next={young} id="these-u21" data-under21="" /> : <div className={s.room} data-under21="" />}
    </>
  );
}

const List = ({ next, id, ...age }: { next: Next; id: string; "data-21"?: ""; "data-under21"?: "" }) => (
  <section aria-labelledby={id} className={s.these} {...age}>
    <h2 id={id}>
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
                {e.title}
              </span>{" "}
              <span className={s.line}>
                {timeUp(e.startsAt)}, {place}
                {e.minAge === 21 && <span className="num"> 21+</span>}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  </section>
);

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
