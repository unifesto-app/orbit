import { CityName } from "./city-name";
import glass from "./glass.module.css";
import { MenuIcon, SearchIcon } from "./icons";
import s from "./navbar.module.css";
import { Opal } from "./opal";

/** What the navbar is drawn in while a section is behind it, left half then right: w is white, k is black. */
export type Tone = "ww" | "kk" | "kw" | "wk";

/** The navbar painted in one tone, over the real one (navbar.tsx), and seen only where its section is: clip-path clips a
 * fixed child without becoming the box it's placed in. So the tone changes exactly at the section's edge, moved by the
 * page itself, with no script on scroll. Its parent is position: relative and makes no stacking context. */
export function Skin({ tone }: { tone: Tone }) {
  const [left, right] = [...tone].map((t) => (t === "w" ? s.white : s.black));
  const mark = tone[0] === "w" ? "white" : "black";
  return (
    <div className={s.skin} aria-hidden="true" inert>
      <div className={`${s.bar} ${s.painted}`}>
        <div className={`${s.left} ${left}`}>
          <span className={`${s.pod} ${glass.paint}`} />
          <span className={s.mark}>
            <Opal tone={mark} size="s" />
          </span>
          <span className={s.rule} />
          <span className={s.city}>
            <CityName />
          </span>
          <span className={s.links}>
            <span data-to="explore">Explore</span>
            <span data-to="hosts">For hosts</span>
          </span>
        </div>
        <div className={`${s.right} ${right}`}>
          <span className={`${s.field} ${glass.paint}`}>
            <SearchIcon />
            <span>Search what’s on</span>
          </span>
          <span className={`${s.icon} ${s.find} ${glass.paint}`}>
            <SearchIcon />
          </span>
          <span className={`${s.sign} ${glass.paint}`}>Sign in</span>
          <span className={`${s.icon} ${s.more} ${glass.paint}`}>
            <MenuIcon />
          </span>
        </div>
      </div>
    </div>
  );
}
