import type { EventCard } from "@orbit/contract";
import Link from "next/link";
import { tall } from "../_home/rules";
import s from "./dates.module.css";
import { byMonth, dateRow } from "./rules";
import { Costs } from "./run";
import { Whole } from "./whole";

/** All their dates, in the picture's place: each month reads down its own column. */
export const Dates = ({ events, now, mixed }: { events: EventCard[]; now: number; mixed: boolean }) => (
  <div className={s.dates} data-dates="">
    {byMonth(events, now).map(({ month, nights }) => (
      <section key={`${month} ${nights[0]!.id}`}>
        <h3 className="num">{month}</h3>
        <ol role="list">
          {nights.map((e) => {
            const row = dateRow(e, now, mixed);
            return (
              <li key={e.id}>
                <Link href={`/event/${e.slug}`}>
                  <span className={`num ${s.day}`}>{row.day}</span>
                  <span className={s.what}>
                    <span {...tall(e.title)}>
                      <Whole text={e.title} />
                    </span>
                    <span>{row.line}</span>
                  </span>
                  <Costs price={row.price} className={s.cost} />
                </Link>
              </li>
            );
          })}
        </ol>
      </section>
    ))}
  </div>
);
