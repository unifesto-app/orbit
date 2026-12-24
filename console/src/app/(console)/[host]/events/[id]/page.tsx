import type { EventMoney, EventStats, HostMoney, RefundAsk } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { call } from "../../../../../api";
import { eventLink, leadPayout, moneyRows, PAGE_ROLES, payoutLine, repeatsOf, soldBars, tiles, whenLine, whereLines } from "../../../../../event";
import { waiting } from "../../../../../home";
import ui from "../../../../ui.module.css";
import { Figs } from "../../figs";
import home from "../../home.module.css";
import { Waiting } from "../../waiting";
import { CopyLink } from "./copy";
import styles from "./event.module.css";
import { eventOf, gate, guestsOf, withNow } from "./load";

// Overview (Event.dc.html, tab overview): Sold, Sales and In; Sold a day; this event's refund asks to answer; and the
// aside: the picture, When, Where, Link and this event's Money. The reads at once; one failing costs its own part.
// Its lead (LeadEvent.dc.html) reads the event's own statement (GET /events/:id/money), not the host's money or refund
// asks: no Waiting on you, no plan note, no Money link; an Admin asks for the payout.
export default function Overview({ params }: PageProps<"/[host]/events/[id]">) {
  return (
    <Suspense fallback={null}>
      <Body params={params} />
    </Suspense>
  );
}

const Failed = () => (
  <p role="alert" className={ui.secondary}>
    This didn&apos;t load. Reload to try again.
  </p>
);

async function Body({ params }: Pick<PageProps<"/[host]/events/[id]">, "params">) {
  const { host, id } = await params;
  const role = await gate(host, id, PAGE_ROLES.overview);
  if (!role) return null; // the layout says so
  const r = await eventOf(host, id);
  if (!r) notFound();
  if (!r.ok) return null; // the layout says so
  const e = r.data;
  const h = `/hosts/${host}`;
  const lead = role === "lead";
  const {
    got: [stats, money, asks, door, own],
    now,
  } = await withNow(
    Promise.all([
      call<EventStats>("GET", `/events/${id}/stats`),
      lead ? null : call<HostMoney>("GET", `${h}/money`),
      lead ? null : call<RefundAsk[]>("GET", `${h}/refund-requests?event=${id}`),
      e.status === "draft" ? null : guestsOf(host, id),
      lead ? call<EventMoney>("GET", `/events/${id}/money`) : null,
    ]),
  );
  const entry = money?.ok ? money.data.events.find((m) => m.eventId === id) : undefined;
  const sales = lead ? (own?.ok ? own.data.salesPaise : null) : money?.ok ? (entry?.salesPaise ?? 0) : null;
  const figures = tiles(e, stats.ok ? stats.data.types : null, sales, door?.ok ? door.data : null);
  const bars = stats.ok ? soldBars(stats.data.days, now) : null;
  // This event's asks only: no payout row here (readyPaise null).
  const rows = asks?.ok ? waiting(asks.data, { readyPaise: null } as HostMoney, now) : [];
  const sold = stats.ok ? stats.data.types.reduce((n, t) => n + t.sold, 0) : 0;
  const where = whereLines(e);
  const series = repeatsOf(e); // "When · every Friday" (WEB26)
  const picture = e.wide ?? e.poster;
  const published = e.status === "published";

  return (
    <div className={styles.cols}>
      <div className={styles.main}>
        {figures.length > 0 && (
          <div className={styles.tiles}>
            {figures.map((f) => (
              <div key={f.l} className={styles.tile}>
                <span className={styles.big}>
                  <Figs text={f.v} />
                </span>
                <span className={home.small}>
                  <Figs text={f.l} />
                </span>
              </div>
            ))}
          </div>
        )}
        {!stats.ok ? (
          <section className={styles.section}>
            <h2 className={home.h2}>Sold a day</h2>
            <Failed />
          </section>
        ) : (
          bars && (
            <section className={styles.section}>
              <h2 className={home.h2}>Sold a day</h2>
              <div className={styles.card}>
                <svg viewBox="0 0 600 140" preserveAspectRatio="none" role="img" aria-label={bars.label} className={styles.bars}>
                  <path d={bars.path} />
                </svg>
                <div className={home.axis}>
                  <span className="num">{bars.first}</span>
                  {bars.mid && <span className="num">{bars.mid}</span>}
                  {bars.last && <span className="num">{bars.last}</span>}
                </div>
              </div>
            </section>
          )
        )}
        {asks && !asks.ok ? (
          <section className={styles.section}>
            <h2 className={home.h2}>Waiting on you</h2>
            <Failed />
          </section>
        ) : (
          rows.length > 0 && <Waiting host={host} rows={rows} />
        )}
      </div>

      <aside className={styles.aside}>
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
          <img src={picture} alt="" className={styles.pic} />
        ) : (
          <div aria-hidden="true" className={styles.pic} />
        )}
        <div className={styles.fact}>
          <span className={styles.factV}>
            <Figs text={whenLine(e)} />
          </span>
          <span className={home.small}>{series ? `When · ${series[0].toLowerCase()}${series.slice(1)}` : "When"}</span>
        </div>
        {where && (
          <div className={styles.fact}>
            <span className={styles.factV}>{where.v}</span>
            <span className={home.small}>{where.l}</span>
          </div>
        )}
        {published && (
          <>
            <div className={styles.fact}>
              <span className={styles.factV}>{eventLink(e.slug)}</span>
              <span className={home.small}>Link</span>
            </div>
            <CopyLink url={`https://${eventLink(e.slug)}`} />
          </>
        )}
        <section className={styles.money} aria-labelledby="event-money">
          <h2 id="event-money" className={home.h2}>
            Money
          </h2>
          {own ? (
            own.ok ? (
              <Money host={null} m={moneyRows(own.data, null, sold)} line={leadPayout(own.data, e.status, now)} />
            ) : (
              <Failed />
            )
          ) : money?.ok ? (
            <Money host={host} m={moneyRows(entry, money.data.plan, sold)} line={payoutLine(e, money.data, now)} />
          ) : (
            <Failed />
          )}
        </section>
      </aside>
    </div>
  );
}

// `host` null: a lead's, with no Money link.
function Money({ host, m, line }: { host: string | null; m: ReturnType<typeof moneyRows>; line: string }) {
  return (
    <>
      {m.rows.map((x) => (
        <div key={x.label} className={styles.mrow} data-dim={x.dim ? "" : undefined}>
          <span className={styles.mtext}>
            <span>{x.label}</span>
            {x.note && (
              <span className={home.small}>
                <Figs text={x.note} />
              </span>
            )}
          </span>
          <span className={styles.mval}>
            <Figs text={x.value} />
          </span>
        </div>
      ))}
      <div className={styles.earned}>
        <span>Earned</span>
        <span className={`num ${styles.earnedV}`}>{m.earned}</span>
      </div>
      <p className={home.small}>
        <Figs text={line} />
        {host && (
          <>
            {" · "}
            <Link href={`/${host}/money`}>Money</Link>
          </>
        )}
      </p>
    </>
  );
}
