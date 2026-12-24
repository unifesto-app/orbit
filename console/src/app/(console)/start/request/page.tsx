import type { EventRequest } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../../api";
import { draftOf, noteTime, rowsOf, viewOf } from "../../../../start";
import ui from "../../../ui.module.css";
import { Figs } from "../../[host]/figs";
import home from "../../[host]/home.module.css";
import styles from "../start.module.css";
import { RequestForm } from "./form";

export const metadata: Metadata = { title: "Host on Orbit" };

// The request to host on one page (WEB24; HostRequest.dc.html): blank and sent as POST; filled from the request with
// Orbit's note on top when Orbit asked for changes (PATCH); read-only rows while Orbit is checking it.
export default function HostRequest() {
  return (
    <div className={ui.page}>
      <Suspense fallback={<Title text="Host on Orbit" />}>
        <Body />
      </Suspense>
    </div>
  );
}

const Title = ({ text }: { text: string }) => (
  <header className={styles.header}>
    <Link href="/start" aria-label="Back to Home" className={styles.back}>
      <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
    <h1 className={ui.h1}>{text}</h1>
  </header>
);

const Failed = ({ title }: { title: string }): ReactNode => (
  <>
    <Title text={title} />
    <p role="alert" className={home.small}>
      This didn&apos;t load. Reload to try again.
    </p>
  </>
);

async function load() {
  return { got: await read<EventRequest | null>("/me/event-request"), now: Date.now() };
}

async function Body() {
  const m = await me();
  if (!m.ok) return <Failed title="Host on Orbit" />;
  const { got, now } = await load();
  if (!got.ok) return <Failed title="Host on Orbit" />;
  const r = got.data;
  const view = viewOf(r);

  if (r && view === "checking")
    return (
      <>
        <Title text="Your request" />
        <dl className={styles.rows}>
          {rowsOf(r).map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>
                <Figs text={v} />
              </dd>
            </div>
          ))}
        </dl>
        <p className={home.dim}>Orbit is checking it, usually within a day.</p>
      </>
    );

  const edit = r && view === "changes" ? r : null;
  return (
    <>
      <Title text="Host on Orbit" />
      {edit?.note && (
        <div role="status" className={styles.nudge}>
          <span aria-hidden="true" className={styles.dot} data-dot="warn" data-big />
          <div className={styles.noteText}>
            <p className={styles.note}>{edit.note}</p>
            {edit.decidedAt && (
              <p className={home.dim}>
                <Figs text={noteTime(edit.decidedAt, now)} />
              </p>
            )}
          </div>
        </div>
      )}
      <RequestForm initial={draftOf(edit)} editing={!!edit} />
    </>
  );
}
