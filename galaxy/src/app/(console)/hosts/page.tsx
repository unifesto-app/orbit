import type { GalaxyHosts } from "@orbit/contract";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { cache, Suspense } from "react";
import { read } from "../../../api";
import { Alert, Badge, Container, ListTable, LoadingList, PageHeader, Pages, ui } from "../../ui";
import { Icon } from "../../icons";
import { LiveSearch } from "../../live-search";
import { HostStatus } from "./status";

// Hosts (Galaxy flow, Hosts; API: GET /galaxy/hosts), for holders of Hosts and events: every host, newest first, a page
// at a time, or those a search finds, A to Z.
export const metadata: Metadata = { title: "Hosts" };

export default function Hosts({ searchParams }: PageProps<"/hosts">) {
  return (
    <div className={ui.page}>
      <PageHeader
        title="Hosts"
        count={
          <Suspense fallback={null}>
            <Total searchParams={searchParams} />
          </Suspense>
        }
        right={
          <Suspense fallback={null}>
            <Search searchParams={searchParams} />
          </Suspense>
        }
      />
      <Suspense fallback={<LoadingList cols={5} />}>
        <List searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type Props = Pick<PageProps<"/hosts">, "searchParams">;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const typed = async ({ searchParams }: Props) => first((await searchParams).q)?.trim() ?? "";
// Read once for the title's count and the list.
const load = cache((q: string, page: string) => read<GalaxyHosts>(`/galaxy/hosts?${new URLSearchParams({ ...(q && { q }), page })}`));
const found = async (props: Props) => load(await typed(props), first((await props.searchParams).page) ?? "1"); // the API answers page 1 for anything it can't read

// Every host, beside the title; a search's count is with its results.
async function Total(props: Props) {
  if (await typed(props)) return null;
  const r = await found(props);
  return r.ok ? r.data.total.toLocaleString("en-IN") : null;
}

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
  const r = await found(props);
  if (!r.ok)
    return (
      <div className={ui.listing}>
        <Alert>{r.error.message}</Alert>
      </div>
    );
  const { hosts, total } = r.data;
  const list = (
    <>
      {hosts.length === 0 ? (
        <p className={ui.secondary}>{total > 0 ? "Nothing on this page." : q ? "No host matches." : "No hosts yet."}</p>
      ) : (
        <ListTable label={q ? "Search results" : "Hosts"}>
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
            {hosts.map((h) => (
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
      <Pages path={q ? `/hosts?${new URLSearchParams({ q })}` : "/hosts"} {...r.data} />
    </>
  );
  return q ? (
    <Container title="Search results" count={total}>
      {list}
    </Container>
  ) : (
    <div className={ui.listing}>{list}</div>
  );
}
