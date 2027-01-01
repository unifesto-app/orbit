import Link from "next/link";
import { Suspense } from "react";
import s from "../(home)/shell.module.css";
import { Logo } from "../logo";
import { COPYRIGHT, FOOTER_LINKS } from "../site";
import { Corner } from "./corner";
import f from "./frame.module.css";

// The plain frame in the new look (plan F51 W26; Book and Ticket boards, Take 1, 16 Dec 2026): a header with the
// logo and one glass control in the corner (corner.tsx; it reads the path, which a prerender of /t/<link> doesn't know,
// so it comes after), the page, and a slim footer. Home's shell sets --home-head, so a page's Band reaches up behind the
// header. Resolution isn't loaded: nothing here uses it. Each page leaves it for the new plain
// frame ((new)/_shell/plain.tsx) as it's rebuilt; sign-in has.
export default function Flow({ children }: { children: React.ReactNode }) {
  return (
    <div className={s.shell}>
      <header className={s.header}>
        <Link href="/" aria-label="Orbit home" className={s.mark}>
          <Logo className={s.logo} decorative />
        </Link>
        <Suspense>
          <Corner />
        </Suspense>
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
