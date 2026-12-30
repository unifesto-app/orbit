"use client";

import type { GalaxyPeople } from "@orbit/contract";
import Link from "next/link";
import { startTransition, useActionState, useEffect, useEffectEvent } from "react";
import { Alert, Badge, Container, day, ListTable, PageHeader, Pages, phone, ui } from "../../ui";
import type { Result } from "../../../session";
import { Icon } from "../../icons";
import { LiveSearch, sendKeeping } from "../../live-search";
import { Act } from "../act";
import { liftPerson, type Person, searchPeople, suspendPerson } from "../actions";

export type Listing = GalaxyPeople;

// The Users page: every account a page at a time (read by the server, so only the page number is in the address), and
// the search in its title row. The search is a Server Action held on this page, so nothing typed goes in the address;
// while it has results they stand in for the list, a page at a time through the same action. After an action the same
// page of the search runs again, so the row shows what changed.
export function PeopleSearch({ self, list }: { self: string | null; list: Result<Listing> }) {
  const [{ q, found, error }, search, pending] = useActionState(searchPeople, { q: "" });
  const run = (q: string, page = 1) => {
    const f = new FormData();
    f.set("q", q);
    f.set("page", String(page));
    startTransition(() => search(f));
  };
  // Next keeps a page kept, hidden, when you leave it (cacheComponents), and runs its effects again when you come back:
  // search again then, so a person suspended on their page meanwhile doesn't still show Active here.
  const again = useEffectEvent(() => {
    if (q) run(q, found?.page);
  });
  useEffect(() => again(), []);

  return (
    <>
      {/* Emptying the box brings the list back, after any search still running (an empty one never reaches the API). */}
      <PageHeader
        title="Users"
        count={!found && list.ok ? list.data.total : undefined}
        right={
          <form action={search} onSubmit={sendKeeping(search)} role="search" className={ui.search}>
            <Icon name="search" />
            <LiveSearch className={ui.input} name="q" defaultValue={q} placeholder="Name, phone or email" aria-label="Name, phone or email" minLength={3} onEmpty={() => run("")} />
          </form>
        }
      />
      <div className={ui.listing}>
        {!list.ok && <Alert>{list.error.message}</Alert>}
        <Alert>{error}</Alert>
        {found ? (
          <Container title="Search results" count={found.total}>
            {found.people.length === 0 ? (
              <p className={ui.secondary}>{found.total === 0 ? "Nobody matches." : "Nothing on this page."}</p>
            ) : (
              <PeopleTable label="Search results" people={found.people} self={self} onDone={() => run(q, found.page)} />
            )}
            {/* Not while a new search is on its way: the turn would bring the old one back over it. */}
            <Pages onPage={(page) => pending || run(q, page)} {...found} />
          </Container>
        ) : (
          list.ok && (
            <>
              <PeopleTable label="All users" people={list.data.people} self={self} />
              <Pages path="/users" {...list.data} />
            </>
          )
        )}
      </div>
    </>
  );
}

function PeopleTable({ label, people, self, onDone }: { label: string; people: Person[]; self: string | null; onDone?: () => void }) {
  return (
    <ListTable label={label}>
      <thead>
        <tr>
          <th>Name</th>
          <th>Phone</th>
          <th>Email</th>
          <th>On Orbit since</th>
          <th>Status</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        {people.map((p) => (
          <tr key={p.id}>
            <td>
              {/* No prefetch: opening a person's page is written to the audit log. */}
              <Link href={`/users/${p.id}`} prefetch={false}>
                {p.name ?? "No name yet"}
              </Link>
            </td>
            <td className={p.phone ? "num" : undefined}>{p.phone ? phone(p.phone) : "–"}</td>
            <td>{p.email ?? "–"}</td>
            <td className="num">{day(p.since)}</td>
            <td>{p.suspended ? <Badge tone="error">Suspended</Badge> : <Badge tone="success">Active</Badge>}</td>
            <td>{p.id === self ? <span className={ui.secondary}>You</span> : <PersonActions person={p} onDone={onDone} />}</td>
          </tr>
        ))}
      </tbody>
    </ListTable>
  );
}

// Suspend or lift (Users). The person's id comes from the row or page, never from a link.
export function PersonActions({ person: p, onDone }: { person: Person; onDone?: () => void }) {
  return p.suspended ? (
    <Act label="Lift suspension" action={liftPerson} hidden={{ id: p.id }} who="They see this" onDone={onDone} />
  ) : (
    <Act label="Suspend" action={suspendPerson} hidden={{ id: p.id }} who="They see this" onDone={onDone}>
      <label>
        Until <span className={ui.secondary}>(empty closes the account for good)</span>
        <input className={ui.input} type="date" name="until" />
      </label>
    </Act>
  );
}
