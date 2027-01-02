import type { Metadata } from "next";
import { Suspense } from "react";
import { OPEN_GRAPH, X_HANDLE } from "../../site";
import s from "../_careers/careers.module.css";
import garba from "../_careers/fest-garba.webp";
import { Open, Waiting } from "../_careers/roles";
import c from "../_company/page.module.css";
import { Section } from "../_shell/section";

// heyorbit.in/careers (owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link to galaxy"): the openings staff
// mark Open in Galaxy's Careers page, by city, each opening its own page with the letter to finish
// (docs/design/website/company/, careers-*).
const DESCRIPTION = "Open roles at Orbit, and how to apply.";
export const metadata: Metadata = {
  title: "Careers",
  description: DESCRIPTION,
  alternates: { canonical: "/careers" },
  openGraph: { ...OPEN_GRAPH, url: "/careers", title: "Careers · Orbit", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Careers · Orbit", description: DESCRIPTION },
};

// In the owner's voice: short lines, their own positions, no place, and no numbers Orbit doesn't have yet.
export default function Careers() {
  return (
    <Section tone="ww" className={c.page}>
      <h1>Make weekends better</h1>
      <div className={s.careers}>
        <p className={s.lead}>
          Orbit is one place for what’s on beyond the usual: fests in one click, turf, courts and gaming by the hour, hackathons, meetups, and the
          comedians and bands people love.
        </p>
        <section aria-labelledby="open" className={s.open}>
          <Suspense fallback={<Waiting />}>
            <Open />
          </Suspense>
        </section>
        <span className={`${c.photo} ${s.photo}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={garba.src} alt="" width={1200} height={900} loading="lazy" decoding="async" />
        </span>
        <p className={s.soft}>
          We’re a small team, bootstrapped on purpose. One thing tells us we’re doing it right: people’s weekends get better. If you’d rather own a
          problem end to end than wait to be told what to build, you’ll fit right in.
        </p>
      </div>
    </Section>
  );
}
