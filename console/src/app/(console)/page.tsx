import { redirect } from "next/navigation";
import { Suspense } from "react";
import { me } from "../../api";
import { defaultHost } from "../../nav";

// Home, for everyone who runs or helps run something on Orbit (owner, 21 Nov 2026): someone with a host goes to their
// default host's Home; someone with none (or when /me didn't answer, which /start says) to the no-host page (WEB24).
export default function Home() {
  return (
    <Suspense fallback={null}>
      <HomeOrHost />
    </Suspense>
  );
}

async function HomeOrHost(): Promise<never> {
  const r = await me();
  const host = r.ok ? defaultHost(r.data.teams) : null;
  return redirect(host ? `/${host.hostId}` : "/start");
}
