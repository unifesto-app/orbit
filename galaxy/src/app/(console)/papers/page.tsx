import type { MyPapers } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Container, day, ListTable, LoadingSections, PageHeader, ui } from "../../ui";

// My papers (API: GET /me/papers): what this account has been asked to sign, and what it has signed. Open to every
// signed-in account, staff or not (nav.ts: it needs no page).
export const metadata: Metadata = { title: "My papers" };

export default function Papers() {
  return (
    <div className={ui.page}>
      <PageHeader title="My papers" />
      <Suspense fallback={<LoadingSections sections={[3, 4]} />}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const r = await read<MyPapers>("/me/papers");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const open = r.data.papers.filter((p) => !p.signedAt);
  const signed = r.data.papers.filter((p) => p.signedAt);
  const name = (p: MyPapers["papers"][number]) => (p.host ? `${p.title}, for ${p.host.name}` : p.title);

  return (
    <>
      <Container title="To sign" count={open.length}>
        {open.length === 0 ? (
          <p className={ui.secondary}>Nothing to sign.</p>
        ) : (
          <ListTable label="To sign">
            <thead>
              <tr>
                <th>Paper</th>
                <th>Version</th>
                <th>Asked</th>
              </tr>
            </thead>
            <tbody>
              {open.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/papers/${p.id}`} prefetch={false}>
                      {name(p)}
                    </Link>
                  </td>
                  <td className="num">{p.version}</td>
                  <td className="num">{day(p.requestedAt)}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </Container>

      <Container title="Signed" count={signed.length}>
        {signed.length === 0 ? (
          <p className={ui.secondary}>Nothing signed yet.</p>
        ) : (
          <ListTable label="Signed">
            <thead>
              <tr>
                <th>Paper</th>
                <th>Version</th>
                <th>Signed</th>
                <th>Copy</th>
              </tr>
            </thead>
            <tbody>
              {signed.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/papers/${p.id}`} prefetch={false}>
                      {name(p)}
                    </Link>
                  </td>
                  <td className="num">{p.version}</td>
                  <td className="num">{day(p.signedAt!)}</td>
                  <td>
                    <a className={ui.btn} href={`/papers/${p.id}/pdf`}>
                      Download PDF
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
      </Container>
    </>
  );
}
