import glass from "../_shell/glass.module.css";
import { Close, Plain } from "../_shell/plain";
import s from "./book.module.css";
import { Back } from "./frame";

/** Booking's frame: the event's name beside the wordmark on a phone, and the way back to it. `tall`: a page with little on it. */
export const Frame = ({ event, tall, children }: { event: { title: string; slug: string }; tall?: boolean; children: React.ReactNode }) => (
  <Plain
    corner={<Close href={`/event/${event.slug}`} label="Back to the event" />}
    name={{ words: event.title, href: `/event/${event.slug}` }}
    main={`${s.room} ${tall ? s.tall : ""}`}
  >
    {children}
  </Plain>
);

/** While it's read: where its parts will be. */
export const Loading = () => (
  <Plain corner={<Back />} main={s.room} foot={false}>
    <div className={s.wait}>
      <p role="status" className="sr-only">
        Loading
      </p>
      <i />
      <i />
      <i />
      <div className={s.parts}>
        {[0, 1, 2].map((k) => (
          <div key={k}>
            <i />
            <i />
            <i />
          </div>
        ))}
      </div>
    </div>
  </Plain>
);

/** A page with nothing to book on it: why, and the ways on. */
export const Nothing = ({ title, line, corner, children }: { title: string; line: string; corner: React.ReactNode; children: React.ReactNode }) => (
  <Plain corner={corner} main={`${s.room} ${s.tall}`}>
    <div className={s.shut}>
      <h1 className={s.title}>{title}</h1>
      <p data-said="" className={s.line}>{line}</p>
      <div className={s.ways}>{children}</div>
    </div>
  </Plain>
);

/** The event or who's booking can't be read. `here`: this page, loaded afresh. */
export const Down = ({ slug, here }: { slug: string; here: string }) => (
  <Nothing title="Booking can’t load right now" line="Try again in a minute." corner={<Close href={`/event/${slug}`} label="Back to the event" />}>
    <a href={here} className={`${glass.btn} ${glass.bright}`}>
      Try again
    </a>
    {/* A full load too, as what failed here may be kept */}
    <a href={`/event/${slug}`} className={`${glass.btn} ${glass.clear}`}>
      Back to the event
    </a>
  </Nothing>
);
