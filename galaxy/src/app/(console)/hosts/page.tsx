import type { GalaxyHostRow } from "@orbit/contract";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { read } from "../../../api";
import { Alert, Badge, Container, ListTable, PageHeader, ui } from "../../ui";
import { Icon } from "../../icons";
import { LiveSearch } from "../../live-search";
import { HostStatus } from "./status";

// Hosts (Galaxy flow, Hosts; API: GET /galaxy/hosts), for holders of Hosts and events.
export const metadata: Metadata = { title: "Hosts" };

type Found = GalaxyHostRow;

export default function Hosts({ searchParams }: PageProps<"/hosts">) {
  return (
    <div className={ui.page}>
      <PageHeader
        title="Hosts"
        right={
          <Suspense fallback={null}>
            <Search searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={null}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Props = Pick<PageProps<"/hosts">, "searchParams">;

const typed = async ({ searchParams }: Props) => {
  const raw = (await searchParams).q;
  return (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
};

async function Search(props: Props) {
  return (
    <Form action="/hosts" replace scroll={false} role="search" className={ui.search}>
      <Icon name="search" />
      <LiveSearch className={ui.input} name="q" defaultValue={await typed(props)} placeholder="Name or link" aria-label="Name or link" minLength={2} />
    </Form>
  );
}

async function List(props: Props) {
  const q = await typed(props);
  const found = await read<Found[]>(q ? `/galaxy/hosts?q=${encodeURIComponent(q)}` : "/galaxy/hosts");
  if (!found.ok)
    return (
      <div className={ui.listing}>
        <Alert>{found.error.message}</Alert>
      </div>
    );
  // No count: the API sends the newest 50, or the first 20 a search finds, and either would read as the total.
  const title = q ? "Search results" : "Newest hosts";
  return (
    <Container title={title}>
      {found.data.length === 0 ? (
        <p className={ui.secondary}>{q ? "No host matches." : "No hosts yet."}</p>
      ) : (
        <ListTable label={title}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Link</th>
              <th>City</th>
              <th>Status</th>
              <th>Verified</th>
            </tr>
          </thead>
          <tbody>
            {found.data.map((h) => (
              <tr key={h.id}>
                <td>
                  {/* No prefetch: opening a host's page is written to the audit log. */}
                  <Link href={`/hosts/${h.id}`} prefetch={false}>
                    {h.name}
                  </Link>
                </td>
                <td>heyorbit.in/h/{h.slug}</td>
                <td>{h.city}</td>
                <td>
                  <HostStatus status={h.status} />
                </td>
                <td>{h.verified ? <Badge tone="success">Verified</Badge> : <span className={ui.secondary}>No</span>}</td>
              </tr>
            ))}
          </tbody>
        </ListTable>
      )}
    </Container>
  );
}
