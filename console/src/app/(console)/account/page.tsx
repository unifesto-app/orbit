import type { Security } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { type Deletion, deletesOn, hostNotes, hostRows, waysOf } from "../../../account";
import { me, read } from "../../../api";
import { initials } from "../../../nav";
import ui from "../../ui.module.css";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import { SignOut } from "../sign-out";
import styles from "./account.module.css";
import { Deleting } from "./delete";
import { Hosts } from "./hosts";

export const metadata: Metadata = { title: "Account" };

// The account's page (WEB23, docs/context/web23-console-inbox-account.md; Account.dc.html, AccountDelete.dc.html): the
// head, Ways in, Your hosts with Leave, This account, and Delete your account? in place.
export default function Account() {
  return (
    <div className={ui.page}>
      <h1 className={ui.h1}>Account</h1>
      <Suspense fallback={null}>
        <Body />
      </Suspense>
    </div>
  );
}

const FAILED = "Your account didn't load. Reload to try again.";
const Failed = () => (
  <p role="alert" className={home.small}>
    {FAILED}
  </p>
);

// The reads at once; the day a deletion asked now would run.
async function load() {
  const [sec, del] = await Promise.all([read<Security>("/me/security"), read<Deletion>("/me/deletion")]);
  return { sec, del, day: deletesOn(Date.now()) };
}

// When /me didn't answer the page says so, never falls through; Sign out still shows.
async function Body() {
  const m = await me();
  if (!m.ok)
    return (
      <>
        <Failed />
        <section className={styles.aside}>
          <h2 className={`${home.h2} ${styles.h2}`}>This account</h2>
          <SignOut className={`${home.btn} ${home.glass} ${home.tall} ${styles.start}`} />
          <span className={home.small}>Signs out of the Console on this browser.</span>
        </section>
      </>
    );
  const { sec, del, day } = await load();
  const a = m.data;
  const ways = sec.ok ? waysOf(sec.data) : [];

  return (
    <Deleting
      deletion={del.ok ? del.data : null}
      day={day}
      fresh={sec.ok && sec.data.fresh}
      held={sec.ok && !!sec.data.heldUntil}
      ways={sec.ok ? { phone: sec.data.phone, email: sec.data.email } : null}
      turnstile={process.env.TURNSTILE_SITE_KEY}
      main={
        <>
          <div className={styles.head}>
            <span aria-hidden="true" className={styles.avatar}>
              {initials(a.name)}
            </span>
            <span className={styles.text}>
              <span className={styles.me}>{a.name}</span>
              <span className={home.small}>One account for every Orbit app</span>
            </span>
          </div>

          <section className={styles.section}>
            <h2 className={`${home.h2} ${styles.h2}`}>Ways in</h2>
            {sec.ok ? (
              <>
                <dl>
                  {ways.map((w) => (
                    <div key={w.label} className={styles.way}>
                      <dt>{w.label}</dt>
                      <dd className={styles.value}>
                        <Figs text={w.value} />
                      </dd>
                    </div>
                  ))}
                </dl>
                <span className={`${home.small} ${styles.note}`}>Change these in the Orbit app, under Account, Sign-in and security.</span>
              </>
            ) : (
              <Failed />
            )}
          </section>

          <Hosts rows={hostRows(a.teams)} notes={hostNotes(a.teams)} />
        </>
      }
    />
  );
}
