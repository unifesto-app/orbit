"use client";

import type { HostDomain } from "@orbit/contract";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { tryIt, useWrite } from "../events/[id]/edit/try";
import home from "../home.module.css";
import { removeDomain, setDomain } from "./actions";
import { CopyValue } from "./copy-value";
import styles from "./page.module.css";

// Your own domain (WEB28): the name, the two DNS records it needs, and whether it's live. Written at once, apart from the
// page's Save. Not live yet, it looks again every 20 seconds while the page is in view (the API asks Cloudflare at most
// every 15). Drawn only once Orbit has switched domains on (page.tsx).
export function Domain({ host, domain }: { host: string; domain: HostDomain["domain"] }) {
  const [text, setText] = useState("");
  const [said, setSaid] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const { busy, run } = useWrite();
  const router = useRouter();
  const id = useId();
  const waiting = !!domain && !domain.live;
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => !document.hidden && router.refresh(), 20_000);
    return () => clearInterval(t);
  }, [waiting, router]);

  const write = (act: () => ReturnType<typeof setDomain>) =>
    run(async () => {
      setSaid(null);
      const r = await tryIt(act);
      if (!r.ok) return setSaid(r.message);
      setText("");
      setSure(false);
    });

  return (
    <section className={styles.domain} aria-labelledby={`${id}-h`}>
      <h2 id={`${id}-h`} className={home.h2}>
        Your own domain
      </h2>
      {domain ? (
        <>
          <div className={styles.statusRow}>
            <span className={styles.domainName}>{domain.name}</span>
            <span className={styles.value} role="status">
              <span aria-hidden="true" className={styles.dot} data-live={domain.live ? "" : undefined} />
              {domain.live ? "Live" : "Waiting for DNS"}
            </span>
          </div>
          {!domain.live && (
            <>
              <span className={home.small}>Add both where you manage the domain. It can take up to an hour.</span>
              <dl className={styles.records}>
                {domain.records.map((r) => (
                  <div key={r.type}>
                    <dt>{r.type}</dt>
                    <dd>
                      <CopyValue label={`${r.type} name`} value={r.name} />
                      <CopyValue label={`${r.type} value`} value={r.value} />
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {domain.problem && <p className={styles.warn}>{domain.problem}</p>}
          {sure ? (
            <span className={home.btns}>
              <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={() => setSure(false)}>
                Keep it
              </button>
              <button type="button" className={`${home.btn} ${home.glass} ${home.tall}`} disabled={busy} onClick={() => write(() => removeDomain(host))}>
                Yes, take it off
              </button>
            </span>
          ) : (
            <button type="button" className={`${home.btn} ${home.glass} ${home.tall} ${styles.start}`} disabled={busy} onClick={() => setSure(true)}>
              Take it off
            </button>
          )}
        </>
      ) : (
        <form
          className={styles.field}
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) write(() => setDomain(host, text));
          }}
        >
          <label htmlFor={`${id}-d`} className={home.small}>
            Opens this page at a name you own
          </label>
          <input id={`${id}-d`} className={styles.input} value={text} onChange={(e) => setText(e.target.value)} placeholder="www.myclub.com" inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={260} />
          <button type="submit" className={`${home.btn} ${home.glass} ${home.tall} ${styles.start}`} disabled={busy || !text.trim()}>
            Add domain
          </button>
        </form>
      )}
      {said && (
        <p role="alert" className={styles.warn}>
          {said}
        </p>
      )}
    </section>
  );
}
