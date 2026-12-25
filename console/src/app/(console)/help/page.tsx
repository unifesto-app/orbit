import type { MySupport } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { CREW, helpApp, LEAD, metaOf } from "../../../help";
import ui from "../../ui.module.css";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { Write } from "./form";
import styles from "./help.module.css";

export const metadata: Metadata = { title: "Help and support" };

// Help and support (WEB23b, docs/context/web23-console-inbox-account.md; Help.dc.html, HelpFirst, HelpCrew): the latest
// thread from the person's app, oldest first, then Write to us. Crew only: who to ask, and no form, as in Orbit Crew.
export default function Help({ searchParams }: PageProps<"/help">) {
  return (
    <div className={`${ui.page} ${styles.page}`}>
      <Suspense fallback={<Head />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const Head = ({ line }: { line?: string }) => (
  <header className={styles.head}>
    <h1 className={ui.h1}>Help and support</h1>
    {line && <p className={home.small}>{line}</p>}
  </header>
);
const Failed = ({ what }: { what: string }) => (
  <p role="alert" className={home.small}>
    {what} didn&apos;t load. Reload to try again.
  </p>
);

// The thread, and the moment it was read.
const load = async (app: string) => ({ support: await read<MySupport>(`/me/support?app=${app}`), now: Date.now() });

async function Body({ searchParams }: Pick<PageProps<"/help">, "searchParams">) {
  const [sp, m] = await Promise.all([searchParams, me()]);
  if (!m.ok)
    return (
      <>
        <Head />
        <Failed what="Help" />
      </>
    );
  const app = helpApp(sp.app, m.data.teams);
  if (!app) return <Head line={CREW} />;
  const { support, now } = await load(app);
  const messages = support.ok ? (support.data.thread?.messages ?? []) : null;

  return (
    <>
      <Head line={LEAD} />
      {messages?.length !== 0 && (
        <section className={styles.section} aria-labelledby="your-messages">
          <h2 id="your-messages" className={home.h2}>
            Your messages
          </h2>
          {messages ? (
            <ul className={styles.thread}>
              {messages.map((x) => (
                <li key={x.id} className={styles.message}>
                  <p className={styles.body}>
                    <Figs text={x.body} />
                  </p>
                  <span className={home.small}>
                    <Figs text={metaOf(x, now)} />
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Failed what="Your messages" />
          )}
        </section>
      )}
      <Write key={app} app={app} />
    </>
  );
}
