import { Band } from "../../../../../(home)/band";
import s from "../../../../event/[slug]/book/book.module.css";

// Nothing to show, as event Book's: the message is the band's h1, and Try again loads the page afresh.
export function Down({ href }: { href: string }) {
  return (
    <>
      <Band title="Booking can’t load right now" className={s.gone}>
        <p className={s.say}>Try again in a minute.</p>
        <div className={s.then}>
          <a href={href} className={`button ${s.back}`}>
            Try again
          </a>
        </div>
      </Band>
      <div aria-hidden="true" className={s.after} />
    </>
  );
}
