import { Suspense } from "react";
import { me } from "../../../api";
import { homeLabel } from "../../../nav";
import ui from "../../ui.module.css";

// A host's first page: Home, or Today for a venue or a Desk seat. The header only until B38 and B48 build them.
export default function HostHome({ params }: PageProps<"/[host]">) {
  return (
    <div className={ui.page}>
      <header className={ui.pageHeader}>
        <Suspense fallback={null}>
          <Title params={params} />
        </Suspense>
      </header>
    </div>
  );
}

async function Title({ params }: Pick<PageProps<"/[host]">, "params">) {
  const { host } = await params;
  const r = await me();
  const team = r.ok ? r.data.teams.find((t) => t.hostId === host) : undefined;
  return <h1 className={ui.h1}>{team ? homeLabel(team) : "Home"}</h1>;
}
