import { DOC_AUDIENCES, DOC_PAGE, type DocList } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { Alert, Badge, Container, ListTable, LoadingList, PageHeader, ui } from "../../ui";
import { AUDIENCE } from "./audience";
import { NewDocument } from "./forms";

// Documents (API: /galaxy/documents, api/src/sign/routes.ts): papers typed here, published as numbered versions, and
// signed with a typed name and a phone code. Staff papers for holders of Staff; host papers for holders of Hosts and
// events.
export const metadata: Metadata = { title: "Documents" };

export default function Documents() {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Documents" />
            <LoadingList cols={5} />
          </>
        }
      >
        <Body />
      </Suspense>
    </div>
  );
}

async function Body() {
  const [r, mine] = await Promise.all([read<DocList>("/galaxy/documents"), me()]);
  if (!r.ok)
    return (
      <>
        <PageHeader title="Documents" />
        <div className={ui.listing}>
          <Alert>{r.error.message}</Alert>
        </div>
      </>
    );
  const staff = mine.ok ? mine.data.staff : null;
  const audiences = DOC_AUDIENCES.filter((a) => staff && (staff.owner || staff.pages.includes(DOC_PAGE[a])));
  const docs = r.data.documents;

  return (
    <>
      <PageHeader title="Documents" count={docs.length} />
      <div className={`${ui.listing} ${ui.before}`}>
        {docs.length === 0 ? (
          <p className={ui.secondary}>None yet.</p>
        ) : (
          <ListTable label="Documents">
            <thead>
              <tr>
                <th>Title</th>
                <th>Signed by</th>
                <th>Published</th>
                <th className={ui.amount}>Waiting</th>
                <th className={ui.amount}>Signed</th>
              </tr>
            </thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.slug}>
                  <td>
                    <Link href={`/documents/${d.slug}`} prefetch={false}>
                      {d.title}
                    </Link>
                  </td>
                  <td>{AUDIENCE[d.audience]}</td>
                  <td>
                    <div className={ui.row}>
                      {d.published ? (
                        <span>
                          Version <span className="num">{d.published}</span>
                        </span>
                      ) : (
                        "–"
                      )}
                      {d.draft && <Badge tone="info">Draft</Badge>}
                    </div>
                  </td>
                  <td className={`num ${ui.amount}`}>{d.waiting}</td>
                  <td className={`num ${ui.amount}`}>{d.signed}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </div>

      <Container title="New document">
        <NewDocument audiences={audiences} />
      </Container>
    </>
  );
}
