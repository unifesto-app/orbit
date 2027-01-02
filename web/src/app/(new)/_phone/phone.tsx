import { qr, qrPath } from "@orbit/contract";
import { SITE } from "../../site";
import tall from "./comedy-tall.webp";
import comedy from "./comedy.webp";
import duo from "./duo.webp";
import ishaan from "./ishaan.webp";
import s from "./phone.module.css";

/** A phone that folds, with a picture of one of Orbit's apps on it. It's one picture, so it has one name. The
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

const CODE = qr(`${SITE}/app`);

/** The Orbit app's tickets, tonight's open. The one real thing on it is the QR, for heyorbit.in/app. */
export const Tickets = ({ label }: { label: string }) => (
  <Phone label={label}>
    <div className={s.tickets}>
      <span className={s.title}>Your tickets</span>
      <span className={`${s.row} ${s.sat}`}>
        <b>Sat</b>
        <span className={s.name}>Pottery Wheel for Beginners</span>
        <small>1 seat</small>
      </span>
      <span className={`${s.row} ${s.sun}`}>
        <b>Sun</b>
        <span className={s.name}>Sunday Fives Cup</span>
        <small>5 seats</small>
      </span>
      <span className={s.open}>
        <span className={s.event}>Late Laughs: open mic</span>
        <span className={s.facts}>
          <span>
            <b>Tonight 9 PM</b>
            <small>The Courtyard</small>
          </span>
          <span>
            <b>2 seats</b>
            <small>Early bird</small>
          </span>
        </span>
        <svg viewBox={`0 0 ${CODE.length} ${CODE.length}`} shapeRendering="crispEdges">
          <path d={qrPath(CODE)} />
        </svg>
      </span>
    </div>
  </Phone>
);

/** A locked phone as a push lands, in the words the app sends (waitlistSeatsFree, api/src/notification-emails.ts). */
export const Lock = () => (
  <Phone label="A locked phone with a push from Orbit: Tickets for Late Laughs are free again. First to pay gets them.">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={tall.src} alt="" width={720} height={1047} loading="lazy" decoding="async" className={s.lock} />
    <span className={s.clock}>
      Thu 31 Dec
      <b>7:42</b>
    </span>
    <div className={s.push}>
      <span className={s.from}>
        Orbit <small>now</small>
      </span>
      <span className={s.says}>Tickets for Late Laughs are free again. First to pay gets them.</span>
    </div>
  </Phone>
);

/** A seat passed on, close to the words the app shares (app/src/tickets.ts), which give the date. */
export const Chat = () => (
  <Phone label="A chat with Ishaan. You sent: I have a seat for you at Late Laughs, tonight 9 PM. Claim it, with the link. Ishaan: Got it. See you there">
    <div className={s.chat}>
      <span className={s.who}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={ishaan.src} alt="" width={112} height={112} loading="lazy" decoding="async" />
        Ishaan
      </span>
      <div className={s.sent}>
        I have a seat for you at Late Laughs, tonight 9 PM. Claim it:
        <span className={s.link}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={comedy.src} alt="" width={1024} height={576} loading="lazy" decoding="async" />
          <b>Late Laughs: year-end open mic</b>
          <small>heyorbit.in/claim</small>
        </span>
      </div>
      <span className={s.back}>Got it. See you there</span>
    </div>
  </Phone>
);
