import { redirect } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../api";
import { defaultHost } from "../../nav";
import ui from "../ui.module.css";

// Home, for everyone who runs or helps run something on Orbit (owner, 21 Nov 2026): someone with a host goes to their
// default host's Home; someone with none sees this until B47 builds the no-host page.
export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeOrHost />
    </Suspense>
  );
}

async function HomeOrHost() {
  const r = await me();
  const host = r.ok ? defaultHost(r.data.teams) : null;
  if (host) redirect(`/${host.hostId}`);
  return (
    <div className={ui.page}>
      <header className={ui.pageHeader}>
        <h1 className={ui.h1}>Home</h1>
        <p className={ui.secondary}>Everything you run or help run on Orbit.</p>
      </header>
    </div>
  );
}
