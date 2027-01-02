import Link from "next/link";
import c from "../_company/page.module.css";
import glass from "../_shell/glass.module.css";
import { Section } from "../_shell/section";
import { openings } from "./openings";
import s from "./opening.module.css";
import { Roles } from "./roles";
import { byCity } from "./rules";

/** A role that closed, a draft, or a link cut short: what's open instead, when there's anything and it can be read. */
export async function Gone() {
  const list = await openings();
  return (
    <Section tone="ww" className={`${c.page} ${list?.length ? "" : s.short}`}>
      <h1 data-small="">This role isn’t open any more</h1>
      <p className={c.says}>It may have closed, or the link was cut short.</p>
      <p className={c.ways}>
        <Link href="/careers" className={`${glass.btn} ${glass.bright}`}>
          All openings
        </Link>
      </p>
      {!!list?.length && (
        <section aria-labelledby="open" className={s.others}>
          <h2 id="open">Open roles</h2>
          <Roles cities={byCity(list)} />
        </section>
      )}
    </Section>
  );
}
