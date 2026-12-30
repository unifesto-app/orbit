import { type DocDetail, type DocSignature, PLACEHOLDERS } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Badge, Container, day, Facts, ListTable, LoadingPage, PageHeader, Pages, Pairs, Refused, ui } from "../../../ui";
import { Act } from "../../act";
import { time } from "../../requests/status";
import { voidSignature } from "../actions";
import { AUDIENCE } from "../audience";
import { Ask, Editor, Publish } from "../forms";
import styles from "../documents.module.css";

// One document (API: GET /galaxy/documents/:slug): its draft to edit and publish, asking someone to sign the latest
// version, each version, and who was asked to sign, a page at a time.
export const metadata: Metadata = { title: "Document" };

export default function DocumentPage({ params, searchParams }: PageProps<"/documents/[slug]">) {
  return (
    <Suspense fallback={<LoadingPage back="/documents" facts={3} sections={["text"]} />}>
      <Doc params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Doc({ params, searchParams }: Pick<PageProps<"/documents/[slug]">, "params" | "searchParams">) {
  const { slug } = await params;
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw; // the API answers page 1 for anything it can't read
  const r = await read<DocDetail>(`/galaxy/documents/${encodeURIComponent(slug)}?page=${encodeURIComponent(page ?? "1")}`);
  if (!r.ok) return <Refused title="Document" back="/documents">{r.error.message}</Refused>;
  const { versions, signatures } = r.data;
  const top = versions[0]!; // newest first
  const draft = top.publishedAt ? null : top;
  const published = versions.filter((v) => v.publishedAt);
  const blanks = PLACEHOLDERS.filter((p) => p !== "host" || top.audience === "host").map((p) => `{{${p}}}`).join(", ");

  return (
    <div className={ui.page}>
      <PageHeader title={top.title} back="/documents" />

      <Facts
        facts={[
          ["Signed by", AUDIENCE[top.audience]],
          ["Published", published[0] ? `Version ${published[0].version}` : "None"],
          ["Draft", draft && `Version ${draft.version}`],
          ["Asked to sign", r.data.total.toLocaleString("en-IN")],
        ]}
      />

      <Container side title={draft ? `Version ${draft.version}, draft` : `Start version ${top.version + 1}`}>
        <p className={ui.secondary}>
          Blanks filled in for each person: {blanks}. Latin letters, digits and punctuation, curly quotes and dashes included: no ₹, emoji or other scripts.
        </p>
        <Editor key={top.id} slug={top.slug} title={top.title} body={top.body} />
        {draft && <Publish slug={top.slug} first={!published.length} />}
      </Container>

      {published[0] && (
        <Container side title={`Ask someone to sign version ${published[0].version}`}>
          <Ask documentId={published[0].id} host={top.audience === "host"} />
        </Container>
      )}

      {r.data.total > 0 && (
        <Container side title="Asked to sign" count={r.data.total}>
          <Signatures slug={top.slug} rows={signatures} />
          <Pages path={`/documents/${top.slug}`} {...r.data} />
        </Container>
      )}

      {published.map((v) => (
        <Container key={v.id} side title={`Version ${v.version}`}>
          <Pairs
            pairs={[
              ["Published", <span key="p" className="num">{day(v.publishedAt!)}</span>],
              ["Title", v.title],
              ["Who signs again", v.version === 1 ? "First version" : v.resign ? "Everyone" : "Nobody, a wording fix"],
            ]}
          />
          <details className={styles.read}>
            <summary className={ui.btn}>{`Read version ${v.version}`}</summary>
            <p className={styles.body}>{v.body}</p>
          </details>
        </Container>
      ))}
    </div>
  );
}

function Signatures({ slug, rows }: { slug: string; rows: DocSignature[] }) {
  return (
    <ListTable label="Asked to sign">
      <thead>
        <tr>
          <th>Name</th>
          <th>Version</th>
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
            <td className="num">{s.version}</td>
            <td>{s.host?.name ?? "–"}</td>
            <td className="num">{day(s.requestedAt)}</td>
            <td>
              {s.signedAt ? (
                <Badge tone="success">
                  Signed <span className="num">{time(s.signedAt)}</span> as {s.typedName}
                </Badge>
              ) : s.voidedAt ? (
                <Badge tone="neutral">
                  Voided <span className="num">{day(s.voidedAt)}</span>
                </Badge>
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
    </ListTable>
  );
}
