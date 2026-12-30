import { type HostAgreement, type HostMoney, type HostStats, moneyHeld } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import {
  accountLine, accountRow, type AgreementRead, blocks, byEvent, EVENTS_SHOWN, hero, olderWords, PAYOUTS_SHOWN, payouts, plans, split, statement, type Swatch, weekly,
} from "../../../../money";
import { eventAdmin } from "../../../../nav";
import ui from "../../../ui.module.css";
import { Bars } from "../bars";
import { Figs } from "../figs";
import home from "../home.module.css";
import { hostPage } from "../host-page";
import { Ask } from "./ask";
import { Bank, OpenBank } from "./bank";
import styles from "./money.module.css";
import { Hide } from "./hide";
import { Older } from "./older";
import { Plan } from "./plan";

// A host's Money (WEB20, docs/context/web20-console-money.md; Money.dc.html, Takes 6 and 12): what's ready, what stops an
// ask, where the money is, by event and by payout, the statement, the bank account and the fee plan. An event host's
// Admins only; anyone else finds Page not found (a venue's Money has no take).
export default function MoneyPage({ params }: PageProps<"/[host]/money">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Gate params={params} />
      </Suspense>
    </div>
  );
}

const Title = () => (
  <header className={styles.header}>
    <h1 className={ui.h1}>Money</h1>
    <Hide />
  </header>
);
const Failed = () => (
  <p role="alert" className={ui.secondary}>
    Money didn&apos;t load. Reload to try again.
  </p>
);

// When /me didn't answer the page says so: the API checks the role but not the host's kind.
async function Gate({ params }: Pick<PageProps<"/[host]/money">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  if (r.ok && !(team && eventAdmin(team))) notFound();
  return (
    <>
      <Title />
      {team ? (
        <Suspense fallback={null}>
          <Body host={host} name={team.name} owner={team.owner} />
        </Suspense>
      ) : (
        <Failed />
      )}
    </>
  );
}

// The reads at once, and the moment they came back. The host's name comes from /me, already read. The agreement
// read's 409 (it can't be filled in, the owner is leaving, it changed) is a block with the API's words, not a failure; the
// host's own only says what a change of its owner holds, so without it nothing is said.
async function load(host: string, owner: boolean) {
  const h = `/hosts/${encodeURIComponent(host)}`;
  const [money, stats, agreement, page] = await Promise.all([read<HostMoney>(`${h}/money`), read<HostStats>(`${h}/stats`), read<HostAgreement>(`${h}/agreement`), hostPage(host)]);
  if (!money.ok || !stats.ok || !(agreement.ok || agreement.status === 409)) return null;
  const ag: AgreementRead = agreement.ok ? agreement.data : { stuck: agreement.error.message, owner };
  const now = Date.now();
  return { m: money.data, stats: stats.data, ag, held: moneyHeld(page.ok ? page.data.ownership : undefined, now), now };
}

const swClass: Record<Swatch, string> = { bank: styles.bank, asked: styles.asked, ready: styles.ready, later: styles.later, owe: styles.owe };
const Sw = ({ sw, bar }: { sw: Swatch | null; bar?: number }) =>
  sw ? (
    <span aria-hidden="true" className={`${bar === undefined ? styles.sw : styles.part} ${swClass[sw]}`} style={bar === undefined ? undefined : { flexGrow: bar }} />
  ) : (
    <span aria-hidden="true" className={styles.swNone} />
  );

async function Body({ host, name, owner }: { host: string; name: string; owner: boolean }) {
  const got = await load(host, owner);
  if (!got) return <Failed />;
  const { m, stats, ag, held, now } = got;
  const stops = blocks(m, ag, host, held);
  const top = hero(m, stops.length > 0, now);
  const where = split(m);
  const events = byEvent(m, now);
  const paid = payouts(m, now);
  const week = weekly(stats);
  const acct = accountRow(m.account);

  return (
    <div className={home.body}>
      <div className={home.main}>
        <div className={styles.top}>
          <Ask host={host} hero={top} />
          {stops.map((b) => (
            <div key={b.title} role="status" className={styles.block}>
              <span aria-hidden="true" className={styles.amber} />
              <div className={styles.blockText}>
                <p className={styles.blockTitle}>{b.title}</p>
                {b.line && (
                  <p className={ui.secondary}>
                    <Figs text={b.line} />
                  </p>
                )}
              </div>
              {b.act &&
                ("href" in b.act ? (
                  <Link href={b.act.href} className={`${home.glass} ${home.tall}`}>
                    {b.act.label}
                  </Link>
                ) : (
                  <OpenBank label={b.act.label} />
                ))}
            </div>
          ))}
        </div>

        <section className={home.section}>
          <h2 className={home.h2}>Where your money is</h2>
          <div className={home.card}>
            <div className={styles.figure}>
              <span className={`num ${styles.mid}`}><Figs text={where.earnings} big /></span>
              <span className={home.small}>Your earnings since {name} joined</span>
            </div>
            {where.parts.length > 0 && (
              <>
                {/* What's owed has no bar: it's not money the host has. */}
                {where.parts.some((p) => p.key !== "owe") && (
                  <div role="img" aria-labelledby="money-parts" className={styles.bar}>
                    <span id="money-parts" className="said">
                      <Figs text={where.label} />
                    </span>
                    {where.parts
                      .filter((p) => p.key !== "owe")
                      .map((p) => (
                        <Sw key={p.key} sw={p.key} bar={p.paise} />
                      ))}
                  </div>
                )}
                <div className={styles.legend}>
                  {where.parts.map((p) => (
                    <span key={p.key} className={styles.key}>
                      <Sw sw={p.key} />
                      <span className={styles.keyText}>
                        <span className={`num ${styles.strong}`}><Figs text={p.amount} /></span>
                        <span className={home.small}>{p.label}</span>
                      </span>
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>

        {events.length > 0 && (
          <section className={home.list}>
            <h2 className={`${home.h2} ${home.listHead}`}>By event</h2>
            <Older shown={EVENTS_SHOWN} more={olderWords(events.slice(EVENTS_SHOWN))}>
              {events.map((e) => (
                <div key={e.id} className={styles.evRow}>
                  <span className={styles.evName}>
                    <span className={styles.title}>{e.title}</span>
                    {e.when && (
                      <span className={home.small}>
                        <Figs text={e.when} />
                      </span>
                    )}
                  </span>
                  <span className={`num ${styles.earned}`}><Figs text={e.earned} /></span>
                  <span className={styles.state}>
                    <Sw sw={e.sw} />
                    <span>
                      <Figs text={e.state} />
                    </span>
                  </span>
                </div>
              ))}
            </Older>
          </section>
        )}

        {week && (
          <section className={home.section}>
            <h2 className={home.h2}>Earned a week</h2>
            <div className={home.card}>
              <Bars box="0 0 600 150" label={week.label} rest={week.bars} lit={week.lit} at={week.at} />
              <div className={home.axis}>
                <span>
                  <Figs text={week.first} />
                </span>
                <span>
                  <Figs text={week.mid} />
                </span>
                <span>This week</span>
              </div>
            </div>
          </section>
        )}

        {paid.length > 0 && (
          <section className={home.list}>
            <h2 className={`${home.h2} ${home.listHead}`}>Payouts</h2>
            <Older shown={PAYOUTS_SHOWN} more={olderWords(paid.slice(PAYOUTS_SHOWN), false)}>
              {paid.map((p) => (
                <div key={p.id} className={styles.payout}>
                  <Sw sw={p.sw} />
                  <span className={styles.payoutText}>
                    <span className={`num ${styles.title}`}><Figs text={p.amount} /></span>
                    <span className={home.small}>{p.from}</span>
                  </span>
                  <span className={styles.payoutState}>
                    <span>
                      <Figs text={p.state} />
                    </span>
                    {p.sub && (
                      <span className={home.small}>
                        <Figs text={p.sub} />
                      </span>
                    )}
                  </span>
                </div>
              ))}
            </Older>
          </section>
        )}
      </div>

      <aside className={home.aside}>
        <section className={home.list}>
          <h2 className={`${home.h2} ${home.listHead}`}>How it adds up</h2>
          {statement(m).map((l) => (
            <div key={l.label} className={styles.line} data-minus={l.minus ? "" : undefined} data-total={l.total ? "" : undefined}>
              <span className={styles.lineText}>
                <span>{l.label}</span>
                {l.note && (
                  <span className={home.small}>
                    <Figs text={l.note} />
                  </span>
                )}
              </span>
              <span className={`num ${styles.amount}`}><Figs text={l.value} /></span>
            </div>
          ))}
        </section>
        <Bank host={host} line={acct.line} state={acct.state} act={acct.act} replacing={m.account ? accountLine(m.account) : null} held={held?.line ?? null} />
        <Plan host={host} plans={plans(m.plan)} />
      </aside>
    </div>
  );
}
