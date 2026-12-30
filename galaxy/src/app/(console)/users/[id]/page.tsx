import { type GalaxyPersonFile, rolePages } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { me, read } from "../../../../api";
import { Badge, Container, day, Facts, LoadingPage, PageHeader, Pairs, phone, Refused, ui } from "../../../ui";
import { unbarFromRooms } from "../../actions";
import { Act, Actions, Copy } from "../../act";
import { HostStatus } from "../../hosts/status";
import { PersonActions } from "../search";

// A person as staff see them (Galaxy flow, People; API: GET /galaxy/people/:id, which logs the view). Bookings and
// messages join it with their slices.
export const metadata: Metadata = { title: "User" };

type PersonFile = GalaxyPersonFile;

// What staff (or the person, for a lapse) did, in words.
const DID: Record<string, string> = {
  "people.suspend": "Suspended the account",
  "people.lift": "Lifted the suspension",
  "people.lapse": "Suspension ran out",
  "staff.grant": "Gave staff access",
  "staff.confirm": "Confirmed staff access",
  "staff.end": "Ended staff access",
  "rooms.remove": "Removed a room card",
  "rooms.bar": "Barred from rooms",
  "rooms.unbar": "Lifted the bar from rooms",
};

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export default function UserPage({ params }: PageProps<"/users/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/users" sub facts={3} actions sections={["pairs", "table", "table", "table"]} />}>
      <User params={params} />
    </Suspense>
  );
}

async function User({ params }: Pick<PageProps<"/users/[id]">, "params">) {
  const { id } = await params;
  await connection(); // opening it is written to the audit log: never for a prefetch
  const [r, viewer] = await Promise.all([read<PersonFile>(`/galaxy/people/${encodeURIComponent(id)}`), me()]);
  if (!r.ok) return <Refused title="User" back="/users">{r.error.message}</Refused>;
  const p = r.data;
  const pages = viewer.ok ? [...(viewer.data.staff?.pages ?? [])] : [];
  const verified = (yes: boolean) => <span className={ui.secondary}>{yes ? "Verified" : "Not verified"}</span>;

  return (
    <div className={ui.page}>
      <PageHeader title={p.name ?? "No name yet"} back="/users" description={`On Orbit since ${day(p.since)}`} />

      <Facts
        facts={[
          [
            "Status",
            p.suspended ? (
              <Badge tone="error">{p.suspendedUntil ? `Suspended until ${day(p.suspendedUntil)}` : "Closed for good"}</Badge>
            ) : (
              <Badge tone="success">Active</Badge>
            ),
          ],
          ["Phone", p.phone && <>{phone(p.phone)} {verified(p.phoneVerified)}</>],
          ["Email", p.email && <>{p.email} {verified(p.emailVerified)}</>],
        ]}
      />

      {viewer.ok && viewer.data.id !== p.id && (
        <Actions>
          <PersonActions person={p} />
          {p.roomBarredAt && pages.includes("rooms") && <Act label="Lift bar from rooms" action={unbarFromRooms} hidden={{ id: p.id }} who="Staff see this" />}
        </Actions>
      )}

      <Container side title="Details">
        <Pairs
          pairs={[
            ...(p.suspensionReason ? [["Suspended for", p.suspensionReason, true] as [string, ReactNode, boolean]] : []),
            ...(p.review ? [["Account", <Badge key="rv" tone="neutral">Review account: for App Store and Play reviewers, not a real person</Badge>, true] as [string, ReactNode, boolean]] : []),
            ...(p.roomBarredAt ? [["Rooms", <Badge key="r" tone="error">Barred from rooms since <span className="num">{day(p.roomBarredAt)}</span></Badge>, true] as [string, ReactNode, boolean]] : []),
            ...(p.deletionDue ? [["Deletion", <Badge key="d" tone="warning">Deletes on <span className="num">{day(p.deletionDue)}</span> unless they keep the account</Badge>, true] as [string, ReactNode, boolean]] : []),
            ["Date of birth", p.dob && day(p.dob)],
            ["Gender", p.gender],
            ...(p.waitlistedAt ? [["Waitlist", `On the waitlist since ${day(p.waitlistedAt)}`] as [string, ReactNode]] : []),
            // Sent to holders of Staff only, so the link always opens. No prefetch: opening Staff is logged too.
            ...(p.staff
              ? [["Staff access", <Link key="s" href="/staff" prefetch={false}>{p.owner ? "Platform owner" : rolePages(p.staff) || "None"}</Link>] as [string, ReactNode]]
              : []),
            ["Id", <Copy key="i" value={p.id} />, true],
          ]}
        />
      </Container>

      <Container side title="Hosts" count={p.hosts.length}>
        {p.hosts.length === 0 ? (
          <p className={ui.secondary}>Not an Admin of any host.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Role</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {p.hosts.map((h) => (
                <tr key={h.id}>
                  <td>
                    {/* A host's page is Hosts'. No prefetch: opening it is written to the audit log. */}
                    {pages.includes("hosts") ? (
                      <Link href={`/hosts/${h.id}`} prefetch={false}>
                        {h.name}
                      </Link>
                    ) : (
                      h.name
                    )}
                  </td>
                  <td>{h.owner ? "Admin, Owner" : "Admin"}</td>
                  <td>
                    <HostStatus status={h.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>

      <Container side title="Devices" count={p.devices.length}>
        {p.devices.length === 0 ? (
          <p className={ui.secondary}>Not signed in anywhere.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Device</th>
                <th>On</th>
                <th>Signed in</th>
                <th>Last active</th>
              </tr>
            </thead>
            <tbody>
              {p.devices.map((d) => (
                <tr key={d.since + d.name}>
                  <td>{d.name}</td>
                  <td>{d.client === "app" ? "App" : "Web"}</td>
                  <td className="num">{day(d.since)}</td>
                  <td className="num">{time(d.lastActive)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>

      <Container side title="History" count={p.history.length}>
        {p.history.length === 0 ? (
          <p className={ui.secondary}>Nothing has been done to this account.</p>
        ) : (
          <table className={ui.table}>
            <thead>
              <tr>
                <th>What</th>
                <th>By</th>
                <th>Reason</th>
                <th>When</th>
              </tr>
            </thead>
            <tbody>
              {p.history.map((h, i) => (
                <tr key={i}>
                  <td>{DID[h.action] ?? h.action}</td>
                  <td>{h.by ?? "No name yet"}</td>
                  <td>{h.reason ?? "–"}</td>
                  <td className="num">{time(h.at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>
    </div>
  );
}
