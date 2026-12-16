import Link from "next/link";
import { Logo } from "../logo";
import { COPYRIGHT, FOOTER_LINKS, SOCIAL } from "../site";
import s from "./shell.module.css";
import { Figures } from "./figures";

// Instagram and X as their own glyphs, in Stone.
const GLYPHS: Record<(typeof SOCIAL)[number][0], React.ReactNode> = {
  Instagram: (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="2" width="20" height="20" rx="5.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="17.6" cy="6.4" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  ),
  X: (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
      <path d="M14.234 10.162L22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299l-.929-1.329L3.076 1.56h3.182l5.965 8.532l.929 1.329l7.754 11.09h-3.182z" />
    </svg>
  ),
};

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
