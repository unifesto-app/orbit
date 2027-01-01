import { Section } from "../_shell/section";
import s from "./loading.module.css";

/** While a host is being read. It can't be told from a venue yet, and they share one address, so it shows only what both
 * have: the name, two lines under it and a picture (owner, 2 Jan 2027). */
export const Loading = () => (
  <Section tone="ww" className={s.loading}>
    <Says />
    <i className={s.name} />
    <i className={s.line} />
    <i className={s.less} />
    <i className={s.band} />
  </Section>
);

/** While a performer is. */
export const LoadingPerson = () => (
  <Section tone="ww" className={`${s.loading} ${s.person}`}>
    <Says />
    <i className={s.name} />
    <i className={s.line} />
    <i className={s.less} />
    <i className={s.acts} />
    <div className={s.show}>
      <div>
        <i className={s.day} />
        <i className={s.title} />
        <i className={s.more} />
        <i className={s.where} />
        <i className={s.price} />
      </div>
      <i className={s.photo} />
    </div>
    <div className={s.next}>
      <i />
      <i />
    </div>
  </Section>
);

const Says = () => (
  <p role="status" className="sr-only">
    Loading
  </p>
);
