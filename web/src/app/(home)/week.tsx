import { type EventCard, formatPrice } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import { time } from "../format";
import { from21 } from "./age";
import { Tag21 } from "./age-tag";
import s from "./week.module.css";

/** The 4:3 poster card: the picture, the time and price, the title, the place line, and anything after it (Explore
 * adds the status). Explore, the Event page and detail's Cards use it too. The time, the price and `when` (the day,
 * before the place) are .num (Inverter, plan F54 I3). A 21+ event says so after the place (APP17). `small`: the detail pages' 40/32px time (W-A and W-C boards). `instead`: only for someone under 21, in a 21+ one's place. */
export function Card({ e, when, place, small, instead, children }: { e: EventCard; when?: string; place: string; small?: boolean; instead?: boolean; children?: React.ReactNode }) {
  return (
    <Link href={`/event/${e.slug}`} className={s.card} {...from21(e)} {...(instead && { "data-under21": "" })}>
      <Art e={e} alt="" lazy />
      <span className={s.row}>
        <span className={`num ${s.time}${small ? ` ${s.small}` : ""}`}>{time(e.startsAt)}</span>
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
