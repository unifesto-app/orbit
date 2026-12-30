import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { me, read } from "../../../api";
import { LoadingList, PageHeader, SearchRoom, ui } from "../../ui";
import { notFound } from "next/navigation";
import { type Listing, PeopleSearch } from "./search";

// Users (Galaxy flow, People; API: GET /galaxy/people, suspend, lift), for holders of Users: every account, and a search
// by name, phone or email. Staff access is given on Staff, not here (HQ50).
export const metadata: Metadata = { title: "Users" };

export default function Users({ searchParams }: PageProps<"/users">) {
  return (
    <div className={ui.page}>
      <Suspense
        fallback={
          <>
            <PageHeader title="Users" right={<SearchRoom />} />
            <LoadingList cols={6} />
          </>
        }
      >
        <Body searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Body({ searchParams }: Pick<PageProps<"/users">, "searchParams">) {
  await connection(); // the list is written to the audit log: never for a prefetch
  const r = await me();
  if (r.ok && !r.data.staff?.pages.includes("users")) notFound();
  const raw = (await searchParams).page;
  const page = Array.isArray(raw) ? raw[0] : raw; // the API answers page 1 for anything it can't read
  const list = await read<Listing>(`/galaxy/people?page=${encodeURIComponent(page ?? "1")}`);
  return <PeopleSearch self={r.ok ? r.data.id : null} list={list} />;
}
