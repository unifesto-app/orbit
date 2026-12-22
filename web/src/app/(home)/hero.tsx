import { MAX_QUERY } from "@orbit/contract";
import Link from "next/link";
import { Logo } from "../logo";
import skyPhone from "./_hero/sky-phone.webp";
import sky from "./_hero/sky.webp";
import s from "./hero.module.css";
import liquidPhone1x from "./hero-liquid-phone-1x.webp";
import liquidPhone from "./hero-liquid-phone.webp";
import liquid1x from "./hero-liquid-1x.webp";
import liquid from "./hero-liquid.webp";
import { City, Screen } from "./live";
import { Menu } from "./menu";

// The live hero (canvas F3dQbseEkRHVtvG9snqNuW, 17 Dec 2026), at rest: the HITEC sky, Home's own header (the shared one
// steps aside on /, layout.tsx), the line, and an open iPhone Duo whose screen shows Orbit's categories one by one
// under a search; on phones the Duo folded shut (owner, 23 Dec 2026). The sky is a static import (hashed, long cache),
// not next/image, with a centred crop for phones; likely the LCP, so eager and high priority.
export function Hero() {
  return (
    <div className={s.hero}>
      <div className={s.back}>
        <picture>
          <source media="(max-width: 767px)" srcSet={skyPhone.src} width={skyPhone.width} height={skyPhone.height} />
          <img
            className={s.sky}
            src={sky.src}
            width={sky.width}
            height={sky.height}
            alt=""
            fetchPriority="high"
            decoding="async"
          />
        </picture>
        <div aria-hidden="true" className={s.dim} />
      </div>

      <header className={s.head}>
        <div className={s.left}>
          <Link href="/" aria-label="Orbit home" className={s.mark}>
            <Logo className={s.logo} decorative />
          </Link>
          <span aria-hidden="true" className={`${s.res} ${s.bar}`}>
            |
          </span>
          <City />
        </div>
        <nav aria-label="Main" className={s.nav}>
          <Link href="/explore">Explore</Link>
          <Link href="/for-hosts">For hosts</Link>
          <Link href="/account" prefetch={false}>
            Sign in
          </Link>
        </nav>
        <span className={s.menu}>
          <Menu />
        </span>
      </header>

      <div className={s.stage}>
        <div className={s.duo}>
          <h1>there’s more to life beyond the usual</h1>
          <div className={s.device}>
            <div className={s.hinge} />
            <div className={s.body}>
              <Screen>
                <form action="/explore" role="search" className={s.search}>
                  {/* The icon is part of the label, so a tap on it focuses the field too. */}
                  <label htmlFor="hero-q">
                    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                    <span className="sr-only">Search Orbit</span>
                  </label>
                  <input id="hero-q" type="search" name="q" maxLength={MAX_QUERY} placeholder="Search what’s on" />
                </form>
              </Screen>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The liquid glass, art-directed for phones; the caller's class places and masks it (Explore's band). */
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
