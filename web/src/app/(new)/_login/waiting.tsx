import glass from "../_shell/glass.module.css";
import { Coming } from "./came";
import s from "./sign-in.module.css";

/** Sign-in before it's ready, each thing where it will stand. It needs its script, so without one this stays, and says so. */
export const Waiting = ({ title }: { title: string }) => (
  <>
    <div className={s.form}>
      <h1 className={s.title}>{title}</h1>
      <div role="group" aria-label="Loading" className={s.field}>
        <i aria-hidden="true" className={`${s.glass} ${glass.blur} ${glass.paint}`} />
      </div>
      <noscript>
        <p className={`${s.words} ${s.text}`}>Signing in needs JavaScript. Turn it on, or use the Orbit app.</p>
      </noscript>
    </div>
    <div className={s.came}>
      <Coming />
    </div>
  </>
);
