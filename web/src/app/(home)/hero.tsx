import { MAX_QUERY } from "@orbit/contract";
import s from "./hero.module.css";
import liquidPhone1x from "./hero-liquid-phone-1x.webp";
import liquidPhone from "./hero-liquid-phone.webp";
import liquid1x from "./hero-liquid-1x.webp";
import liquid from "./hero-liquid.webp";
import { Phones } from "./phones";

// The new Home's hero (Take 3 and Mobile boards, approved 10 Dec 2026): the line, a search, Get the app, two phones, all
// on the liquid reeded glass. The glass is art-directed webps as static imports (hashed, long cache), not next/image,
// which would re-encode files already sized. Likely the LCP on desktop, so eager and high priority.
export function Hero() {
  return (
    <div className={s.hero}>
      <Liquid className={s.liquid} />
      <section className={s.section}>
        <div className={s.words}>
          <h1>There’s more to life beyond the usual</h1>
          <div className={s.row}>
            <form action="/explore" role="search" className={`${s.glass} ${s.search}`}>
              {/* The icon is part of the label, so a tap on it focuses the field too. */}
              <label htmlFor="hero-q">
                <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <span className="sr-only">Search Orbit</span>
              </label>
              <input id="hero-q" type="search" name="q" maxLength={MAX_QUERY} placeholder="Comedy, jams, turf, hackathons" />
            </form>
            <a href="#app" className={`button ${s.app}`}>Get the app</a>
          </div>
        </div>
        <Phones />
      </section>
    </div>
  );
}

/** The liquid glass, art-directed for phones; the caller's class places and masks it (Home's hero, Explore's band). */
export function Liquid({ className }: { className: string }) {
  return (
    <picture>
      <source media="(max-width: 767px)" srcSet={`${liquidPhone1x.src} 390w, ${liquidPhone.src} 780w`} sizes="100vw" />
      <img
        className={className}
        srcSet={`${liquid1x.src} 1440w, ${liquid.src} 2880w`}
        src={liquid.src}
        sizes="100vw"
        alt=""
        width={liquid.width}
        height={liquid.height}
        fetchPriority="high"
        decoding="async"
      />
    </picture>
  );
}
