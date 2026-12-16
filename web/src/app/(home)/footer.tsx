import Link from "next/link";
import { GLYPHS } from "../foot";
import { Logo } from "../logo";
import { COPYRIGHT, FOOTER_LINKS, SOCIAL } from "../site";
import s from "./shell.module.css";
import { Figures } from "./figures";

// The new Home's footer (Take 3 and the phone board, 10 Dec 2026): one centred stack, the pages large, the small print
// under them, the logo across, Orbit's accounts and the © line.
export function Footer() {
  return (
    <footer className={s.footer}>
      <nav aria-label="Footer">
        <div className={s.pages}>
          {FOOTER_LINKS.slice(0, 3).map(([name, href]) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </div>
        <div className={s.small}>
          {FOOTER_LINKS.slice(3).map(([name, href]) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </div>
      </nav>
      <Logo className={s.across} decorative />
      <div className={s.social}>
        {SOCIAL.map(([name, url]) => (
          <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Orbit on ${name}`}>
            {GLYPHS[name]}
          </a>
        ))}
      </div>
      <p className={s.copyright}>
        <Figures text={COPYRIGHT} />
      </p>
    </footer>
  );
}
