import { MAX_QUERY } from "@orbit/contract";
import Link from "next/link";
import { Afloat } from "./afloat";
import { City } from "./city-name";
import glass from "./glass.module.css";
import { SearchIcon } from "./icons";
import { Menu } from "./menu";
import s from "./navbar.module.css";
import { Search } from "./search";
import { SignIn } from "./sign-in";

// The navbar (home-plan.md, decision d). These are the only real controls. They hold their places and blur what's behind
// them, but their ink is clear: each section paints the same bar over them in its own tone (Skin), so the look wipes with
// the page. The two share one markup and one stylesheet, so they sit on each other exactly.
export function Navbar() {
  return (
    <>
      <Afloat />
      <header className={`${s.bar} ${s.real}`}>
        <div className={s.left}>
          <span className={`${s.pod} ${glass.blur}`} />
          <Link href="/" aria-label="Orbit, home" className={s.mark}>
            <i className={s.letters} />
            <span data-tap="" className={s.tap} />
          </Link>
          <span className={s.rule} />
          <City />
          <nav aria-label="Main" className={s.links}>
            <Link href="/explore" data-to="explore">
              Explore
            </Link>
            <Link href="/for-hosts" data-to="hosts">
              For hosts
            </Link>
          </nav>
        </div>
        <div className={s.right}>
          <form action="/explore" role="search" className={`${s.field} ${glass.blur}`}>
            <SearchIcon />
            <input type="search" name="q" maxLength={MAX_QUERY} aria-label="Search Orbit" placeholder="Search what’s on" />
          </form>
          <button type="button" popoverTarget="find" aria-label="Search" className={`${s.icon} ${s.find} ${glass.blur}`} />
          <SignIn className={`${s.sign} ${glass.blur}`} />
          <Menu />
        </div>
      </header>
      <Search id="find" />
    </>
  );
}
