import Link from "next/link";
import { Bar, NavCity } from "./bar";
import { MeLink } from "./me-link";
import { NavLink } from "./nav-link";
import s from "./shell.module.css";

// Take 3's navbar (WEB61; home_take3.py header(), approved 30 Dec 2026), on every page, Home too: one squircle of glass,
// fixed and centred, dark or light by the ground under it (bar.tsx). The logo word, the city, then Explore, For hosts and
// Sign in; on a phone the two pages leave it (they're in the footer), with no menu. Sign in turns to Account once
// signed in (me-link.tsx); on /account it steps aside and the page puts the person's monogram in the empty #me slot
// after it (plan F53 W41). The header itself is an empty slot in the flow, as tall as the bar and its air.
export function Header() {
  return (
    <header className={s.header}>
      <Bar className={s.bar}>
        <span className={s.left}>
          <Link href="/" aria-label="Orbit home" className={s.mark}>
            orbit
          </Link>
          <span aria-hidden="true" className={s.line} />
          <NavCity />
        </span>
        <nav aria-label="Main" className={s.nav}>
          <NavLink href="/explore" className={s.page}>
            Explore
          </NavLink>
          <NavLink href="/for-hosts" className={s.page}>
            For hosts
          </NavLink>
          <MeLink className={`${s.signIn} ${s.strong}`} />
          <span id="me" className={s.me} />
        </nav>
      </Bar>
    </header>
  );
}
