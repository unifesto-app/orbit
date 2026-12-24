import type { EventRequest } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../api";
import type { Invite } from "../../../inbox";
import { cardOf, greeting, noteTime, requestLine, viewOf } from "../../../start";
import ui from "../../ui.module.css";
import home from "../[host]/home.module.css";
import { Invites } from "../inbox/invites";
import { Request } from "./request";
import styles from "./start.module.css";

export const metadata: Metadata = { title: "Home" };

// No host yet (WEB24, docs/context/web24-console-no-host.md; NoHost.dc.html, NoHostChecking, NoHostChanges): invites
// waiting, the request to host and what became of it, or Host on Orbit. The account's, not a host's: anyone signed in.
export default function Start() {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

const FAILED = "This didn't load. Reload to try again.";
const Failed = () => (
  <p role="alert" className={home.small}>
    {FAILED}
  </p>
);
const FailedSection = ({ title }: { title: string }) => (
  <section className={styles.section}>
    <h2 className={home.h2}>{title}</h2>
    <Failed />
  </section>
);

// The reads at once, and the moment they were made.
async function load() {
  const [invites, request] = await Promise.all([read<Invite[]>("/me/invites?events=1"), read<EventRequest | null>("/me/event-request")]);
  return { invites, request, now: Date.now() };
}

async function Body() {
  const m = await me();
  if (!m.ok)
    return (
      <div className={styles.stack}>
        <h1 className={ui.h1}>Hi</h1>
        <Failed />
      </div>
    );
  const { invites, request, now } = await load();
  const r = request.ok ? request.data : null;
  const view = viewOf(r);
  const card = cardOf(view);

  return (
    <div className={styles.stack}>
      <h1 className={ui.h1}>{greeting(m.data.name)}</h1>
      {invites.ok ? <Invites invites={invites.data} title="Waiting for you" dismiss open /> : <FailedSection title="Waiting for you" />}
      {!request.ok ? (
        <FailedSection title="Your request" />
      ) : (
        <Request
          card={
            r && card
              ? {
                  ...card,
                  name: r.host.name,
                  line: requestLine(r, now),
                  note: r.note && (view === "changes" || view === "declined") ? { text: r.note, at: r.decidedAt ? noteTime(r.decidedAt, now) : "Orbit" } : null,
                }
              : null
          }
        />
      )}
    </div>
  );
}
