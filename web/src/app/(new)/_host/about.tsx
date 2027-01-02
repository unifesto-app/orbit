import { tall } from "../_home/rules";
import s from "./about.module.css";
import { Long } from "./long";
import { Player } from "./player";
import { wordsOf } from "./rules";
import { Whole } from "./whole";

/** Hear them first, and what they say of themselves beside it. `banner`: a host's own picture, which is the clip's until it
 * plays, or stands there by itself. Without one the clip takes little room, and without a clip either the words stand alone. */
export function About({ player, banner, words, site, href, large }: { player: Omit<React.ComponentProps<typeof Player>, "picture"> | null; banner: string | null; words: string | null; site?: string | null; href?: string | null; large?: true }) {
  const { all, long } = wordsOf(words);
  if (!player && !banner && !all.length && !site) return null;
  const lines = all.map((p, i) => (
    <p key={i} {...tall(p)}>
      <Whole text={p} />
    </p>
  ));
  return (
    <section aria-label={player ? "Hear them first" : "About"} className={s.about} data-with={player ? (banner ? "picture" : "clip") : banner ? "picture" : undefined}>
      {player ? (
        <Player {...player} picture={banner} />
      ) : (
        banner && (
          <span className={s.picture}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={banner} alt="" loading="lazy" />
          </span>
        )
      )}
      {(all.length > 0 || site) && (
        <div className={s.words} data-large={large && !long && !player ? "" : undefined}>
          {long ? <Long>{lines}</Long> : lines}
          {site && (
            <a href={href!} target="_blank" rel="noopener noreferrer" className={s.site}>
              {site}
            </a>
          )}
        </div>
      )}
    </section>
  );
}
