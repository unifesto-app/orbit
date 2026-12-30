import type { Paper } from "@orbit/contract";
import type { Metadata } from "next";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Container, Facts, LoadingPage, PageHeader, Refused, ui } from "../../../ui";
import styles from "../../documents/documents.module.css";
import { time } from "../../requests/status";
import { SignForm } from "../forms";

// One of my papers (API: GET /me/papers/:id): its text as it will be signed, then the code and the typed name; once
// signed, when and as whom, and the PDF, over the text.
export const metadata: Metadata = { title: "Paper" };

export default function PaperPage({ params }: PageProps<"/papers/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/papers" sections={["text"]} />}>
      <One params={params} />
    </Suspense>
  );
}

async function One({ params }: Pick<PageProps<"/papers/[id]">, "params">) {
  const { id } = await params;
  const r = await read<Paper>(`/me/papers/${encodeURIComponent(id)}`);
  if (!r.ok) return <Refused title="Paper" back="/papers">{r.error.message}</Refused>;
  const p = r.data;

  return (
    <div className={ui.page}>
      <PageHeader title={p.title} back="/papers" sub={p.host && `For ${p.host.name}`} />

      {p.signedAt && (
        <>
          <Facts
            facts={[
              ["Signed", time(p.signedAt)],
              ["As", p.typedName],
            ]}
          />
          <div className={ui.row}>
            <a className={ui.btn} href={`/papers/${p.id}/pdf`}>
              Download PDF
            </a>
          </div>
        </>
      )}

      <Container side title={`Version ${p.version}`}>
        <p className={styles.body}>{p.body}</p>
      </Container>

      {!p.signedAt && (
        <Container side title="Sign">
          <SignForm id={p.id} />
        </Container>
      )}
    </div>
  );
}
