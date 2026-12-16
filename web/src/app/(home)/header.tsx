import Link from "next/link";
import { Logo } from "../logo";
import { Menu } from "./menu";
import { NavLink } from "./nav-link";
import s from "./shell.module.css";

// The new Home's header (Take 3, approved 10 Dec 2026): the logo home, the three links and Get the app; on a phone the
// links move into the menu. Sign in reads the same signed in or out (/account sends a signed-out visitor to /login); on
// /account it steps aside and the page puts the person's monogram in the empty #me slot after it (plan F53 W41).
export function Header() {
  return (
    <header className={s.header}>
      <Link href="/" aria-label="Orbit home" className={s.mark}>
        <Logo className={s.logo} decorative />
      </Link>
      <nav aria-label="Main" className={s.nav}>
        <NavLink href="/explore">Explore</NavLink>
        <NavLink href="/for-hosts">For hosts</NavLink>
        <NavLink href="/account" prefetch={false} className={s.signIn}>
          Sign in
        </NavLink>
        <span id="me" className={s.me} />
        <Link href="/#app" className={`button ${s.get}`}>
          Get the app
        </Link>
      </nav>
      <Menu />
    </header>
  );
}
