import type { PublicEvent } from "@orbit/contract";
import Link from "next/link";
import { tall } from "../_home/rules";
import { VerifiedIcon } from "../_shell/icons";
import { Section } from "../_shell/section";
import { Word } from "./clock";
import s from "./hero.module.css";
import { Save, SaveError, ShareLink } from "./mine";
import { Opened } from "./opening";
import { type Day, letters } from "./rules";

// Only the API's own #rrggbb reaches a style.
const hex = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/** The top of an event's page: its name beside its photo, or its poster when that's all there is, and when it is, the biggest
 * thing there. */
export function Hero({ e, day, over }: { e: PublicEvent; day: Day; over: boolean }) {
  const pic = e.wide ?? e.poster;
  return (
    <Section tone="ww" className={s.hero} data-pic={e.wide ? "photo" : e.poster ? "poster" : "none"} data-over={over ? "" : undefined}>
      {pic && (
        <Opened slug={e.slug}>
        <div className={s.pic} style={{ background: hex(e.tone) }}>
          {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pic} alt={e.wide ? "" : "The event’s poster"} fetchPriority="high" />
        </div>
        </Opened>
      )}
      <h1 className={s.title} data-long={e.title.length > 48 ? "" : undefined} {...tall(e.title)}>
        {e.title}
      </h1>
      <div className={s.host}>
        <span aria-hidden="true" className={s.disc}>
          {letters(e.host.name)}
        </span>
        <Host e={e} />
      </div>
      <div className={s.acts}>
        {!over && <Save />}
        <ShareLink title={e.minAge === 21 ? `${e.title} (21+)` : e.title} path={`/event/${e.slug}`} />
      </div>
      <div className={s.notes}>
        {e.visibility === "link" && <p>Only people with this link can see it</p>}
        <SaveError className={s.error!} />
      </div>
      <p className={s.day}>
        <Word word={day.word} res={day.res} className={s.word!} />
        <span className={s.when}>
          <time dateTime={e.startsAt}>{day.time}</time>
          {day.note && <span>{day.note}</span>}
        </span>
      </p>
    </Section>
  );
}

/** Its page opens only for a public host, and a private host's events read as link-only (the API's effectiveVisibility),
 * as link-only events do: those name the host without a link, never one to a 404. The tick never falls to a line alone. */
function Host({ e }: { e: PublicEvent }) {
  if (e.visibility !== "public") return <span className={s.name}>{e.host.name}</span>;
  const words = e.host.name.split(" ");
  const last = words.pop();
  return (
    <Link href={`/h/${e.host.slug}`}>
      <span className={s.name}>
        {words.length > 0 && <span>{`${words.join(" ")} `}</span>}
        <span className={s.last} data-break={last!.length > 16 ? "" : undefined}>
          <span>{last}</span>
          {e.host.verified && <VerifiedIcon />}
        </span>
      </span>
    </Link>
  );
}
