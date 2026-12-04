import { type DocDetail, type DocSignature, PLACEHOLDERS } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Alert, Badge, Container, day, PageHeader, Pairs, ui } from "../../../ui";
import { Act } from "../../act";
import { time } from "../../requests/status";
import { voidSignature } from "../actions";
import { Ask, Editor, Publish } from "../forms";
import styles from "../documents.module.css";

// One document (API: GET /galaxy/documents/:slug): its draft to edit and publish, asking someone to sign the latest
// version, and each version with who signed it and who's still waiting.
export const metadata: Metadata = { title: "Document" };

export default function DocumentPage({ params }: PageProps<"/documents/[slug]">) {
  return (
    <Suspense fallback={null}>
      <Doc params={params} />
    </Suspense>
  );
}

async function Doc({ params }: Pick<PageProps<"/documents/[slug]">, "params">) {
  const { slug } = await params;
  const r = await read<DocDetail>(`/galaxy/documents/${encodeURIComponent(slug)}`);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const { versions, signatures } = r.data;
  const top = versions[0]!; // newest first
  const draft = top.publishedAt ? null : top;
  const published = versions.filter((v) => v.publishedAt);
  const blanks = PLACEHOLDERS.filter((p) => p !== "host" || top.audience === "host").map((p) => `{{${p}}}`).join(", ");

  return (
    <div className={ui.page}>
      <PageHeader title={top.title} />

      <Container title={draft ? `Version ${draft.version}, draft` : `Start version ${top.version + 1}`}>
        <p className={ui.secondary}>
          Blanks filled in for each person: {blanks}. Latin letters, digits and punctuation, curly quotes and dashes included: no ₹, emoji or other scripts.
        </p>
        <Editor key={top.id} slug={top.slug} title={top.title} body={top.body} />
        {draft && <Publish slug={top.slug} first={!published.length} />}
      </Container>

      {published[0] && (
        <Container title={`Ask someone to sign version ${published[0].version}`}>
          <Ask documentId={published[0].id} host={top.audience === "host"} />
        </Container>
      )}

      {published.map((v) => {
        const mine = signatures.filter((s) => s.documentId === v.id);
        return (
          <Container key={v.id} title={`Version ${v.version}`} count={mine.length}>
            <Pairs
              pairs={[
                ["Published", day(v.publishedAt!)],
                ["Title", v.title],
                ["Who signs again", v.version === 1 ? "First version" : v.resign ? "Everyone" : "Nobody, a wording fix"],
                ["Signed", String(mine.filter((s) => s.signedAt).length)],
                ["Waiting", String(mine.filter((s) => !s.signedAt && !s.voidedAt).length)],
              ]}
            />
            {mine.length > 0 && <Signatures slug={top.slug} rows={mine} />}
            <details className={styles.read}>
              <summary className={ui.btn}>Read version {v.version}</summary>
              <p className={styles.body}>{v.body}</p>
            </details>
          </Container>
        );
      })}
    </div>
  );
}

function Signatures({ slug, rows }: { slug: string; rows: DocSignature[] }) {
  return (
    <table className={ui.table}>
      <thead>
        <tr>
          <th>Name</th>
          <th>Host</th>
          <th>Asked</th>
          <th>Status</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.id}>
            <td>{s.user.name ?? "No name yet"}</td>
            <td>{s.host?.name ?? "–"}</td>
            <td>{day(s.requestedAt)}</td>
            <td>
              {s.signedAt ? (
                <Badge tone="success">
                  Signed {time(s.signedAt)} as {s.typedName}
                </Badge>
              ) : s.voidedAt ? (
                <Badge tone="neutral">Voided {day(s.voidedAt)}</Badge>
              ) : (
                <Badge tone="info">Waiting</Badge>
              )}
            </td>
            <td>
              {s.signedAt ? (
                // A file, not a page: no prefetch, and each download is in the audit log.
                <a className={ui.btn} href={`/documents/${slug}/pdf/${s.id}`}>
                  Download PDF
                </a>
              ) : (
                !s.voidedAt && <Act label="Void" action={voidSignature} hidden={{ id: s.id }} who="Why it's withdrawn" note="Logged. It goes from their papers." />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
