import { Section } from "../_shell/section";
import s from "./banner.module.css";

// The top of Home when there's nothing of your own to show: Orbit's line on Indigo. S9 lays today's ticket over it in the
// same box, so nothing under it moves (the owner's third answer).
export function Banner() {
  return (
    <Section tone="ww" aria-label="Orbit" className={s.banner}>
      <h2 className="res">
        there’s more to life <br />
        beyond the usual
      </h2>
    </Section>
  );
}
