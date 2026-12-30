import type { ApplicationList, OpeningAdmin } from "@orbit/contract";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { read } from "../../../../api";
import { Alert, Container, Facts, ListTable, LoadingPage, PageHeader, Pages, phone, Refused, ui } from "../../../ui";
import { time } from "../../requests/status";
import styles from "../careers.module.css";
import { DeleteApplication, DeleteOpening, OpeningForm, StatusPicker } from "../form";
import { SITE } from "../site";
import { OpeningBadge } from "../status";

// One opening: everyone who applied, newest first, each with their résumé (downloaded through ../resume/[id], never a
// public link) and a status, then its editor. Reading the list is written to the audit log.
export const metadata: Metadata = { title: "Opening" };

export default function OpeningScreen({ params, searchParams }: PageProps<"/careers/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/careers" sub facts={4} sections={["list", "text"]} />}>
      <Body params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Body({ params, searchParams }: PageProps<"/careers/[id]">) {
  await connection(); // the list is written to the audit log: never for a prefetch
  const { id } = await params;
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw;
  const [o, a] = await Promise.all([
    read<OpeningAdmin>(`/galaxy/openings/${encodeURIComponent(id)}`),
    read<ApplicationList>(`/galaxy/openings/${encodeURIComponent(id)}/applications?page=${encodeURIComponent(page ?? "1")}`),
  ]);
  if (!o.ok) return <Refused title="Opening" back="/careers">{o.error.message}</Refused>;
  const { id: openingId, slug, createdAt, updatedAt, applications, fresh, ...opening } = o.data;
  return (
    <div className={ui.page}>
      <PageHeader
        title={opening.title}
        back="/careers"
        sub={
          opening.status === "open" ? (
            <a className={ui.secondary} href={`${SITE}/careers/${slug}`} target="_blank" rel="noopener noreferrer">
              heyorbit.in/careers/{slug}
            </a>
          ) : (
            <span className={ui.secondary}>Not on the site: only Open openings show there.</span>
          )
        }
      />

      <Facts
        facts={[
          ["Status", <OpeningBadge key="s" status={opening.status} />],
          ["New", fresh.toLocaleString("en-IN")],
          ["Made", time(createdAt)],
          ["Last saved", time(updatedAt)],
        ]}
      />

      <Container title="Applications" count={a.ok ? a.data.total : applications}>
        {!a.ok ? (
          <Alert>{a.error.message}</Alert>
        ) : a.data.applications.length === 0 ? (
          <p className={ui.secondary}>Nobody yet.</p>
        ) : (
          <ListTable label="Applications">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Résumé</th>
                <th>Applied</th>
                <th>Email</th>
                <th>Phone</th>
                <th>Links</th>
                <th>Note</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {a.data.applications.map((p) => (
                <tr key={p.id}>
                  <td className={styles.nowrap}>{p.name}</td>
                  <td>
                    <StatusPicker id={p.id} status={p.status} />
                  </td>
                  <td>
                    <a href={`/careers/resume/${p.id}`} download>
                      Download
                    </a>
                  </td>
                  <td className={`num ${styles.nowrap}`}>{time(p.createdAt)}</td>
                  <td>
                    <a href={`mailto:${p.email}`}>{p.email}</a>
                  </td>
                  <td className={`num ${styles.nowrap}`}>{p.phone ? phone(p.phone) : "–"}</td>
                  <td>
                    {[p.linkedin && ["LinkedIn", p.linkedin], p.link && ["Work", p.link]].filter(Boolean).map((l) => {
                      const [label, href] = l as [string, string];
                      return (
                        <a key={label} href={href} target="_blank" rel="noopener noreferrer nofollow" className={styles.link} title={href}>
                          {label}
                        </a>
                      );
                    })}
                    {!p.linkedin && !p.link && "–"}
                  </td>
                  <td className={styles.note}>{p.note ?? "–"}</td>
                  <td>
                    <DeleteApplication id={p.id} name={p.name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        )}
        {a.ok && <Pages path={`/careers/${id}`} {...a.data} />}
      </Container>

      <Container side title="Opening">
        <p className={ui.secondary}>Its link never changes, so a shared one keeps working.</p>
        <OpeningForm id={openingId} initial={opening} />
        {applications === 0 ? (
          <DeleteOpening id={openingId} />
        ) : (
          <p className={ui.secondary}>People have applied, so this opening can’t be deleted. Set it to Closed to take it off the site.</p>
        )}
      </Container>
    </div>
  );
}
