import Link from "next/link";
import { Suspense } from "react";
import { Bar } from "../(home)/bar";
import s from "../(home)/shell.module.css";
import { COPYRIGHT, FOOTER_LINKS } from "../site";
import { Corner } from "./corner";
import f from "./frame.module.css";

// The plain frame in Take 3 (WEB61; web_take3.py flow_hdr() and flow_foot()): the logo word and one control in the
// navbar's glass (corner.tsx; it reads the path, which a prerender of /t/<link> doesn't know, so it comes after), the
// page, and a slim footer. Home's shell sets --home-head, so a page's Band sits under the bar. Sign-in is here too since
// W38 (plan F53).
export default function Flow({ children }: { children: React.ReactNode }) {
  return (
    <div className={s.shell}>
      <header className={s.header}>
        <Bar className={`${s.bar} ${s.slim}`}>
          <Link href="/" aria-label="Orbit home" className={s.mark}>
            orbit
          </Link>
          <Suspense>
            <Corner />
          </Suspense>
        </Bar>
      </header>
      <main>{children}</main>
      <footer className={f.slim}>
        <nav aria-label="Footer">
          {FOOTER_LINKS.slice(3).map(([name, href]) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </nav>
        <p>{COPYRIGHT}</p>
      </footer>
    </div>
  );
}
