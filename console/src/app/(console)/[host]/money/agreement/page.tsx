import type { HostAgreement } from "@orbit/contract";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me, read } from "../../../../../api";
import { agreementRows, agreementView, shownVersion, signedLine } from "../../../../../money";
import { eventAdmin } from "../../../../../nav";
import ui from "../../../../ui.module.css";
import { Figs } from "../../figs";
import home from "../../home.module.css";
import styles from "../money.module.css";
import { signedPaper } from "./paper";
import { Opened, Sign } from "./sign";

// The host agreement (WEB20; Agreement.dc.html, Takes 17 and 19): the paper, and beside it signing (the owner), waiting
// (another Admin) or the signed copy. The Money page's gate: an event host's Admins only.
export default function AgreementPage({ params }: PageProps<"/[host]/money/agreement">) {
  return (
    <div className={ui.page}>
      <Suspense fallback={null}>
        <Gate params={params} />
      </Suspense>
    </div>
  );
}

// The API's own words for a 409 (cantFill, ownerLeaving, tryAgain); else the reload line.
const Failed = ({ said }: { said?: string }) => (
  <p role="alert" className={ui.secondary}>
    {said ?? "The agreement didn’t load. Reload to try again."}
  </p>
);

async function Gate({ params }: Pick<PageProps<"/[host]/money/agreement">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  if (r.ok && !(team && eventAdmin(team))) notFound();
  if (!team)
    return (
      <>
        <Header host={host} version={null} />
        <Failed />
      </>
    );
  return (
    <Suspense fallback={<Header host={host} version={null} />}>
      <Body host={host} name={team.name} />
    </Suspense>
  );
}

function Header({ host, version }: { host: string; version: number | null }) {
  return (
    <header className={styles.agHead}>
      <Link href={`/${host}/money`} aria-label="Back to Money" className={`${home.btn} ${styles.back}`}>
        <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M10 3.5L5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
      <h1 className={ui.h1}>Host agreement</h1>
      {version !== null && (
        <span className={ui.secondary}>
          <span>
            Version <span className="num">{version}</span>
          </span>
        </span>
      )}
    </header>
  );
}

async function Body({ host, name }: { host: string; name: string }) {
  const r = await read<HostAgreement>(`/hosts/${encodeURIComponent(host)}/agreement`);
  if (!r.ok)
    return (
      <>
        <Header host={host} version={null} />
        <Failed said={r.status === 409 ? r.error.message : undefined} />
      </>
    );
  const ag = r.data;
  const view = agreementView(ag);
  const got = !ag.paper && ag.owner && ag.signed ? await signedPaper(host) : null;
  const mine = got && !got.failed ? got.paper : null;
  const body = ag.paper?.body ?? mine?.body ?? null;
  const line = body ? "" : signedLine(ag);
  const rows = agreementRows(ag, name, mine?.typedName ?? null);

  return (
    <>
      <Header host={host} version={shownVersion(ag)} />
      <div className={styles.agBody}>
        {(body || line) && <article className={styles.paper}>{body ?? <Figs text={line} />}</article>}
        <aside className={styles.agAside}>
          {view === "waiting" && (
            <div role="status" className={styles.block}>
              <span aria-hidden="true" className={`${styles.amber} ${styles.amberTop}`} />
              <div className={styles.blockText}>
                <p className={styles.blockTitle}>{ag.owner ? "Sign Orbit’s host agreement" : `The owner signs it, as ${name}’s owner`}</p>
                <p className={ui.secondary}>{ag.owner ? "Payouts wait till you do." : "Payouts wait till then."}</p>
              </div>
            </div>
          )}
          {view === "sign" && <h2 className={`${home.h2} ${styles.signHead}`}>Sign</h2>}
          {rows.length > 0 && (
            <div>
              {rows.map(([k, v]) => (
                <div key={k} className={styles.kv}>
                  <span className={ui.secondary}>{k}</span>
                  <span className={styles.kvValue}>
                    <Figs text={v} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {view === "sign" && ag.paper && <Sign host={host} paperId={ag.paper.id} />}
          {view === "signed" && (
            <>
              <Opened />
              <div className={styles.links}>
                {mine && (
                  <a href={`/${host}/money/agreement/pdf`} target="_blank" rel="noopener" className={`${home.btn} ${home.tall}`}>
                    Signed copy, PDF
                  </a>
                )}
                <Link href={`/${host}/money`} className={`${home.glass} ${home.tall}`}>
                  Back to Money
                </Link>
              </div>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
