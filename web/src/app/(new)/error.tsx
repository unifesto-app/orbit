"use client";

import { useEffect } from "react";
import { CONTACT } from "../site";
import c from "./_company/page.module.css";
import s from "./_missing/broke.module.css";
import glass from "./_shell/glass.module.css";
import { Section } from "./_shell/section";

/** A page of the new site that broke while it was being made (docs/design/website/company/, not-found-something-broke).
 * The navbar and the footer stay, and nothing is listed: what's on may be what broke. */
export default function Broke({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <Section tone="ww" className={`${c.page} ${s.broke}`}>
      <h1 data-small="">Something broke on our side</h1>
      <p className={c.says} role="alert">
        Try again in a minute. If it keeps happening, tell us and we’ll look.
      </p>
      <p className={c.ways}>
        <button type="button" onClick={() => retry()} className={`${glass.btn} ${glass.bright}`}>
          Try again
        </button>
        <a href={`mailto:${CONTACT}`} className={`${glass.btn} ${glass.clear}`}>
          Write to us
        </a>
      </p>
    </Section>
  );
}
