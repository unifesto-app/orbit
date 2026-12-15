import { type OpeningCard } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CONTACT, OPEN_GRAPH, X_HANDLE } from "../../site";
import { Band } from "../band";
import r from "../reading.module.css";
import s from "./careers.module.css";
import { openings } from "./openings";

// heyorbit.in/careers (owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link to galaxy"): the openings staff
// mark Open in Galaxy's Careers page, by city, each opening its own page with the Apply form.
const DESCRIPTION = "Open roles at Orbit, and how to apply.";
export const metadata: Metadata = {
  title: "Careers",
  description: DESCRIPTION,
  alternates: { canonical: "/careers" },
  openGraph: { ...OPEN_GRAPH, url: "/careers", title: "Careers · Orbit", description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: "Careers · Orbit", description: DESCRIPTION },
};

// The page (plan F48 W21; Careers and CareersMobile boards, Take 1, 11 Dec 2026): the band with both paragraphs, then
// the roles, a city to a block.
export default function Careers() {
  return (
    <>
      <Band title="Careers">
        {/* In the owner's voice: short lines, their own positions, no place, and no numbers Orbit doesn't have yet. */}
        <p className={s.lead}>
          Orbit is one place for what’s on beyond the usual: fests in one click, turf, courts and gaming by the hour, hackathons, meetups, and the
          comedians and bands people love.
        </p>
        <p className={s.soft}>
          We’re a small team, bootstrapped on purpose. One thing tells us we’re doing it right: people’s weekends get better. If you’d rather own a
          problem end to end than wait to be told what to build, you’ll fit right in.
        </p>
      </Band>
      <Suspense fallback={<div className={s.space} />}>
        <Openings />
      </Suspense>
    </>
  );
}

async function Openings() {
  const list = await openings();
  if (!list)
    return (
      <div className={s.open}>
        <p className={s.note}>Openings can’t load right now. Try again in a minute.</p>
      </div>
    );
  if (!list.length)
    return (
      <section aria-labelledby="open" className={s.open}>
        <h2 id="open">No openings right now</h2>
        <p className={`${r.read} ${s.note}`}>
          If you’d like to build Orbit with us anyway, write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and tell us what you’d do.
        </p>
      </section>
    );
  const cities = byCity(list);
  return (
    <section aria-labelledby="open" className={s.open}>
      <h2 id="open">Open roles</h2>
      {cities.length > 1 && (
        <nav className={s.cities} aria-label="Cities">
          {cities.map(({ city, id }) => (
            <a key={id} href={`#${id}`} className="button">
              {city}
            </a>
          ))}
        </nav>
      )}
      {cities.map(({ city, id, roles }) => (
        <section key={id} aria-labelledby={id} className={s.city}>
          <h3 id={id}>{city}</h3>
          <ul role="list">
            {roles.map((o) => (
              <li key={o.slug}>
                <Link href={`/careers/${o.slug}`} className={s.role}>
                  <span className={s.title}>{unsuffix(o.title, city)}</span>
                  <span className={s.meta}>{[o.team, unprefix(o.place, city)].filter(Boolean).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}

// Grouped by city (owner, 22 Nov 2026: "group the careers page by city"): the city is what Where says before its first
// comma ("Pune, mostly from home" is Pune; "Remote in India" is its own group). Cities A to Z, so none reads as first in
// line; roles A to Z within each. Under a city's heading its name isn't repeated: "Venue Partnerships Intern, Pune"
// shows as "Venue Partnerships Intern", "Pune, mostly from home" as "mostly from home". Each opening's page keeps both.
// Spellings that differ only in case or punctuation ("Pune", "pune") are one city, shown as first spelled; a city whose
// name makes no link id (all punctuation) gets "city-2" and the like, so every jump and heading stays its own.
const cityOf = (o: OpeningCard) => o.place.split(",")[0]!.trim() || o.place;
const slug = (s: string) => s.toLocaleLowerCase("en-IN").replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
function byCity(list: OpeningCard[]) {
  const groups = new Map<string, { city: string; roles: OpeningCard[] }>();
  for (const o of list) {
    const city = cityOf(o);
    const key = slug(city) || city;
    const group = groups.get(key) ?? { city, roles: [] };
    group.roles.push(o);
    groups.set(key, group);
  }
  const az = (a: string, b: string) => a.localeCompare(b, "en-IN");
  return [...groups.values()]
    .sort((a, b) => az(a.city, b.city))
    .map((g, i) => ({ city: g.city, id: slug(g.city) || `city-${i + 1}`, roles: g.roles.sort((a, b) => az(a.title, b.title)) }));
}
const unsuffix = (title: string, city: string) => (title.endsWith(`, ${city}`) && title.length > city.length + 2 ? title.slice(0, -city.length - 2) : title);
const unprefix = (place: string, city: string) => (place.startsWith(`${city}, `) ? place.slice(city.length + 2) : place === city ? "" : place);
