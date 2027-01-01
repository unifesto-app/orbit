import Link from "next/link";
import { from21 } from "../../(home)/age";
import { initials } from "../../format";
import { Section } from "../_shell/section";
import { homeNext } from "./data";
import s from "./loved.module.css";
import { tall, whenShort } from "./rules";

// Most loved this month: up to five, the most loved the largest, all standing on one line. Their initials or a host's
// logo, never a person's photo. On a tablet and a phone the row scrolls, with the platform's own pull at its end.
export async function Loved() {
  const { loved, now } = await homeNext();
  if (!loved.length) return null;
  return (
    <Section tone="kk" ground="pearl" aria-labelledby="loved" className={s.loved}>
      <div className={s.head}>
        <h2 id="loved">Most loved this month</h2>
      </div>
      <ul className={s.row}>
        {loved.map((l) => (
          <li key={l.id}>
            <Link href={l.kind === "host" ? `/h/${l.slug}` : `/p/${l.id}`}>
              <span className={s.face}>
                {l.kind === "host" && l.logo ? (
                  // The API's /media link, already sized
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={l.logo} alt="" loading="lazy" />
                ) : (
                  <span aria-hidden="true" className={`res ${s.ini}`}>{initials(l.name)}</span>
                )}
                <span className={s.loves}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 20.7 4.6 13.4a4.9 4.9 0 0 1 0-7 4.9 4.9 0 0 1 7 0l.4.4.4-.4a4.9 4.9 0 0 1 7 0 4.9 4.9 0 0 1 0 7z" />
                  </svg>
                  <span className="num">{l.loves.toLocaleString("en-IN")}</span>
                  <span className="sr-only">loved it</span>
                </span>
              </span>
              <span className={s.words}>
                <span className={s.name}>
                  <span {...tall(l.name)}>{l.name}</span>
                </span>
                <span className={s.line}>{l.line}</span>
                {l.next && (
                  <span className={s.next} {...from21(l.next)}>
                    <span className={`num ${s.when}`}>{whenShort(l.next.startsAt, now)}</span>
                    <span className={s.what}>{l.next.title}</span>
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
