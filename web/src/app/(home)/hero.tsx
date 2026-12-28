import { MAX_QUERY } from "@orbit/contract";
import Link from "next/link";
import { Logo } from "../logo";
import skyPhone from "./_hero/sky-phone.webp";
import sky from "./_hero/sky.webp";
import s from "./hero.module.css";
import { homeData } from "./data";
import { Kinds } from "./kinds";
import { Liquid } from "./liquid";
import { City, Screen, Stage } from "./live";
import { MeLink } from "./me-link";
import { Menu } from "./menu";
import { Art } from "./ticket";
import { Week } from "./week";

// The live hero (canvas F3dQbseEkRHVtvG9snqNuW, 17 Dec 2026), at rest: the HITEC sky, Home's own header (the shared one
// steps aside on /, layout.tsx), the line, and an open iPhone Duo whose screen shows Orbit's categories one by one
// under a search; on phones the Duo folded shut. Upright windows and phones give it all the height under the line (owner,
// 24 Dec 2026). The sky is a static import (hashed, long cache), not next/image, with a centred crop for phones; likely
// the LCP, so eager and high priority.
// On a wide, landscape window it runs on: the scroll carries the Duo down through the next two sections (Blank), the week
// on its screen, then folded shut with the ticket on its cover (LH4; hero.module.css). A week with nothing on keeps the
// pictures on the way (owner, 25 Dec 2026).
export async function Hero() {
  const any = (await homeData()).week.some((d) => d.events.length);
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
          <MeLink />
        </nav>
        <span className={s.menu}>
          <Menu />
        </span>
      </header>

      <Stage>
        <div className={s.duo}>
          <h1>there’s more to life beyond the usual</h1>
          <div className={s.device} data-device>
            <div aria-hidden="true" className={s.spill} />
            <div className={s.hinge} />
            <div className={s.body}>
              <Screen week={any && <><Week duo /><Kinds duo /></>}>
                <form action="/explore" role="search" className={s.search} data-face="hero">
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
            {/* The fold (the scroll scene, hero.module.css): its left half, a slab as thick as Duo's, closing over the
                right; its back the cover, its outer side the edge. The cover's screen shows the ticket, so it turns
                over with it; the words sit beside the shut Duo, in its section (page.tsx). */}
            <div className={s.flap}>
              <div className={s.inner} />
              <div className={s.edge} />
              <div className={s.outer}>
                <div className={s.cover}>
                  <Art />
                </div>
              </div>
            </div>
          </div>
        </div>
      </Stage>
    </div>
  );
}

/** A section under the hero, the window's full height, that the Duo moves through (hero.module.css); there only while the
 * scroll scene runs. `backdrop`: the hero glass behind it, reeds and all, run into the hero with no seam (the week's
 * section, owner 17 Dec 2026). `children`: what sits beside the shut Duo, in the left half of its column (the ticket's
 * words). */
export function Blank({ backdrop, children }: { backdrop?: boolean; children?: React.ReactNode }) {
  return (
    <section className={s.blank}>
      {backdrop && <Liquid className={s.glassWeek} later />}
      {children && <div className={s.beside} data-beside tabIndex={-1}>{children}</div>}
    </section>
  );
}
