import Link from "next/link";
import "../new.css";
import { Figures } from "../../(home)/figures";
import { COPYRIGHT, FOOTER_LINKS } from "../../site";
import glass from "./glass.module.css";
import { CloseIcon } from "./icons";
import { Opal } from "./opal";
import s from "./plain.module.css";

/** The frame with nothing to wander off to, for signing in and the pages of a booking: the wordmark, one control in the
 * corner, and a slim footer. `name`: what's being booked, beside the wordmark on a phone. `main`: a page's own room, and
 * `foot` off leaves the footer out while it loads. It has no Who (who.tsx), so a move here lets go of the name the other pages had, and a move
 * back asks again: someone else may have signed in. */
export function Plain({ corner, name, main = "", foot = true, children }: { corner: React.ReactNode; name?: { words: string; href: string }; main?: string; foot?: boolean; children: React.ReactNode }) {
  return (
    <div className={`new ${s.page}`}>
      <header className={s.header}>
        <Link href="/" aria-label="Orbit, home" className={s.mark}>
          <Opal tone="white" size="s" />
        </Link>
        {name && (
          <Link href={name.href} className={s.name}>
            <span>{name.words}</span>
          </Link>
        )}
        {corner}
      </header>
      <main className={`${s.main} ${main}`}>{children}</main>
      {foot && (
        <footer className={s.footer}>
          <p>
            <Figures text={COPYRIGHT} />
          </p>
          <nav aria-label="Footer" className={s.links}>
            {FOOTER_LINKS.slice(3).map(([name, href]) => (
              <Link key={href} href={href}>
                {name}
              </Link>
            ))}
          </nav>
        </footer>
      )}
    </div>
  );
}

/** The way to their own account, or to signing in. Neither till it's known which: it only keeps its place. */
export const Mine = ({ signedIn }: { signedIn?: boolean }) =>
  signedIn === undefined ? (
    <span aria-hidden="true" className={`${glass.btn} ${s.unknown}`} />
  ) : (
    <Link href="/account" prefetch={false} className={`${glass.btn} ${glass.clear}`}>
      {signedIn ? "Account" : "Sign in"}
    </Link>
  );

export const Close = ({ href, label = "Close" }: { href: string; label?: string }) => (
  <Link href={href} aria-label={label} className={`${s.close} ${glass.btn} ${glass.clear}`}>
    <CloseIcon />
  </Link>
);
