import type { InboxPage, Me, NotificationSettings } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../api";
import { helpHref } from "../../../help";
import {
  alwaysSent, APP_LABEL, appOf, appsOf, emailNote, groupsOf, hereLine, type HostApp, type Invite, metaOf, ownerHref, type Pic, pictureOf, pushNote,
} from "../../../inbox";
import ui from "../../ui.module.css";
import { Figs } from "../[host]/figs";
import home from "../[host]/home.module.css";
import styles from "./inbox.module.css";
import { Invites } from "./invites";
import { MarkAll, SeenOnView } from "./read";
import { Switches } from "./switches";

export const metadata: Metadata = { title: "Inbox" };

// The Inbox (WEB23, docs/context/web23-console-inbox-account.md; Inbox.dc.html, CrewInbox, DeskInbox): the apps the
// person's seats use, one at a time under pills when there are several, so the cursor, the count and Mark all read are
// the API's own. Viewing a page marks its unread rows read; their dots stay till the next visit.
export default function Inbox({ searchParams }: PageProps<"/inbox">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={<Title />}>
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const FAILED = "Your inbox didn't load. Reload to try again.";
const Title = ({ children }: { children?: ReactNode }) => (
  <header className={styles.header}>
    <h1 id="inbox-title" tabIndex={-1} className={ui.h1}>
      Inbox
    </h1>
    {children}
  </header>
);
const Failed = () => (
  <p role="alert" className={home.small}>
    {FAILED}
  </p>
);

const qs = (apps: HostApp[], app: HostApp, before?: string) => {
  const p = new URLSearchParams();
  if (apps.length > 1) p.set("app", app);
  if (before) p.set("before", before);
  const s = p.toString();
  return s ? `/inbox?${s}` : "/inbox";
};

// The reads at once, and the moment they were made.
async function load(app: HostApp, cursor?: string) {
  const [inbox, invites, settings] = await Promise.all([
    read<InboxPage>(`/me/inbox?app=${app}${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}`),
    read<Invite[]>("/me/invites?events=1"),
    read<NotificationSettings>("/me/notification-settings"),
  ]);
  return { inbox, invites, settings, now: Date.now() };
}

// When /me didn't answer the page says so, never falls through.
async function Body({ searchParams }: Pick<PageProps<"/inbox">, "searchParams">) {
  const [sp, m] = await Promise.all([searchParams, me()]);
  if (!m.ok)
    return (
      <>
        <Title />
        <Failed />
      </>
    );
  const apps = appsOf(m.data.teams);
  const app = appOf(sp.app, apps);
  const cursor = typeof sp.before === "string" ? sp.before : undefined;
  const { inbox, invites, settings, now } = await load(app, cursor);
  const unseen = inbox.ok ? inbox.data.items.filter((i) => !i.read).map((i) => i.id) : [];

  return (
    <>
      <div className={styles.top}>
        <Title>{inbox.ok && inbox.data.unread > 0 && <MarkAll app={app} />}</Title>
        {apps.length > 1 && (
          <nav aria-label="Apps" className={styles.apps}>
            {apps.map((a) => (
              <Link key={a} href={qs(apps, a)} aria-current={a === app ? "page" : undefined} className={styles.app}>
                {APP_LABEL[a]}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <div className={home.body}>
        <div className={home.main}>
          {invites.ok ? (
            <Invites invites={invites.data} />
          ) : (
            <section className={styles.section}>
              <h2 className={`${home.h2} ${styles.h2}`}>Invites</h2>
              <Failed />
            </section>
          )}

          {!inbox.ok ? (
            <section className={styles.section}>
              <h2 className={`${home.h2} ${styles.h2}`}>Messages</h2>
              <Failed />
            </section>
          ) : inbox.data.items.length === 0 ? (
            <section className={styles.section}>
              {cursor ? <p className={home.small}>No older messages.</p> : <h2 className={home.h2}>Nothing yet</h2>}
              {cursor && <Pages apps={apps} app={app} cursor={cursor} next={null} />}
            </section>
          ) : (
            <section className={styles.section}>
              {groupsOf(inbox.data.items, now).map((g) => (
                <div key={g.day} className={styles.group}>
                  <h2 className={`${home.h2} ${styles.day}`}>{g.day}</h2>
                  <ul className={styles.rows}>
                    {g.rows.map((r) => (
                      <li key={r.id} className={styles.row}>
                        <span className={styles.dot} data-unread={!r.read || undefined} role={r.read ? undefined : "img"} aria-label={r.read ? undefined : "Unread"} />
                        <Picture pic={pictureOf(r)} />
                        <span className={styles.text}>
                          <span className={styles.line} data-unread={!r.read || undefined}>
                            <RowText text={r.text} href={helpHref(r.opens, app, m.data.teams) ?? ownerHref(r, m.data.teams)} />
                          </span>
                          <span className={home.small}>
                            <Figs text={metaOf(r, now)} />
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              <Pages apps={apps} app={app} cursor={cursor} next={inbox.data.next} />
            </section>
          )}
        </div>

        <aside className={home.aside}>
          {settings.ok ? (
            <Switches
              on={{ "push.yourHosts": settings.data.switches["push.yourHosts"], "email.yourHosts": settings.data.switches["email.yourHosts"], quiet: settings.data.quiet }}
              pushNote={pushNote(apps, settings.data.push)}
              emailNote={emailNote(m.data.email)}
              here={hereLine(app, m.data.teams)}
            />
          ) : (
            <section className={styles.section}>
              <h2 className={`${home.h2} ${styles.h2}`}>Your hosts</h2>
              <Failed />
            </section>
          )}
          <Always teams={m.data.teams} />
        </aside>
      </div>
      <SeenOnView app={app} ids={unseen} />
    </>
  );
}

// The rows that go somewhere: support's reply, to its thread in Help, and a change of a host's owner, to its Team.
const RowText = ({ text, href }: { text: string; href: string | null }) =>
  href ? (
    <Link href={href} className={styles.reply}>
      <Figs text={text} />
    </Link>
  ) : (
    <Figs text={text} />
  );

function Picture({ pic }: { pic: Pic }) {
  return (
    <span aria-hidden="true" className={styles.pic}>
      {pic.kind === "poster" ? (
        // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
        <img src={pic.src} alt="" className={styles.poster} />
      ) : pic.kind === "logo" ? (
        // eslint-disable-next-line @next/next/no-img-element -- as above
        <img src={pic.src} alt="" className={styles.logo} />
      ) : pic.kind === "letter" ? (
        <span className={styles.letter}>{pic.letter}</span>
      ) : (
        <span className={styles.orb} />
      )}
    </span>
  );
}

function Pages({ apps, app, cursor, next }: { apps: HostApp[]; app: HostApp; cursor?: string; next: string | null }) {
  if (!cursor && !next) return null;
  return (
    <div className={styles.pages}>
      {cursor && (
        <Link href={qs(apps, app)} className={`${home.glass} ${home.tall}`}>
          Newest
        </Link>
      )}
      {next && (
        <Link href={qs(apps, app, next)} className={`${home.glass} ${home.tall}`}>
          Older
        </Link>
      )}
    </div>
  );
}

const Always = ({ teams }: { teams: Me["teams"] }) => (
  <section className={styles.section}>
    <h2 className={`${home.h2} ${styles.h2}`}>Always sent</h2>
    <ul className={styles.always}>
      {alwaysSent(teams).map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  </section>
);
