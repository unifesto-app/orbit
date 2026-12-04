import type { Paper } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Alert, Container, PageHeader, Pairs, ui } from "../../../ui";
import styles from "../../documents/documents.module.css";
import { time } from "../../requests/status";
import { SignForm } from "../forms";

// One of my papers (API: GET /me/papers/:id): its text as it will be signed, then the code and the typed name; once
// signed, when and as whom, and the PDF.
export const metadata: Metadata = { title: "Paper" };

export default function PaperPage({ params }: PageProps<"/papers/[id]">) {
  return (
    <Suspense fallback={null}>
      <One params={params} />
    </Suspense>
  );
}

async function One({ params }: Pick<PageProps<"/papers/[id]">, "params">) {
  const { id } = await params;
  const r = await read<Paper>(`/me/papers/${encodeURIComponent(id)}`);
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const p = r.data;

  return (
    <div className={ui.page}>
      <PageHeader title={p.title} />
      <Container title={p.host ? `Version ${p.version}, for ${p.host.name}` : `Version ${p.version}`}>
        <p className={styles.body}>{p.body}</p>
      </Container>
      {p.signedAt ? (
        <Container title="Signed">
          <Pairs
            pairs={[
              ["Signed", time(p.signedAt)],
              ["As", p.typedName],
            ]}
          />
          <div>
            <a className={ui.btn} href={`/papers/${p.id}/pdf`}>
              Download PDF
            </a>
          </div>
        </Container>
      ) : (
        <Container title="Sign">
          <SignForm id={p.id} />
        </Container>
      )}
    </div>
  );
}
