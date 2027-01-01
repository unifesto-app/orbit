import Link from "next/link";
import { Figures } from "../../(home)/figures";
import { COPYRIGHT, FOOTER_LINKS, SOCIAL } from "../../site";
import s from "./footer.module.css";
import { Opal } from "./opal";
import { Skin } from "./skin";

const GLYPHS: Record<(typeof SOCIAL)[number][0], React.ReactNode> = {
  Instagram: (
    <svg aria-hidden="true" className={s.instagram} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="2" y="2" width="20" height="20" rx="5.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="17.6" cy="6.4" r="1.3" fill="currentColor" stroke="none" />
    </svg>
  ),
  X: (
    <svg aria-hidden="true" className={s.x} viewBox="0 0 24 24" fill="currentColor">
      <path d="M14.234 10.162L22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299l-.929-1.329L3.076 1.56h3.182l5.965 8.532l.929 1.329l7.754 11.09h-3.182z" />
    </svg>
  ),
};

// "Get the app" is this footer's alone: FOOTER_LINKS feeds the other footers too.
const PAGES = [...FOOTER_LINKS.slice(0, 3), ["Get the app", "/#app"]] as const;

const Mark = ({ className }: { className: string }) => (
  // No blur behind it: the ground there is flat
  <Link href="/" aria-label="Orbit, home" className={`${s.logo} ${className}`}>
    <Opal tone="white" size="l" lazy />
  </Link>
);

// Two rows on the laptop and the tablet, one column on a phone. The logo leads the one and ends the other, so it's here
// twice, one shown at a time: the keyboard and a screen reader then go the way the eye does.
export function Footer() {
  return (
    <footer className={s.footer}>
      <Skin tone="ww" />
      <div className={s.top}>
        <Mark className={s.first} />
        <nav aria-label="Footer" className={s.pages}>
          {PAGES.map(([name, href]) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </nav>
      </div>
      <div className={s.foot}>
        <Mark className={s.last} />
        <p className={s.copyright}>
          <Figures text={COPYRIGHT} />
        </p>
        <nav aria-label="Terms and your account" className={s.small}>
          {FOOTER_LINKS.slice(3).map(([name, href]) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
        </nav>
        <div className={s.social}>
          {SOCIAL.map(([name, url]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Orbit on ${name}`}>
              {GLYPHS[name]}
            </a>
          ))}
        </div>
      </div>
    </footer>
  );
}
