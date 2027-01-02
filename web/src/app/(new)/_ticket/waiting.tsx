import s from "./waiting.module.css";

/** While a ticket is read: where its parts will be. */
export const Waiting = () => (
  <div data-wait="" className={s.wait}>
    <p role="status" className="sr-only">
      Loading
    </p>
    <i className={s.pic} />
    <div className={s.mid}>
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
      <i />
    </div>
    <i className={s.card} />
  </div>
);
