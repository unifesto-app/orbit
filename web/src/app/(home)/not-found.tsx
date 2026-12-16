import type { Metadata } from "next";
import { Down } from "./detail";

// Not found (plan F52 W37; HostGone, 16 Dec 2026): every (home) page that calls notFound(): a host, a person, an event, a
// job opening. Still a 200 while the page streams (a true 404 is parked); Next adds the noindex itself.
export const metadata: Metadata = { title: "Not found" };

export default function NotFound() {
  return <Down title="This page isn’t on Orbit" lead="The link may be wrong, or the page was taken down." href="/explore" label="Explore what’s on" />;
}
