import { type HostEvents, type HostMoney, moneyHeld } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import { eventsView } from "../../../../events";
import { eventAdmin } from "../../../../nav";
import ui from "../../../ui.module.css";
import home from "../home.module.css";
import { hostPage } from "../host-page";
import styles from "./events.module.css";
import { Header, List } from "./list";

// A host's Events, for an event host's Admins (WEB16, docs/context/web16-console-events.md): Upcoming, Drafts and Past.
// Anyone else finds Page not found (an Event lead's and Crew's pages come with WEB21). The header renders at once; the
// tabs and table once both reads are back. Either failing shows Take 19's line with Try again.
export default function EventsPage({ params }: PageProps<"/[host]/events">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Gate params={params} />
      </Suspense>
    </div>
  );
}

// When /me didn't answer the page says so: the API checks the role but not the host's kind, so a venue's Admin would get
// through to the reads.
async function Gate({ params }: Pick<PageProps<"/[host]/events">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  if (!r.ok) return <List host={host} view={null} />;
  if (!(team && eventAdmin(team))) notFound();
  return (
    <Suspense fallback={<Loading host={host} />}>
      <Body host={host} />
    </Suspense>
  );
}

// The reads at once, shaped at the moment they came back; null when the events' or the money's failed.
async function load(host: string) {
  const h = `/hosts/${encodeURIComponent(host)}`;
  const [events, money, page] = await Promise.all([read<HostEvents>(`${h}/events`), read<HostMoney>(`${h}/money`), hostPage(host)]);
  const now = Date.now();
  return events.ok && money.ok ? eventsView(events.data, money.data, now, !!moneyHeld(page.ok ? page.data.ownership : undefined, now)?.payouts) : null;
}

async function Body({ host }: { host: string }) {
  return <List host={host} view={await load(host)} />;
}

// The tabs' outline and five rows, pulsing as Home's skeleton.
const sk = (width: number | string, height: number) => <span className={home.sk} style={{ width, height }} />;

function Loading({ host }: { host: string }) {
  return (
    <>
      <Header host={host} />
      <div aria-busy="true" className={styles.body}>
        <span className={`${home.sk} ${styles.skTabs}`} />
        <div>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className={styles.skRow}>
              {sk(64, 48)}
              <span className={styles.skText}>
                {sk(["44%", "36%", "52%", "40%", "48%"][i], 16)}
                {sk("28%", 12)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
