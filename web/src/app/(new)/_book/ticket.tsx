import { qr, qrPath } from "@orbit/contract";
import Link from "next/link";
import { tall } from "../_home/rules";
import glass from "../_shell/glass.module.css";
import { MinusIcon, PlusIcon } from "../_shell/icons";
import { Fresh } from "./moves";
import s from "./ticket.module.css";

/** The event as the ticket says it: each thing once, and never a price. */
export type Shown = { title: string; when: string; where: string; photo: string | null; poster: string | null; tone: string | null };

// Only the API's own #rrggbb reaches a style.
const hex = (c: string | null) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c : undefined);

/** The ticket (docs/design/website/book/): everyone who's coming is a number on it, and it grows by one for each. `n` 0: none
 * picked, so it's the event's alone. `names`: who the others are, where a fest asks. `booked`: it's just become theirs, with
 * its code. What can be done about it, the stepper or the ways on, is its child. */
export function Ticket({ e, n = 0, type, names, dim, booked, children }: { e: Shown; n?: number; type?: string; names?: (string | null)[]; dim?: boolean; booked?: { qr: string | null }; children?: React.ReactNode }) {
  const pic = e.photo ?? e.poster;
  return (
    <section
      aria-label={n ? `Your ticket, for ${n}` : "Your ticket"}
      className={s.ticket}
      data-pic={e.photo ? "photo" : pic ? "poster" : "none"}
      data-many={n > 6 ? "" : undefined}
      data-dim={dim ? "" : undefined}
      data-booked={booked ? "" : undefined}
      style={{ "--n": Math.min(Math.max(n, 2), 6) } as React.CSSProperties}
    >
      {/* The API's /media links, already sized; next/image would fetch them again through this server. */}
      {e.photo ? (
        <span aria-hidden="true" className={s.photo} style={{ background: hex(e.tone) }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={e.photo} alt="" />
        </span>
      ) : (
        pic && (
          <>
            {/* The poster stays whole, over its own colours, which melt into the ticket */}
            <span aria-hidden="true" className={s.glow} style={{ background: hex(e.tone) }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pic} alt="" />
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={pic} alt="The event’s poster" className={s.poster} />
          </>
        )
      )}
      <div className={s.body}>
        <div>
          <h2 {...tall(e.title)}>{e.title}</h2>
          <p className={s.when}>{e.when}</p>
          <p className={s.where}>{e.where}</p>
        </div>
        {children}
      </div>
      {n > 0 && (
        <div className={s.people}>
          <ul role="list" aria-live="polite" aria-label="Who’s coming">
            {Array.from({ length: n }, (_, i) => (
              <Fresh key={i}>
                {(on) => (
                  <li data-fresh={on}>
                    <span className={s.one}>{i ? i + 1 : "You"}</span>
                    {names && <span className={s.whose}>{names[i] || "\u00a0"}</span>}
                  </li>
                )}
              </Fresh>
            ))}
          </ul>
          {type && <p className={s.type}>{type}</p>}
        </div>
      )}
      {booked && (
        <div className={s.booked}>
          {booked.qr && <Code text={booked.qr} />}
          <p>Booked</p>
        </div>
      )}
    </section>
  );
}

function Code({ text }: { text: string }) {
  const m = qr(text);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${m.length} ${m.length}`} shapeRendering="crispEdges">
      <path d={qrPath(m)} />
    </svg>
  );
}

/** Adds and takes away a person. The button never moves, as the ticket grows away from it. */
export function Stepper({ n, min, most, what, onChange }: { n: number; min: number; most: number; what: string; onChange: (n: number) => void }) {
  return (
    <div role="group" aria-label="How many" className={s.acts}>
      <button type="button" className={`${glass.btn} ${glass.pale} ${s.add}`} disabled={n >= most} onClick={() => onChange(n + 1)}>
        <PlusIcon />
        {what}
      </button>
      <button type="button" aria-label="One fewer" className={`${glass.btn} ${glass.pale} ${s.less}`} disabled={n <= min} onClick={() => onChange(n - 1)}>
        <MinusIcon />
      </button>
    </div>
  );
}

/** The ways on, where adding a person was: the first is the dark one. `whole`: a full load, for a ticket's own headers. */
export const Ways = ({ ways }: { ways: { label: string; href: string; spoken?: string; whole?: true }[] }) => (
  <div className={s.acts}>
    {ways.map(({ label, href, spoken, whole }, i) => {
      const look = { className: `${glass.btn} ${i ? glass.pale : glass.ink}`, "aria-label": spoken };
      return whole ? (
        <a key={href} href={href} {...look}>
          {label}
        </a>
      ) : (
        <Link key={href} href={href} {...look}>
          {label}
        </Link>
      );
    })}
  </div>
);
