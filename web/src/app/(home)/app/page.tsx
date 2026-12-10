import type { Metadata } from "next";
import { OPEN_GRAPH, X_HANDLE } from "../../site";
import { Ticket } from "../ticket";

// heyorbit.in/app on a computer (11 Dec 2026): Home's own app section, the QR and both stores, on a page of its own. A
// phone never gets here: proxy.ts sends it to the app or its store first.
const TITLE = "Get the app";
const DESCRIPTION = "Orbit on the App Store and Google Play: scan the QR with your phone.";
export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/app" },
  openGraph: { ...OPEN_GRAPH, url: "/app", title: `${TITLE} · Orbit`, description: DESCRIPTION },
  twitter: { card: "summary_large_image", site: X_HANDLE, title: `${TITLE} · Orbit`, description: DESCRIPTION },
};

export default function App() {
  return <Ticket page />;
}
