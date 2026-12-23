import { type HostClosing, type HostPage, type HostStats, HOST_STATUS_WORDS } from "@orbit/contract";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me, read } from "../../../../api";
import { count } from "../../../../home";
import { editable, followersLine, movesOf } from "../../../../hostpage";
import { anyAdmin } from "../../../../nav";
import ui from "../../../ui.module.css";
import { Figs } from "../figs";
import home from "../home.module.css";
import { HostForm } from "./form";
import styles from "./page.module.css";
import { Pictures } from "./pictures";
import { Status } from "./status";

// A host's own page settings (WEB22, docs/context/web22-console-host-page.md; HostPage.dc.html, Take 8): pictures, the
// fields, who can find it, followers, status and the owner's moves. Any host's Admins; anyone else finds Page not found.
export default function HostPageSettings({ params }: PageProps<"/[host]/page-settings">) {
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
    <h1 className={ui.h1}>Host page</h1>
  </header>
);
const Failed = () => (
  <>
    <Title />
    <p role="alert" className={ui.secondary}>
      Your host page didn&apos;t load. Reload to try again.
    </p>
  </>
);

// When /me didn't answer the page says so, never falls through.
async function Gate({ params }: Pick<PageProps<"/[host]/page-settings">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  if (r.ok && !(team && anyAdmin(team))) notFound();
  if (!team) return <Failed />;
  return (
    <Suspense fallback={<Title />}>
      <Body host={host} owner={team.owner} />
    </Suspense>
  );
}

// The reads at once; what stands in the way of pausing is the owner's alone to read.
async function load(host: string, owner: boolean) {
  const h = `/hosts/${encodeURIComponent(host)}`;
  const [page, stats, closing] = await Promise.all([
    read<HostPage>(h),
    read<HostStats>(`${h}/stats`),
    owner ? read<HostClosing>(`${h}/closing`) : null,
  ]);
  if (!page.ok || !stats.ok || (closing && !closing.ok)) return null;
  return { h: page.data, stats: stats.data, busy: closing?.ok ? closing.data.busy : false };
}

async function Body({ host, owner }: { host: string; owner: boolean }) {
  const got = await load(host, owner);
  if (!got) return <Failed />;
  const { h, stats, busy } = got;
  const { moves, line } = movesOf(h.status, h.owner, busy);

  return (
    <HostForm
      // A re-read host (an upload, another Admin's edit) starts the draft again rather than reverting it.
      key={JSON.stringify([h.name, h.slug, h.about, h.kind, h.city, h.website, h.visibility, h.status])}
      host={host}
      h={h}
      pictures={<Pictures host={host} name={h.name} logo={h.logo} banner={h.banner} off={!editable(h.status)} />}
      aside={
        <aside className={home.aside}>
          <section className={styles.followers}>
            <span className={`num ${home.follow}`}>{count(stats.followers)}</span>
            <span className={home.small}>
              <Figs text={followersLine(stats)} />
            </span>
          </section>
          <Status host={host} name={h.name} word={HOST_STATUS_WORDS[h.status]} reason={h.status === "suspended" ? h.suspendReason : null} verified={h.verified} moves={moves} line={line} />
        </aside>
      }
    />
  );
}
