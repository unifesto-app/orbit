import type { Metadata } from "next";
import { Saved } from "../../../(new)/_ticket/saved";

// What a ticket's page is without signal (docs/design/website/ticket/ticket-no-signal.html): made once, with nobody's ticket in
// it. The browser keeps it beside the copies of the tickets opened there (_ticket/keep.ts), and it finds its own by the
// address it's shown at.

export const metadata: Metadata = { title: "Your ticket", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function SavedScreen() {
  return <Saved />;
}
