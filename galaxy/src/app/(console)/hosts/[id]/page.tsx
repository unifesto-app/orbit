import { type GalaxyHostFile, HOST_AGREEMENT, HOST_KINDS } from "@orbit/contract";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment, Suspense } from "react";
import { read } from "../../../../api";
import { Address, Badge, Container, day, Facts, LoadingPage, PageHeader, Pairs, Refused, ui } from "../../../ui";
import { Act, Actions, Copy } from "../../act";
import { PageLink } from "../../page-link";
import { liftHost, setParent, suspendHost, unverifyHost, verifyHost } from "../../actions";
import { HostStatus } from "../status";

// A host as staff see it (Galaxy flow, Hosts; API: GET /galaxy/hosts/:id, which logs the view). Every action is risky
// and the API refuses staff on the host's team, invited, or gone from it in the last 30 days.
export const metadata: Metadata = { title: "Host" };

type HostFile = GalaxyHostFile;

export default function HostPage({ params }: PageProps<"/hosts/[id]">) {
  return (
    <Suspense fallback={<LoadingPage back="/hosts" sub facts={5} actions sections={["pairs", "table"]} />}>
      <Host params={params} />
    </Suspense>
  );
}

async function Host({ params }: Pick<PageProps<"/hosts/[id]">, "params">) {
  const { id } = await params;
  await connection(); // opening it is written to the audit log: never for a prefetch
  const r = await read<HostFile>(`/galaxy/hosts/${encodeURIComponent(id)}`);
  if (!r.ok) return <Refused title="Host" back="/hosts">{r.error.message}</Refused>;
  const h = r.data;
  const who = `${h.name}'s Admins see this`;
  const suspendedByStaff = h.status === "suspended" && h.suspendReason !== null;

  return (
    <div className={ui.page}>
      <PageHeader title={h.name} back="/hosts" sub={<Address kind="host" slug={h.slug} />} />

      <Facts
        facts={[
          ["Status", <HostStatus key="s" status={h.status} />],
          ["Verified", h.verified ? <Badge tone="success">Since {day(h.verified.at)}</Badge> : "No"],
          ["Kind", HOST_KINDS[h.kind as keyof typeof HOST_KINDS] ?? h.kind],
          ["City", h.city],
          ["Followers", h.followers.toLocaleString("en-IN")],
        ]}
      />

      <Actions>
        {h.verified ? (
          <Act label="Remove verification" action={unverifyHost} hidden={{ id: h.id }} who={who} />
        ) : (
          // The name staff checked goes with it: a rename since then refuses it.
          <Act label="Verify" action={verifyHost} hidden={{ id: h.id, name: h.name }} who={who} />
        )}
        {suspendedByStaff ? (
          <Act label="Lift suspension" action={liftHost} hidden={{ id: h.id }} who={who} />
        ) : (
          <Act label="Suspend" action={suspendHost} hidden={{ id: h.id }} who={who} />
        )}
        <Act label="Set parent" action={setParent} hidden={{ id: h.id }} who={who}>
          <label>
            Parent’s link <span className={ui.secondary}>(empty takes it out from under one)</span>
            <input className={ui.input} type="text" name="parent" defaultValue={h.parent?.slug ?? ""} placeholder="heyorbit.in/h/…" />
          </label>
        </Act>
      </Actions>

      <Container side title="Details">
        <Pairs
          pairs={[
            ...(h.suspendReason ? [["Suspended for", h.suspendReason, true] as [string, string, boolean]] : []),
            ["Visibility", h.visibility === "public" ? "Public" : "Private"],
            ["Website", h.website],
            ["Parent", h.parent ? <Link href={`/hosts/${h.parent.id}`} prefetch={false}>{h.parent.name}</Link> : null],
            [
              "Owner",
              <Fragment key="o">
                <PageLink page="users" href={`/users/${h.owner.id}`}>{h.owner.name ?? "No name yet"}</PageLink>
                {[h.owner.phone, h.owner.email].filter(Boolean).map((x) => ` · ${x}`)}
              </Fragment>,
            ],
            ["Host agreement", h.agreement && <Agreement key="a" a={h.agreement} />],
            ["Id", <Copy key="i" value={h.id} />, true],
          ]}
        />
      </Container>

      <Container side title="Team" count={h.team.length}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Role</th>
            </tr>
          </thead>
          <tbody>
            {h.team.map((m) => (
              <tr key={m.userId}>
                <td>
                  <PageLink page="users" href={`/users/${m.userId}`}>{m.name ?? "No name yet"}</PageLink>
                </td>
                <td>
                  {m.role[0]!.toUpperCase() + m.role.slice(1)}
                  {m.owner && ", Owner"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Container>

      {h.clubs.length > 0 && (
        <Container side title="Clubs" count={h.clubs.length}>
          <ul className={ui.list}>
            {h.clubs.map((c) => (
              <li key={c.id}>
                <Link href={`/hosts/${c.id}`} prefetch={false}>
                  {c.name}
                </Link>{" "}
                <HostStatus status={c.status} />
              </li>
            ))}
          </ul>
        </Container>
      )}
    </div>
  );
}

function Agreement({ a }: { a: NonNullable<HostFile["agreement"]> }) {
  if (!a.signed) return <Badge tone="warning">Not signed</Badge>;
  return (
    <>
      <Badge tone={a.current ? "success" : "warning"}>
        Version <span className="num">{a.signed.version}</span>, signed <span className="num">{day(a.signed.at)}</span>
        {!a.current && ", a newer version needs signing"}
      </Badge>{" "}
      {/* A file, not a page: no prefetch, and each download is in the audit log. */}
      <a className={ui.btn} href={`/documents/${HOST_AGREEMENT}/pdf/${a.signed.id}`}>
        Download PDF
      </a>
    </>
  );
}
