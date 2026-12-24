import { notFound } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../../api";

// A host's pages, under its id (/me lists hosts by id, and an id never changes on a rename). Someone else's id is Page
// not found. When /me didn't answer this layout lets the page through, and the page decides: an event's pages say "This
// didn't load" (their gate needs the role from /me); elsewhere the API still guards every read.
export default function HostLayout({ children, params }: LayoutProps<"/[host]">) {
  return (
    <Suspense fallback={null}>
      <Theirs params={params}>{children}</Theirs>
    </Suspense>
  );
}

async function Theirs({ children, params }: Pick<LayoutProps<"/[host]">, "children" | "params">) {
  const { host } = await params;
  const r = await me();
  if (r.ok && !r.data.teams.some((t) => t.hostId === host)) notFound();
  return children;
}
