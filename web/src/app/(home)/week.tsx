import { type EventCard, formatPrice } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import { time } from "../format";
import { from21 } from "./age";
import { Tag21 } from "./age-tag";
import s from "./week.module.css";

/** The 4:3 poster card of the host, venue and performer pages (detail-cards.tsx): the picture, the time and price, the title,
 * the place line, and anything after it (the status). The time, the price and `when` (the day, before the place) are .num
 * (Inverter, plan F54 I3). A 21+ event says so after the place (APP17). */
export function Card({ e, when, place, children }: { e: EventCard; when?: string; place: string; children?: React.ReactNode }) {
  return (
    <Link href={`/event/${e.slug}`} className={s.card} {...from21(e)}>
      <Art e={e} alt="" lazy />
      <span className={s.row}>
        <span className={`num ${s.time}`}>{time(e.startsAt)}</span>
        <span className={`num ${s.price}`}>{formatPrice(e.pricePaise ?? 0)}</span>
      </span>
      <span className={s.title}>{e.title}</span>
      <span className={s.place}>
        {when && <span className="num">{when}</span>}
        {when && " · "}
        {place}
        <Tag21 e={e} />
      </span>
      {children}
    </Link>
  );
}
