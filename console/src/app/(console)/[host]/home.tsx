import { type EventRow, type EventTeam, type HostEvents, type HostMoney, type HostStats, moneyHeld, type RefundAsk, type TeamEvent } from "@orbit/contract";
import Link from "next/link";
import { call, read } from "../../../api";
import { bookHours, comingUp, count, sales, soldPct, tonight, tonightSold, tonightWhen, waiting } from "../../../home";
import ui from "../../ui.module.css";
import { Figs } from "./figs";
import styles from "./home.module.css";
import { hostPage } from "./host-page";
import { Hours } from "./hours";
import { Sales } from "./sales";
import { Waiting } from "./waiting";

// An event host's Home, for its Admins (WEB15, docs/context/web15-console-home.md): Tonight, Waiting on you and Sales,
// then Coming up and Your page. Every read is Admin-only; any of the host's five failing shows one line instead.

// The host's five reads at once, and the moment they came back: Tonight and Waiting on you go by it.
async function load(host: string) {
  const h = `/hosts/${encodeURIComponent(host)}`;
  const [stats, events, asks, money, page] = await Promise.all([
    read<HostStats>(`${h}/stats`),
    read<HostEvents>(`${h}/events`),
    read<RefundAsk[]>(`${h}/refund-requests`),
    read<HostMoney>(`${h}/money`),
    hostPage(host),
  ]);
  if (!stats.ok || !events.ok || !asks.ok || !money.ok || !page.ok) return null;
  return { stats: stats.data, events: events.data, asks: asks.data, money: money.data, page: page.data, now: Date.now() };
}

export async function Home({ host }: { host: string }) {
  const got = await load(host);
  if (!got)
    return (
      <p role="alert" className={ui.secondary}>
        Home didn&apos;t load. Reload to try again.
      </p>
    );
  const { stats, events, asks, money, page, now } = got;
  const groups = tonight([...events.upcoming, ...events.past], now);
  const tonightIds = new Set(groups.flatMap((g) => g.events.map((e) => e.id)));
  const coming = comingUp(events.drafts, events.upcoming, tonightIds, now);
  // No payout to ask for while an Admin asks Orbit to be the owner (EVENT27): the line over Home says so.
  const rows = waiting(asks, moneyHeld(page.ownership, now)?.payouts ? { ...money, readyPaise: 0 } : money, now);
  const earned = new Map(money.events.map((e) => [e.eventId, e.earningsPaise]));
  const { followers, newFollowers } = stats;
  const slug = page.slug;
  const hours = bookHours(stats.hours);

  return (
    <div className={styles.body}>
      <div className={styles.main}>
        {groups.map((g) => (
          <section key={g.word} className={styles.section}>
            <h2 className={styles.h2}>{g.word}</h2>
            <div className={styles.cards}>
              {g.events.map((e) => (
                <Tonight key={e.id} host={host} e={e} earningsPaise={earned.get(e.id) ?? 0} now={now} />
              ))}
            </div>
          </section>
        ))}
        {rows.length > 0 && <Waiting host={host} rows={rows} />}
        <Sales week={sales(stats, "week")} month={sales(stats, "month")} />
        {hours && <Hours v={hours} />}
      </div>
      <aside className={styles.aside}>
        {coming.length > 0 && (
          <section className={styles.list}>
            <ComingHead host={host} />
            {coming.map((c) => (
              <Link key={c.id} href={`/${host}/events/${c.id}${c.draft ? "/edit" : ""}`} className={styles.coming}>
                <span className={styles.rowTitle}>{c.title}</span>
                <span className={styles.small}>
                  <Figs text={c.line} />
                </span>
                <span aria-hidden="true" className={styles.thin}>
                  <span style={{ width: `${c.pct}%` }} />
                </span>
              </Link>
            ))}
          </section>
        )}
        <section className={styles.yours}>
          <h2 className={styles.h2}>Your page</h2>
          <div className={styles.figureTop}>
            <span className={`num ${styles.follow}`}>{count(followers)}</span>
            {newFollowers > 0 && <span className={`num ${styles.pill}`}>+{count(newFollowers)}</span>}
          </div>
          <span className={styles.small}>
            {newFollowers > 0 ? <Figs text={`Followers · ${count(newFollowers)} new this week`} /> : "Followers"}
          </span>
          <a href={`https://heyorbit.in/h/${slug}`} target="_blank" rel="noopener noreferrer" className={`${styles.glass} ${styles.pageLink}`}>
            heyorbit.in/h/{slug}
            <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 11 11 5M6 5h5v5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </section>
      </aside>
    </div>
  );
}

// One event under Tonight: its picture, venue and crew come from its own reads, left out if those fail.
async function Tonight({ host, e, earningsPaise, now }: { host: string; e: EventRow & { startsAt: string }; earningsPaise: number; now: number }) {
  const id = encodeURIComponent(e.id);
  const [full, team] = await Promise.all([call<TeamEvent>("GET", `/events/${id}`), call<EventTeam>("GET", `/events/${id}/team`)]);
  const pic = full.ok ? (full.data.wide ?? full.data.poster) : null;
  const where = full.ok ? (full.data.place?.venue ?? (full.data.online ? "Online" : null)) : null;
  const crew = team.ok ? team.data.members.filter((m) => m.role === "crew").length : 0;
  const { sold, rest } = tonightSold(e, earningsPaise, crew);
  const pct = soldPct(e);
  return (
    <div className={styles.tn}>
      {pic ? (
        // eslint-disable-next-line @next/next/no-img-element -- the API's /media link, already sized; no image loader here
        <img src={pic} alt="" className={styles.pic} />
      ) : (
        <div aria-hidden="true" className={styles.pic} />
      )}
      <div className={styles.head}>
        <h3 className={styles.h3}>{e.title}</h3>
        <p className={styles.dim}>
          <Figs text={[tonightWhen(e.startsAt, now), where].filter(Boolean).join(" · ")} />
        </p>
      </div>
      <div className={styles.sold}>
        {pct !== null && (
          <span aria-hidden="true" className={styles.bar}>
            <span style={{ width: `${pct}%` }} />
          </span>
        )}
        <p>
          <strong>
            <Figs text={sold} />
          </strong>
          {rest && (
            <span className={styles.dim}>
              {" · "}
              <Figs text={rest} />
            </span>
          )}
        </p>
      </div>
      <div className={styles.acts}>
        <Link href={`/${host}/events/${e.id}/messages`} className={`${styles.glass} ${styles.tall}`}>
          Announce
        </Link>
      </div>
    </div>
  );
}

// Coming up's title, with the board's All events beside it.
const ComingHead = ({ host }: { host: string }) => (
  <div className={`${styles.listHead} ${styles.headRow}`}>
    <h2 className={styles.h2}>Coming up</h2>
    <Link href={`/${host}/events`} className={styles.small}>
      All events
    </Link>
  </div>
);

// Take 18: the titles at once, soft blocks where the API's answers go.
const sk = (width: number | string, height: number, round?: boolean) => (
  <span className={`${styles.sk} ${round ? styles.skRound : ""}`} style={{ width, height }} />
);
const skRows = [
  ["62%", "44%"],
  ["48%", "36%"],
  ["56%", "40%"],
];

export function HomeLoading({ host }: { host: string }) {
  return (
    <div className={styles.body}>
      <div className={styles.main}>
        <section aria-busy="true" className={styles.section}>
          <h2 className={styles.h2}>Tonight</h2>
          <div className={styles.tn}>
            <span className={`${styles.sk} ${styles.pic}`} />
            <div className={styles.head} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {sk(200, 24)}
              {sk(280, 14)}
            </div>
            <div className={styles.sold}>
              {sk("100%", 6)}
              {sk(240, 14)}
            </div>
            <div className={styles.acts}>{sk(96, 40, true)}</div>
          </div>
        </section>
        <section aria-busy="true" className={styles.list}>
          <h2 className={`${styles.h2} ${styles.listHead}`}>Waiting on you</h2>
          {skRows.map(([a, b]) => (
            <div key={a} className={styles.row}>
              <span className={styles.rowText} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {sk(a, 16)}
                {sk(b, 12)}
              </span>
              {sk(88, 36, true)}
            </div>
          ))}
        </section>
        <section aria-busy="true" className={styles.section}>
          <h2 className={styles.h2}>Sales</h2>
          <div className={styles.figure} style={{ gap: 12 }}>
            {sk(180, 44)}
            {sk(220, 14)}
          </div>
          <span className={`${styles.sk} ${styles.skCard}`} />
        </section>
      </div>
      <aside className={styles.aside}>
        <section aria-busy="true" className={styles.list}>
          <ComingHead host={host} />
          {skRows.map(([a, b]) => (
            <div key={a} className={styles.coming} style={{ gap: 8, padding: "12px 0" }}>
              {sk(a, 16)}
              {sk(b, 12)}
              {sk("100%", 4)}
            </div>
          ))}
        </section>
        <section aria-busy="true" className={styles.yours}>
          <h2 className={styles.h2}>Your page</h2>
          <div className={styles.figure} style={{ gap: 10 }}>
            {sk(96, 32)}
            {sk(160, 12)}
          </div>
        </section>
      </aside>
    </div>
  );
}
