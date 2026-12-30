import type { AskAdmin, ContentAdmin } from "@orbit/contract";
import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { read } from "../../../api";
import { Alert, Badge, Container, ListTable, LoadingSections, PageHeader, ui } from "../../ui";
import { AdsEditor, AsksEditor, AskSwitch, FeaturedEditor, HelpEditor, KnowledgeEditor, PromotedEditor } from "./editors";
import styles from "./content.module.css";
import { InterestsEditor } from "./interests";

// App content (owner, 19 Nov 2026: "build CMS for Orbit App in galaxy web"; API: /galaxy/app-content), for holders of
// Platform: the words Orbit itself writes in the app, each list saved whole (contract/src/content.ts). Hosts' events
// and pages are theirs and never edited here.
export const metadata: Metadata = { title: "App content" };

export default function AppContentPage() {
  return (
    <div className={`${ui.page} ${styles.page}`}>
      <PageHeader title="App content" />
      <Suspense fallback={<LoadingSections sections={["text", "text", "text", "text", "text", "text", "text"]} />}>
        <Load />
      </Suspense>
    </div>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function LastSaved({ s }: { s: ContentAdmin["saved"][keyof ContentAdmin["saved"]] }) {
  return (
    <p className={styles.saved}>
      {s ? (
        <>
          Last saved <span className="num">{when(s.at)}</span>
          {s.by ? ` by ${s.by}` : ""}.
        </>
      ) : (
        "Never saved: the app shows what’s below, as it did before App content."
      )}
    </p>
  );
}

async function Load() {
  const r = await read<ContentAdmin>("/galaxy/app-content");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const { content, saved } = r.data;
  // The server's clock, once per request after the signed-in read, so the ad badges agree when the page comes alive.
  const now = new Date().getTime();
  return (
    <>
      <Container side title="Featured" count={content.featured.length}>
        <LastSaved s={saved.featured} />
        <p>The carousel shows six in all and fills the rest itself.</p>
        <FeaturedEditor initial={content.featured} at={saved.featured?.at ?? null} now={now} />
      </Container>

      <Container side title="Promoted" count={content.promoted.length}>
        <LastSaved s={saved.promoted} />
        <p>The carousel and Home’s banner need a 4:3 poster.</p>
        <PromotedEditor initial={content.promoted} at={saved.promoted?.at ?? null} now={now} />
      </Container>

      <Container side title="Ad strips" count={content.ads.length}>
        <LastSaved s={saved.ads} />
        <p>Home shows the first two live ads; Search and Account show one each.</p>
        <AdsEditor initial={content.ads} at={saved.ads?.at ?? null} now={now} />
      </Container>

      <Container side title="Ask Orbit" count={content.asks.length}>
        <AskPanel>
          <LastSaved s={saved.asks} />
          <AsksEditor initial={content.asks} at={saved.asks?.at ?? null} />
        </AskPanel>
      </Container>

      <Container side title="Knowledge for Ask Orbit" count={content.knowledge.length}>
        <LastSaved s={saved.knowledge} />
        <p>Anyone can get these words back by asking Orbit, so nothing internal.</p>
        <KnowledgeEditor initial={content.knowledge} at={saved.knowledge?.at ?? null} />
      </Container>

      <Container side title="Interests" count={content.interests.length}>
        <LastSaved s={saved.interests} />
        <p>Hiding one keeps it for people who already picked it.</p>
        <InterestsEditor initial={content.interests} at={saved.interests?.at ?? null} />
      </Container>

      <Container side title="Help answers" count={content.help.length}>
        <LastSaved s={saved.help} />
        <HelpEditor initial={content.help} at={saved.help?.at ?? null} />
      </Container>
    </>
  );
}

const STATUS: Record<AskAdmin["log"][number]["status"], [string, "success" | "neutral" | "error"]> = {
  ok: ["Answered", "success"],
  refused: ["Refused", "neutral"],
  error: ["Failed", "error"],
};
const dollars = (n: number) => n.toFixed(n < 1 ? 4 : 2);

// The assistant itself (API: GET /galaxy/ask): its switch, whether the server has a model key, its chips (`children`), what
// it cost per India day, and the latest 50 questions with their replies. Reading them is logged. If that can't be read
// the chips can still be edited, and they keep their place, so what's typed in them stays.
async function AskPanel({ children }: { children: ReactNode }) {
  const r = await read<AskAdmin>("/galaxy/ask");
  return (
    <>
      {r.ok ? <AskSwitch on={r.data.on} keySet={r.data.keySet} /> : <Alert>{r.error.message}</Alert>}
      {children}
      {r.ok && <Asked days={r.data.days} log={r.data.log} />}
    </>
  );
}

function Asked({ days, log }: Pick<AskAdmin, "days" | "log">) {
  return (
    <>
      <h3 className={`${ui.containerHeader} ${styles.part}`}>Cost per day</h3>
      {days.length === 0 ? (
        <p className={ui.secondary}>No questions in the last 30 days.</p>
      ) : (
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Day</th>
              <th className={ui.amount}>Questions</th>
              <th className={ui.amount}>Cost ($)</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <td className="num">{new Date(`${d.day}T12:00:00+05:30`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</td>
                <td className={`num ${ui.amount}`}>{d.asks}</td>
                <td className={`num ${ui.amount}`}>{dollars(d.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <details className={styles.asked}>
        <summary className={ui.btn}>Latest questions</summary>
        {log.length === 0 ? (
          <p className={ui.secondary}>Nobody has asked yet.</p>
        ) : (
          <ListTable label="Latest questions">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Question</th>
                <th>Reply</th>
                <th>State</th>
                <th className={ui.amount}>Tokens</th>
                <th className={ui.amount}>Cost ($)</th>
              </tr>
            </thead>
            <tbody>
              {log.map((a, i) => (
                <tr key={i}>
                  <td className="num">{when(a.at)}</td>
                  <td>{a.who ?? "No name yet"}</td>
                  <td>{a.question}</td>
                  <td>{a.reply ?? "–"}</td>
                  <td>
                    <Badge tone={STATUS[a.status][1]}>{STATUS[a.status][0]}</Badge>
                  </td>
                  <td className={`num ${ui.amount}`}>{a.tokens.toLocaleString("en-IN")}</td>
                  <td className={`num ${ui.amount}`}>{dollars(a.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </details>
    </>
  );
}
