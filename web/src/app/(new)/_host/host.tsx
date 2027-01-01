import { CLIP_ON, type EventCard, type PublicHost, readClip } from "@orbit/contract";
import Link from "next/link";
import { from21 } from "../../(home)/age";
import { ByAge } from "../../(home)/by-age";
import { now as clock } from "../../(home)/event/[slug]/event";
import { siteLabel } from "../../(home)/h/[slug]/parts";
import { Clock } from "../_event/clock";
import { ShareLink } from "../_event/mine";
import { letters } from "../_event/rules";
import { tall } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { VerifiedIcon } from "../_shell/icons";
import { Section } from "../_shell/section";
import { About } from "./about";
import { Fold } from "./fold";
import { Follow, FollowBar, Follows, FollowSays } from "./follow";
import s from "./host.module.css";
import { countsLine, kindLine, nameSize, nextChange, nextLine } from "./rules";
import { Nights, Past } from "./run";

/** A host's page (docs/design/website/hosts/): they are their nights, so everything they have coming up is one long picture.
 * Every word and number is of this request, and Clock asks again when one of them changes. */
export function Host({ h, upcoming, past }: { h: PublicHost; upcoming: EventCard[]; past: EventCard[] }) {
  const at = clock();
  const line = kindLine(h);
  const clip = readClip(h.clip); // an act's; the API sends no other kind's
  const player = clip && { clip, on: CLIP_ON[clip.kind], name: h.name };
  return (
    <Follows hostId={h.id}>
      <Clock at={nextChange([...upcoming, ...past], at)} now={at} />
      <Section tone="ww" className={s.page}>
        <div className={s.head}>
          <h1 {...nameSize(h.name)} {...tall(h.name)}>
            {h.name}
            {h.verified && (
              <>
                {"\u00a0"}
                <span className={s.badge}>
                  <VerifiedIcon />
                </span>
              </>
            )}
          </h1>
          <div className={s.under}>
            <div className={s.who}>
              {h.logo ? (
                // The API's /media link, already sized; the name is right above it
                // eslint-disable-next-line @next/next/no-img-element
                <img src={h.logo} alt="" width={56} height={56} className={s.logo} />
              ) : (
                <span aria-hidden="true" className={s.logo}>
                  {letters(h.name)}
                </span>
              )}
              <div>
                <p className={s.kind}>
                  {line}
                  {h.parent && (
                    <>
                      {" "}
                      <Link href={`/h/${h.parent.slug}`}>{h.parent.name}</Link>
                    </>
                  )}
                </p>
                {countsLine(h.followers, h.loves) && <p className={s.counts}>{countsLine(h.followers, h.loves)}</p>}
              </div>
            </div>
            <div className={s.acts}>
              <FollowSays />
              <div className={s.buttons}>
                <Follow head />
                <ShareLink title={h.name} path={`/h/${h.slug}`} />
              </div>
            </div>
          </div>
        </div>
        {/* Someone under 21 isn't shown 21+ nights, and how the rest stand, what's empty and where the banner goes follow */}
        <ByAge events={upcoming}>
          {(shown) => (
            <>
              {shown.length > 0 ? <Nights events={shown} now={at} /> : <Nothing h={h} yet={!past.length} />}
              {h.clubs.length > 0 && <Clubs clubs={h.clubs} />}
              <About player={player} banner={shown.length > 0 ? h.banner : null} words={h.about} site={siteLabel(h.website)} href={h.website} />
            </>
          )}
        </ByAge>
        {past.length > 0 && (
          <section aria-label="Past events" className={s.part} {...from21(...past)}>
            <h2 className={s.title}>Past events</h2>
            <ByAge events={past}>{(shown) => <Past events={shown} now={at} />}</ByAge>
          </section>
        )}
      </Section>
      <FollowBar name={h.name}>
        <ByAge events={upcoming}>{(shown) => <span>{shown[0] ? nextLine(shown[0], at) : h.parent ? `${line} ${h.parent.name}` : line}</span>}</ByAge>
      </FollowBar>
    </Follows>
  );
}

/** Nothing coming up: the host's banner stands there with its words beside it, or the words alone. */
const Nothing = ({ h, yet }: { h: PublicHost; yet: boolean }) => (
  <section aria-label="Coming up" className={s.nothing} data-alone={h.banner ? undefined : ""}>
    {h.banner && (
      <span className={s.banner}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={h.banner} alt="" />
      </span>
    )}
    <div>
      <h2>{yet ? "Nothing coming up yet" : "Nothing coming up"}</h2>
      <Link href={`/explore?in=${encodeURIComponent(h.city)}`} className={`${glass.btn} ${glass.clear}`}>
        What’s on in {h.city}
      </Link>
    </div>
  </section>
);

const CLUBS = 8;

/** A college's clubs, by name. Past eight, the rest are behind "All 24 clubs". */
const Clubs = ({ clubs }: { clubs: PublicHost["clubs"] }) => (
  <section aria-label="Clubs" className={`${s.part} ${s.wide}`}>
    <h2 className={s.title}>Clubs</h2>
    <Fold all={clubs.length > CLUBS ? `All ${clubs.length} clubs` : null} className={s.more}>
      <ul role="list" className={s.clubs}>
        {clubs.map((c, i) => (
          <li key={c.slug} data-rest={i < CLUBS ? undefined : ""}>
            <Link href={`/h/${c.slug}`} {...tall(c.name)}>
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
    </Fold>
  </section>
);
