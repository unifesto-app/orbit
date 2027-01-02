import glass from "../_shell/glass.module.css";
import s from "./nothing.module.css";

/** A ticket's or a claim's page with nothing to show on it: why, and the way on. */
export const Words = ({ title, line, ref, children }: { title: string; line: string; ref?: React.Ref<HTMLHeadingElement>; children: React.ReactNode }) => (
  <div className={s.nothing}>
    <h1 ref={ref} tabIndex={ref ? -1 : undefined}>
      {title}
    </h1>
    <p>{line}</p>
    <div className={s.ways}>{children}</div>
  </div>
);

/** Until the account page lists tickets; "See my tickets", to /account, from then on (owner, 2 January 2027). A full load, as
 * the proxy sends a phone to the app (proxy.ts). */
export const GetTheApp = () => (
  <a href="/app" className={`${glass.btn} ${glass.bright}`}>
    Get the app
  </a>
);

/** The same address again, loaded whole, so it's read afresh. */
export const TryAgain = ({ href }: { href: string }) => (
  <a href={href} className={`${glass.btn} ${glass.bright}`}>
    Try again
  </a>
);
