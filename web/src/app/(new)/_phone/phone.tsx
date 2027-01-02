import duo from "../_home/duo.webp";
import comedy from "./comedy.webp";
import s from "./phone.module.css";

/** A phone that folds, as on Home, with a picture of one of Orbit's apps on it. It's one picture, so it has one name. The
 * page says how tall it stands, in --tall. */
function Phone({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="img" aria-label={label} className={s.duo}>
      <div className={s.screen}>{children}</div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={duo.src} alt="" width={787} height={1097} loading="lazy" decoding="async" />
    </div>
  );
}

/** Event Partner on the night: who's in, who's on their way, and Scan. An example, so it has no numbers. */
export const Night = () => (
  <Phone label="Event Partner on the night of a show: how many are in, on their way and left, and Scan tickets">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={comedy.src} alt="" width={1024} height={576} loading="lazy" decoding="async" className={s.show} />
    <div className={s.night}>
      <span className={`res ${s.when}`}>tonight</span>
      <span className={s.what}>Late Laughs</span>
      <span className={s.seats}>
        <i />
        <i />
        <i />
      </span>
      <span className={s.keys}>
        {["In", "On their way", "Left"].map((k) => (
          <span key={k}>
            <i />
            {k}
          </span>
        ))}
      </span>
      <span className={s.scan}>Scan tickets</span>
    </div>
  </Phone>
);

const HOURS = [
  ["5 PM", null],
  ["6 PM", "Meera"],
  ["7 PM", "Kabir"],
  ["8 PM", "Aarav"],
  ["9 PM", null],
  ["10 PM", "Zoya"],
] as const;

/** Play Partner's day: an hour a row, free or whose it is. */
export const Day = () => (
  <Phone label="Play Partner on a turf’s day: each hour from 5 PM to 10 PM, free or booked and paid">
    <div className={s.day}>
      <span className={s.place}>Green Box Arena</span>
      <span className={s.sport}>5-a-side football, today</span>
      {HOURS.map(([hour, who]) => (
        <span key={hour} className={s.hour}>
          <b>{hour}</b>
          <span data-taken={who ? "" : undefined}>{who ? `${who}, paid` : "Free"}</span>
        </span>
      ))}
    </div>
  </Phone>
);
