import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { openings } from "../../_careers/openings";
import s from "../../_careers/opening.module.css";
import { Roles } from "../../_careers/roles";
import { byCity } from "../../_careers/rules";
import c from "../../_company/page.module.css";
import glass from "../../_shell/glass.module.css";
import { Section } from "../../_shell/section";

export const metadata: Metadata = { title: "Not found" };

/** A role that closed, a draft, or a link cut short: what's open instead. */
export default function NotFound() {
  return (
    <Section tone="ww" className={c.page}>
      <h1 data-small="">This role isn’t open any more</h1>
      <p className={c.says}>It may have closed, or the link was cut short.</p>
      <p className={c.ways}>
        <Link href="/careers" className={`${glass.btn} ${glass.bright}`}>
          All openings
        </Link>
      </p>
      <Suspense fallback={<div className={s.room} />}>
        <Others />
      </Suspense>
    </Section>
  );
}

async function Others() {
  const list = await openings();
  if (!list?.length) return <div className={s.room} />;
  return (
    <section aria-labelledby="open" className={s.others}>
      <h2 id="open">Open roles</h2>
      <Roles cities={byCity(list)} />
    </section>
  );
}
