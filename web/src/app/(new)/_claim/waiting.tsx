import s from "./waiting.module.css";

/** While a claim link is read: where its parts will be. */
export const Waiting = () => (
  <div data-wait="" className={s.wait}>
    <p role="status" className="sr-only">
      Loading
    </p>
    <div className={s.head}>
      <i />
      <i />
    </div>
    <div className={s.pieces}>
      <i />
      <i />
    </div>
  </div>
);
