import Link from "next/link";
import { Wordmark } from "./brand";
import { CONTACT, COPYRIGHT, FOOTER_LINKS, SOCIAL, STORES, STORES_LIVE } from "./site";
import styles from "./shell.module.css";

const stores =
  STORES_LIVE &&
  STORES.map(([name, , url]) => (
    <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Get Orbit on ${name}`}>
      {name}
    </a>
  ));

// The old footer, for the pages not yet in the redesign. Each page's stylesheet places it.
export function Foot({ className }: { className: string }) {
  return (
    <footer className={className}>
      <p>{COPYRIGHT}</p>
      <nav>
        {stores}
        <Link href="/careers">Careers</Link>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
        {SOCIAL.map(([name, url]) => (
          <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Orbit on ${name}`}>
            {name}
          </a>
        ))}
      </nav>
    </footer>
  );
}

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

// The redesign's footer: the links, Orbit's accounts, the 3D wordmark across the page, and the © line.
export function Footer() {
  return (
    <footer className={`${styles.pad} ${styles.footer}`}>
      <div className={styles.footRow}>
        <nav aria-label="Footer" className={styles.footLinks}>
          {FOOTER_LINKS.map(([name, href]) => (
            <Link key={href} href={href}>
              {name}
            </Link>
          ))}
          {stores}
        </nav>
        <div className={styles.social}>
          {SOCIAL.map(([name, url]) => (
            <a key={name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Orbit on ${name}`}>
              {GLYPHS[name]}
            </a>
          ))}
        </div>
      </div>
      <Wordmark className={styles.footMark} decorative />
      <p className={styles.copyright}>{COPYRIGHT}</p>
    </footer>
  );
}

// The slim footer under sign-in: the © line and Help, Terms, Privacy. There's no Help page: Help writes to Orbit.
export function Slim() {
  return (
    <footer className={`${styles.pad} ${styles.slim}`}>
      <p>{COPYRIGHT}</p>
      <nav aria-label="Footer">
        <a href={`mailto:${CONTACT}`}>Help</a>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
      </nav>
    </footer>
  );
}
