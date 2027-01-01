import { Section } from "../_shell/section";
import s from "./down.module.css";
import { Opening } from "./opening";

/** A page with nothing to show but why, and the one way on. */
export function Down({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <Section tone="ww" className={s.down}>
      <h1>{title}</h1>
      <p>{line}</p>
      {children}
    </Section>
  );
}

/** While the event is being read: where its parts will be, in the page's own places. */
export function Loading() {
  return (
    <Section tone="ww" className={s.loading}>
      <p role="status" className="sr-only">
        Loading
      </p>
      <div className={s.words}>
        <i className={s.title} />
        <i className={s.more} />
        <i className={s.host} />
        <i className={s.acts} />
      </div>
      <Opening className={s.photo!} />
      <i className={s.day} />
      <i className={s.time} />
      <i className={s.ticket} />
    </Section>
  );
}
