import type { OpeningList } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Icon } from "../../icons";
import { Alert, Container, day, ListTable, Loading, PageHeader, ui } from "../../ui";
import { Analytics } from "./analytics";
import { LoadingNumbers } from "../board";
import d from "../dashboard.module.css";
import styles from "./careers.module.css";
import { SITE } from "./site";
import { OpeningBadge } from "./status";

// Careers (owner, 22 Nov 2026: "careers page at heyorbit.in/careers, link to galaxy", "Openings + applications"; API:
// /galaxy/openings), for holders of People: how careers is doing (analytics.tsx), then the openings heyorbit.in/careers
// shows while Open, and who has applied.
export const metadata: Metadata = { title: "Careers" };

export default function Careers() {
  return (
    <div className={ui.page}>
      <PageHeader
        title="Careers"
        right={
          <div className={ui.row}>
            <Link href="/careers/new" className={`${ui.btn} ${ui.primary}`}>
              New opening
            </Link>
            <a href={`${SITE}/careers`} target="_blank" rel="noopener noreferrer" className={`${ui.btn} ${styles.site}`}>
              See the site <Icon name="external" />
            </a>
          </div>
        }
      />
      {/* Its graphs come under the numbers and would push the openings down, so those have no placeholder of their own. */}
      <Suspense
        fallback={
          <div className={`${d.wrap} ${d.insights} ${ui.before}`}>
            <Loading />
            <LoadingNumbers size={56} />
          </div>
        }
      >
        <Analytics />
      </Suspense>
      <Suspense fallback={null}>
        <List />
      </Suspense>
    </div>
  );
}

async function List() {
  const r = await read<OpeningList>("/galaxy/openings");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const { openings } = r.data;
  return (
    <Container title="Openings" count={openings.length}>
      {openings.length === 0 ? (
        <p className={ui.secondary}>None yet. Make one with New opening; it stays a draft until you set it to Open.</p>
      ) : (
        <>
          <p className={ui.secondary}>
            <span className="num">{openings.filter((o) => o.status === "open").length}</span> open now
          </p>
          <ListTable label="Openings">
            <thead>
              <tr>
                <th>Role</th>
                <th>Team</th>
                <th>Where</th>
                <th>Status</th>
                <th className={ui.amount}>Applications</th>
                <th className={ui.amount}>New</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {openings.map((o) => (
                <tr key={o.id}>
                  <td>
                    <Link href={`/careers/${o.id}`}>{o.title}</Link>
                  </td>
                  <td>{o.team}</td>
                  <td>{o.place}</td>
                  <td>
                    <OpeningBadge status={o.status} />
                  </td>
                  <td className={`num ${ui.amount}`}>{o.applications}</td>
                  <td className={`num ${ui.amount}`}>{o.fresh || "–"}</td>
                  <td className="num">{day(o.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </ListTable>
        </>
      )}
    </Container>
  );
}
