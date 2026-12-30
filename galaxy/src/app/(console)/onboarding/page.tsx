import type { MyStaffInvite } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";
import { galaxy } from "../../../api";
import { Alert, Badge, Container, day, LoadingSections, PageHeader, Pairs, ui } from "../../ui";
import { Answer } from "./forms";

// Onboarding (Galaxy staff plan, PR 8; API: /me/staff-invite): the invited account accepts or declines, signs its papers
// in My papers, then waits for a second staff member to confirm, or is in. The console sends an invited account with no
// access here instead of No access (shell.tsx, Gate).
export const metadata: Metadata = { title: "Onboarding" };

export default function Onboarding() {
  return (
    <div className={ui.page}>
      <PageHeader title="Onboarding" />
      <Suspense fallback={<LoadingSections open sections={["pairs"]} />}>
        <Invite />
      </Suspense>
    </div>
  );
}

const STATUS = {
  invited: <Badge tone="info">Waiting for your answer</Badge>,
  accepted: <Badge tone="warning">Papers to sign</Badge>,
  waiting: <Badge tone="info">Waiting to be confirmed</Badge>,
  active: <Badge tone="success">Active</Badge>,
} as const;

async function Invite() {
  const r = await galaxy<MyStaffInvite | null>("GET", "/me/staff-invite");
  if (!r.ok) return <Alert>{r.error.message}</Alert>;
  const i = r.data;
  if (!i || !(i.state in STATUS))
    return (
      <Container title="Invite">
        <p className={ui.secondary}>There’s no staff invite for this account. If you were sent one, sign in with the phone number or email it went to.</p>
      </Container>
    );
  const open = i.state === "invited" || i.state === "accepted";

  return (
    <>
      <Container title="Your invite">
        <Pairs
          pairs={[
            ["From", i.invitedBy],
            ["Roles", i.roles.join(", ")],
            ["Status", STATUS[i.state as keyof typeof STATUS]],
            ...(open ? ([["Open until", <span key="o" className="num">{day(i.expiresAt)}</span>]] as [string, ReactNode][]) : []),
          ]}
        />
        {i.state === "invited" && (
          <p className={ui.secondary}>
            Accept, then sign each paper. Your access starts once the last one is signed. Each is signed with a code on WhatsApp to the phone on your Orbit
            account.
          </p>
        )}
        {i.state === "waiting" && <p className={ui.secondary}>Signed. Another staff member confirms your access next, and it starts then.</p>}
        {i.state === "active" && (
          <p>
            You’re in. <Link href="/">Open the Dashboard</Link>
          </p>
        )}
        {open && <Answer id={i.id} accept={i.state === "invited"} />}
      </Container>

      {i.papers.length > 0 && (
        <Container title="Papers" count={i.papers.length}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Paper</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {i.papers.map((p) => (
                <tr key={p.id ?? p.title}>
                  <td>
                    {p.id ? (
                      <Link href={`/papers/${p.id}`} prefetch={false}>
                        {p.title}
                      </Link>
                    ) : (
                      p.title
                    )}
                  </td>
                  <td>{p.signedAt ? <Badge tone="success">Signed <span className="num">{day(p.signedAt)}</span></Badge> : <Badge tone="neutral">{p.id ? "To sign" : "After you accept"}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Container>
      )}
    </>
  );
}
