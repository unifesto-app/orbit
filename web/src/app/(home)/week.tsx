import { type EventCard, formatPrice } from "@orbit/contract";
import Link from "next/link";
import { Art } from "../cards";
import { dateParts, time } from "../format";
import { homeData } from "./data";
import { AnyCity, Days } from "./days";
import { KindsPause } from "./kinds";
import s from "./week.module.css";

// What's on this week (Take 3 and Mobile boards, approved 10 Dec 2026; plan F48 W4): a day rail over each day's soonest
// 3. Every day's cards come in the first HTML (cached a minute in homeData), so picking a day moves nothing. A week with
// nothing on is left out (open question 4); an empty day says so (question 5).
// A day button's name: "Today, 10 December", "Friday, 11 December" (India's day; `at` is its midnight).
const long = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
const spoken = (at: string, i: number) => {
  const p = Object.fromEntries(long.formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return `${i ? p.weekday : "Today"}, ${p.day} ${p.month}`;
};

// `duo`: in the hero's Duo while the scroll scene runs (owner 17 Dec 2026), which hides the page's own copy.
// ponytail: two copies of one cached list; one, once every window gets the scene.
export async function Week({ duo }: { duo?: boolean }) {
  const { week } = await homeData();
  if (!week.some((d) => d.events.length)) return null;
  const id = duo ? "week-duo" : "week";
  return (
    <section aria-labelledby={id} className={`${s.week} ${duo ? s.duo : s.page}`}>
      <div className={s.top}>
        <h2 id={id}>What’s on this week</h2>
        <div className={s.links}>
          {duo && <KindsPause />}
          <AnyCity />
          <Link href="/explore?when=week" className={s.all}>
            See all
          </Link>
        </div>
      </div>
      <Days
        days={week.map((d, i) => ({ n: dateParts(d.at).date, label: i ? dateParts(d.at).weekday : "Today", name: spoken(d.at, i) }))}
        panels={week.map((d) =>
          d.events.length ? (
            <div key={d.at} className={s.cards}>
              {/* Home lists all of India, so the place says the city. The picture sits beside its title: alt "". */}
              {d.events.map((e) => (
                <Card key={e.id} e={e} place={e.place ? `${e.place.venue} · ${e.place.city}` : "Online"} />
              ))}
            </div>
          ) : (
            <p key={d.at} className={s.none}>Nothing listed yet.</p>
          ),
        )}
      />
    </section>
  );
}

/** Home's 4:3 poster card: the picture, the time and price, the title, the place line, and anything after it (Explore
 * adds the status). Explore, the Event page and detail's Cards use it too. The time, the price and `when` (the day,
 * before the place) are .num (Inverter, plan F54 I3). `small`: the detail pages' 40/32px time (W-A and W-C boards). */
export function Card({ e, when, place, small, children }: { e: EventCard; when?: string; place: string; small?: boolean; children?: React.ReactNode }) {
  return (
    <Link href={`/event/${e.slug}`} className={s.card}>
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
      </span>
      {children}
    </Link>
  );
}
