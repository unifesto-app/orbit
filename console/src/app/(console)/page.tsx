import { redirect } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../api";
import { defaultHost } from "../../nav";
import ui from "../ui.module.css";

// Home, for everyone who runs or helps run something on Orbit (owner, 21 Nov 2026): someone with a host goes to their
// default host's Home; someone with none to the no-host page (WEB24). When /me didn't answer, Home says so here, so a
// Reload asks again instead of leaving a host's Admin on the no-host page.
export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeOrHost />
    </Suspense>
  );
}

async function HomeOrHost() {
  const r = await me();
  if (r.ok) {
    const host = defaultHost(r.data.teams);
    redirect(host ? `/${host.hostId}` : "/start");
  }
  return (
    <div className={ui.page}>
      <header className={ui.pageHeader}>
        <h1 className={ui.h1}>Home</h1>
      </header>
      <p role="alert" className={ui.secondary}>
        This didn&apos;t load. Reload to try again.
      </p>
    </div>
  );
}
